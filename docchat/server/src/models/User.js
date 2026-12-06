import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    refreshHashes: { type: [String], default: [] },
    // Per-day question counter, so a public demo can't burn through the API budget
    usage: {
      day: { type: String, default: '' },
      count: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

export default mongoose.model('User', userSchema);
