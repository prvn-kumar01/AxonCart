const mongoose = require('mongoose');

const MessageSnapshotSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true, maxlength: 4000 },
    products: { type: [mongoose.Schema.Types.Mixed], default: [] },
    actions: { type: [mongoose.Schema.Types.Mixed], default: [] },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const ConversationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, default: 'Shopping Session', trim: true, maxlength: 120 },
    messages: { type: [MessageSnapshotSchema], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Conversation', ConversationSchema);
