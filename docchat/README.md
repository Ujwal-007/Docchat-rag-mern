# DocChat

Upload a PDF (or TXT / Markdown) and chat with it. DocChat finds the passages in your documents that are relevant to your question, hands only those to a language model, and shows the sources behind every answer. This pattern is called **RAG** (retrieval-augmented generation).

**Live demo:** _add your deployed URL here_

## Features

- **RAG pipeline:** chunking with overlap, BM25 retrieval, grounded prompt, cited answers with expandable sources
- **Clickable citations:** `[1]` markers in an answer open a sources panel showing the exact passage
- **Drag-and-drop upload**, responsive layout with a slide-over sidebar on mobile, light and dark mode
- **Ask one document or all of them**, with follow-up questions that keep chat context
- **Works without an AI key:** falls back to showing the most relevant passages, so anyone can try it
- **Auth:** JWT access tokens with rotating refresh tokens in httpOnly cookies, per-user data isolation
- **Abuse protection:** upload size and type checks (PDF magic number), per-user document cap, rate limits and a daily question quota to protect API spend
- **Prompt-injection hygiene:** the model is told document text is untrusted data, not instructions
- **DevOps:** Docker Compose, GitHub Actions CI, unit tests for chunking, retrieval and the LLM layer

## How it works

```mermaid
flowchart LR
  U[Upload PDF] --> X[Extract text] --> C[Chunk with overlap] --> DB[(MongoDB)]
  Q[Question] --> R[BM25 rank chunks] --> DB
  R --> P[Grounded prompt: top 5 passages] --> L[LLM] --> A[Answer + sources]
```

1. **Ingest:** text is extracted, split into ~900-character chunks (150 overlap, breaking on paragraph and sentence boundaries) and stored per user.
2. **Retrieve:** the question is tokenized and every chunk is scored with BM25 (rare words matter more, length is normalised). The top 5 are kept.
3. **Generate:** the passages are numbered and sent to the model with instructions to answer only from them and cite `[1]`, `[2]`. If nothing relevant is found, the model is not called at all.
4. **Show sources:** the passages used are saved with the answer and shown to the user.

### Design decisions

- **BM25 instead of vector embeddings:** no extra service or cost, deterministic, easy to unit test, and strong for keyword-style questions. The trade-off is that it won't match pure synonyms. The retrieval step is isolated in `services/retrieval.js`, so swapping in embeddings (for example Amazon Bedrock Titan with Atlas Vector Search) only changes that file.
- **Provider-agnostic LLM layer:** plain `fetch`, no SDK. It speaks the OpenAI-compatible chat API (Groq, Gemini, OpenRouter, local Ollama, all with free options) or the Anthropic API, chosen by environment variables, and degrades to retrieval-only mode when no AI is configured.

## Run locally (Docker)

```bash
cp .env.example .env      # optional: enable a free AI provider (see the file)
docker compose up --build
# open http://localhost:8081
```

Without Docker (needs MongoDB running):

```bash
cd server && cp .env.example .env && npm install && npm run dev
cd client && npm install && npm run dev      # http://localhost:5173
```

Tests: `cd server && npm test`

## API

| Method | Route | Notes |
| --- | --- | --- |
| POST | /api/auth/register, /login, /refresh, /logout | refresh token in httpOnly cookie |
| GET / POST | /api/documents | list / upload (multipart `file`, max 5 MB) |
| DELETE | /api/documents/:id | removes the document, its chunks and its chats |
| GET / POST | /api/chats | list / create (optional `documentId` scope) |
| GET / DELETE | /api/chats/:id | |
| POST | /api/chats/:id/messages | runs the RAG pipeline |

## Limitations and next steps

- Scanned PDFs (images) have no extractable text; adding OCR (Amazon Textract) is the next step
- Streaming responses token by token
- Embedding-based or hybrid retrieval for better semantic matching
- Retrieval loads a user's chunks into memory, which is fine for personal-scale use; a search index would be needed beyond that
## Screenshots

### Answers you can verify
Every answer cites the passages it came from. Click a number to open the exact source.

![Document library](screenshots/library.png)

### Built to be trustworthy

| Says "not found" instead of guessing | Ignores instructions hidden in documents |
| --- | --- |
| ![Question not covered by the document](screenshots/refusal.png) | ![Prompt injection ignored](screenshots/injection.png) |

### Interface

| Login | Mobile |
| --- | --- |
| ![Login page](screenshots/login.png) | ![Mobile layout](screenshots/mobile.png) |

### Runs anywhere with Docker

![Docker containers running](screenshots/docker.png)
