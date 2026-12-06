import { jest } from '@jest/globals';
import { chunkText } from '../src/services/chunker.js';
import { rank, tokenize } from '../src/services/retrieval.js';
import { generateAnswer, bestSentences } from '../src/services/llm.js';

describe('chunkText', () => {
  test('splits long text into overlapping chunks of bounded size', () => {
    const text = Array.from({ length: 200 }, (_, i) => `Sentence number ${i} is here.`).join(' ');
    const chunks = chunkText(text, 400, 80);
    expect(chunks.length).toBeGreaterThan(5);
    expect(chunks.every((c) => c.length <= 400)).toBe(true);
    // overlap: the end of one chunk reappears at the start of the next
    const tail = chunks[0].slice(-30);
    expect(chunks[1].includes(tail.trim().split(' ').slice(-2).join(' '))).toBe(true);
  });

  test('returns nothing for empty input', () => {
    expect(chunkText('   \n\n  ')).toEqual([]);
  });

  test('short text stays one chunk', () => {
    expect(chunkText('Just one short paragraph.')).toEqual(['Just one short paragraph.']);
  });
});

describe('retrieval (BM25)', () => {
  const chunks = [
    { _id: 1, text: 'The refund policy allows returns within 30 days of purchase.' },
    { _id: 2, text: 'Our office is located in Kathmandu and opens at nine.' },
    { _id: 3, text: 'Shipping takes five days. Refund requests need a receipt.' },
  ];

  test('ranks the most relevant chunk first', () => {
    const top = rank('what is the refund policy', chunks, 3);
    expect(top[0]._id).toBe(1);
    expect(top.map((c) => c._id)).not.toContain(2);
  });

  test('returns nothing when no word matches', () => {
    expect(rank('quantum chromodynamics', chunks)).toEqual([]);
  });

  test('tokenizer drops stop words and handles plurals', () => {
    expect(tokenize('The returns of the policies')).toEqual(['return', 'policy']);
  });

  test('works with non-English text', () => {
    const np = [{ _id: 1, text: 'नेपाल एक सुन्दर देश हो' }, { _id: 2, text: 'hello world' }];
    expect(rank('सुन्दर देश', np)[0]._id).toBe(1);
  });
});

describe('bestSentences (no-key mode)', () => {
  const text = 'The shortest trek is Poon Hill. The Everest Base Camp trek takes 14 days and costs USD 1,450 per person. Winter is cold.';
  test('picks the sentence that matches the question', () => {
    expect(bestSentences(text, 'how much is the everest base camp trek')).toContain('USD 1,450');
  });
  test('falls back to a preview when nothing matches', () => {
    expect(bestSentences(text, 'zebra')).toBe(text.slice(0, 300));
  });
});

describe('chunker word boundaries', () => {
  test('chunks never start mid-word', () => {
    const text = Array.from({ length: 300 }, (_, i) => `word${i}`).join(' ');
    for (const c of chunkText(text, 200, 50)) expect(c).toMatch(/^word\d+/);
  });
});

describe('generateAnswer', () => {
  const passages = [{ filename: 'policy.pdf', index: 0, text: 'Returns are accepted within 30 days.' }];
  const original = global.fetch;
  afterEach(() => {
    global.fetch = original;
    for (const k of ['ANTHROPIC_API_KEY', 'LLM_PROVIDER', 'LLM_BASE_URL', 'LLM_MODEL', 'LLM_API_KEY']) delete process.env[k];
  });

  test('works with any OpenAI-compatible provider (Groq, Gemini, Ollama...)', async () => {
    Object.assign(process.env, {
      LLM_PROVIDER: 'openai',
      LLM_BASE_URL: 'https://api.groq.com/openai/v1/',
      LLM_MODEL: 'llama-3.3-70b-versatile',
      LLM_API_KEY: 'gsk_test',
    });
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'USD 1,450 [1]' } }] }),
    });
    const a = await generateAnswer({ question: 'price?', passages });
    expect(a).toEqual({ text: 'USD 1,450 [1]', mode: 'llm' });
    const [url, opts] = global.fetch.mock.calls[0];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(opts.headers.authorization).toBe('Bearer gsk_test');
    const body = JSON.parse(opts.body);
    expect(body.model).toBe('llama-3.3-70b-versatile');
    expect(body.messages[0].role).toBe('system');
    expect(body.messages.at(-1).content).toContain('Returns are accepted within 30 days.');
  });

  test('openai provider without an API key (local Ollama) sends no auth header', async () => {
    Object.assign(process.env, { LLM_PROVIDER: 'openai', LLM_BASE_URL: 'http://localhost:11434/v1', LLM_MODEL: 'llama3.2' });
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) });
    await generateAnswer({ question: 'q', passages });
    expect(global.fetch.mock.calls[0][1].headers.authorization).toBeUndefined();
  });

  test('openai provider with missing config fails cleanly', async () => {
    process.env.LLM_PROVIDER = 'openai';
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(generateAnswer({ question: 'q', passages })).rejects.toMatchObject({ status: 500 });
  });

  test('says so when nothing relevant was found, without calling the model', async () => {
    global.fetch = jest.fn();
    const a = await generateAnswer({ question: 'x', passages: [] });
    expect(a.mode).toBe('none');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('falls back to extractive mode without an API key', async () => {
    const a = await generateAnswer({ question: 'returns?', passages });
    expect(a.mode).toBe('extractive');
    expect(a.text).toContain('policy.pdf');
  });

  test('sends grounded prompt to the model and returns its text', async () => {
    process.env.ANTHROPIC_API_KEY = 'test-key';
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: [{ type: 'text', text: '30 days [1]' }] }),
    });
    const a = await generateAnswer({ question: 'How long to return?', passages });
    expect(a).toEqual({ text: '30 days [1]', mode: 'llm' });
    const body = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(body.system).toMatch(/ONLY the numbered context/);
    expect(body.messages.at(-1).content).toContain('Returns are accepted within 30 days.');
    expect(global.fetch.mock.calls[0][1].headers['x-api-key']).toBe('test-key');
  });

  test('turns an upstream failure into a clean 502', async () => {
    process.env.ANTHROPIC_API_KEY = 'test-key';
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500, text: async () => 'boom' });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(generateAnswer({ question: 'q', passages })).rejects.toMatchObject({ status: 502 });
  });
});
