import mongoose from 'mongoose';

// A passage of a document. Retrieval ranks these against the user's question.
const chunkSchema = new mongoose.Schema({
  document: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  index: { type: Number, required: true },
  text: { type: String, required: true },
});
chunkSchema.index({ user: 1, document: 1 });

export default mongoose.model('Chunk', chunkSchema);
