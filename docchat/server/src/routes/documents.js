import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import mongoose from 'mongoose';
import Document from '../models/Document.js';
import Chunk from '../models/Chunk.js';
import Conversation from '../models/Conversation.js';
import { requireAuth } from '../middleware/auth.js';
import { extractText } from '../services/extract.js';
import { chunkText } from '../services/chunker.js';
import { asyncH, HttpError } from '../utils.js';

const MAX_DOCS = 10;
const MAX_CHUNKS = 1500;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncH(async (req, res) => {
    const documents = await Document.find({ user: req.user.id }).sort('-createdAt');
    res.json({ documents });
  })
);

router.post(
  '/',
  upload.single('file'),
  asyncH(async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Attach a file in the "file" field');
    if ((await Document.countDocuments({ user: req.user.id })) >= MAX_DOCS) {
      throw new HttpError(400, `Document limit reached (${MAX_DOCS}). Delete one first.`);
    }

    const text = await extractText(req.file);
    const chunks = chunkText(text);
    if (!chunks.length) {
      throw new HttpError(422, 'No readable text found. Scanned PDFs (images) are not supported yet.');
    }
    if (chunks.length > MAX_CHUNKS) throw new HttpError(413, 'This document is too large to index');

    const doc = await Document.create({
      user: req.user.id,
      filename: path.basename(req.file.originalname).slice(0, 120),
      mimeType: req.file.mimetype,
      size: req.file.size,
      charCount: text.length,
      chunkCount: chunks.length,
    });
    await Chunk.insertMany(
      chunks.map((t, i) => ({ document: doc._id, user: req.user.id, index: i, text: t }))
    );
    res.status(201).json({ document: doc });
  })
);

router.delete(
  '/:id',
  asyncH(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Document not found');
    const doc = await Document.findOne({ _id: req.params.id, user: req.user.id });
    if (!doc) throw new HttpError(404, 'Document not found');
    await Promise.all([
      Chunk.deleteMany({ document: doc._id }),
      Conversation.deleteMany({ user: req.user.id, document: doc._id }),
      doc.deleteOne(),
    ]);
    res.status(204).end();
  })
);

export default router;
