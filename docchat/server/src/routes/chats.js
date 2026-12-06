import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import Conversation from '../models/Conversation.js';
import Document from '../models/Document.js';
import Chunk from '../models/Chunk.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { rank } from '../services/retrieval.js';
import { generateAnswer } from '../services/llm.js';
import { asyncH, HttpError } from '../utils.js';

const MAX_MESSAGES = 60;

const createSchema = z.object({ documentId: z.string().nullable().optional() });
const messageSchema = z.object({ content: z.string().trim().min(1, 'Type a question').max(1000) });

const router = Router();
router.use(requireAuth);

async function consumeQuota(userId) {
  const limit = Number(process.env.DAILY_MESSAGE_LIMIT || 30);
  const day = new Date().toISOString().slice(0, 10);
  const user = await User.findById(userId);
  if (!user) throw new HttpError(401, 'User not found');
  if (user.usage?.day !== day) user.usage = { day, count: 0 };
  if (user.usage.count >= limit) {
    throw new HttpError(429, `Daily limit of ${limit} questions reached. Try again tomorrow.`);
  }
  user.usage.count += 1;
  await user.save();
}

async function loadConversation(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Chat not found');
  const conv = await Conversation.findOne({ _id: req.params.id, user: req.user.id });
  if (!conv) throw new HttpError(404, 'Chat not found');
  return conv;
}

router.get(
  '/',
  asyncH(async (req, res) => {
    const chats = await Conversation.find({ user: req.user.id })
      .select('title document updatedAt')
      .sort('-updatedAt')
      .limit(50);
    res.json({ chats });
  })
);

router.post(
  '/',
  asyncH(async (req, res) => {
    const { documentId } = createSchema.parse(req.body);
    let document = null;
    if (documentId) {
      if (!mongoose.isValidObjectId(documentId)) throw new HttpError(404, 'Document not found');
      const doc = await Document.findOne({ _id: documentId, user: req.user.id });
      if (!doc) throw new HttpError(404, 'Document not found');
      document = doc._id;
    }
    const conversation = await Conversation.create({ user: req.user.id, document });
    res.status(201).json({ conversation });
  })
);

router.get(
  '/:id',
  asyncH(async (req, res) => {
    res.json({ conversation: await loadConversation(req) });
  })
);

router.delete(
  '/:id',
  asyncH(async (req, res) => {
    const conv = await loadConversation(req);
    await conv.deleteOne();
    res.status(204).end();
  })
);

// The RAG pipeline: retrieve relevant chunks -> build a grounded prompt -> generate -> save with sources
router.post(
  '/:id/messages',
  asyncH(async (req, res) => {
    const { content } = messageSchema.parse(req.body);
    const conv = await loadConversation(req);
    if (conv.messages.length >= MAX_MESSAGES) {
      throw new HttpError(400, 'This chat is getting long. Please start a new one.');
    }
    await consumeQuota(req.user.id);

    // 1. Retrieve: only this user's chunks, optionally limited to one document
    const filter = { user: req.user.id, ...(conv.document && { document: conv.document }) };
    const [chunks, docs] = await Promise.all([
      Chunk.find(filter).limit(5000).select('text index document').lean(),
      Document.find({ user: req.user.id }).select('filename').lean(),
    ]);
    const names = new Map(docs.map((d) => [d._id.toString(), d.filename]));
    const top = rank(content, chunks, 5).map((c) => ({
      ...c,
      filename: names.get(c.document.toString()) || 'deleted document',
    }));

    // 2 + 3. Generate an answer grounded in those passages
    const history = conv.messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
    const answer = await generateAnswer({ question: content, passages: top, history });

    // 4. Save both turns together, with the sources shown to the user
    conv.messages.push(
      { role: 'user', content },
      {
        role: 'assistant',
        content: answer.text,
        mode: answer.mode,
        sources: top.map((c) => ({
          document: c.document,
          filename: c.filename,
          index: c.index,
          snippet: c.text.slice(0, 240),
        })),
      }
    );
    if (conv.title === 'New chat') conv.title = content.slice(0, 50);
    await conv.save();

    res.json({ conversation: conv });
  })
);

export default router;
