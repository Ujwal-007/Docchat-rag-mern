// BM25 ranking: the classic keyword-relevance formula behind search engines like Lucene.
// Scores a chunk higher when it contains rare query words many times, normalised for length.

const STOP = new Set(
  ('a an the and or but if of to in on at by for with from as is are was were be been being it its ' +
    'this that these those i you he she we they them his her their our your my me do does did not no ' +
    'so than then there here what which who whom whose when where why how can could should would will ' +
    'shall may might must have has had into about over under again also just very more most other some ' +
    'such only own same too')
    .split(' ')
);

function stem(w) {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

// Unicode-aware so non-English text (e.g. Nepali) is still searchable
export function tokenize(text) {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const out = [];
  for (const w of words) {
    if (w.length < 2 || STOP.has(w)) continue;
    out.push(stem(w));
  }
  return out;
}

export function rank(query, chunks, k = 5, { k1 = 1.5, b = 0.75 } = {}) {
  const terms = [...new Set(tokenize(query))];
  if (!terms.length || !chunks.length) return [];

  const docs = chunks.map((c) => {
    const toks = tokenize(c.text);
    const tf = new Map();
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
    return { tf, len: toks.length };
  });

  const N = docs.length;
  const avgLen = docs.reduce((s, d) => s + d.len, 0) / N || 1;

  const idf = new Map(
    terms.map((t) => {
      const df = docs.reduce((n, d) => n + (d.tf.has(t) ? 1 : 0), 0);
      return [t, Math.log(1 + (N - df + 0.5) / (df + 0.5))];
    })
  );

  return chunks
    .map((c, i) => {
      const d = docs[i];
      let score = 0;
      for (const t of terms) {
        const f = d.tf.get(t) || 0;
        if (!f) continue;
        score += idf.get(t) * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / avgLen)));
      }
      return { ...c, score };
    })
    .filter((c) => c.score > 0)
    .sort((x, y) => y.score - x.score)
    .slice(0, k);
}
