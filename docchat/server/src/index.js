import 'dotenv/config';
import http from 'http';
import mongoose from 'mongoose';
import app from './app.js';
import { activeProvider } from './services/llm.js';

const { MONGO_URI, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, PORT = 5001 } = process.env;
if (!MONGO_URI || !JWT_ACCESS_SECRET || !JWT_REFRESH_SECRET) {
  console.error('Missing env vars. Copy .env.example to .env and fill it in.');
  process.exit(1);
}
console.log(
  activeProvider()
    ? `AI provider: ${activeProvider()} (model: ${process.env.LLM_MODEL || 'default'})`
    : 'No AI provider configured: answers will show retrieved passages only.'
);

await mongoose.connect(MONGO_URI);
console.log('MongoDB connected');
http.createServer(app).listen(PORT, () => console.log(`API listening on :${PORT}`));
