import mongoose from 'mongoose';

const documentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    filename: { type: String, required: true },
    mimeType: String,
    size: Number,
    charCount: Number,
    chunkCount: Number,
  },
  { timestamps: true }
);

export default mongoose.model('Document', documentSchema);
