import mongoose from 'mongoose';

const sourceSchema = new mongoose.Schema(
  {
    document: mongoose.Schema.Types.ObjectId,
    filename: String,
    index: Number,
    snippet: String,
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema({
  role: { type: String, enum: ['user', 'assistant'], required: true },
  content: { type: String, required: true },
  // llm = answered by the model, extractive = no API key, none = nothing relevant found
  mode: { type: String, enum: ['llm', 'extractive', 'none'] },
  sources: { type: [sourceSchema], default: undefined },
  createdAt: { type: Date, default: Date.now },
});

const conversationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // null = search across all of the user's documents
    document: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
    title: { type: String, default: 'New chat' },
    messages: { type: [messageSchema], default: [] },
  },
  { timestamps: true }
);

export default mongoose.model('Conversation', conversationSchema);
