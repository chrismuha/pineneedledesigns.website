import mongoose from 'mongoose';

const recentIpSchema = new mongoose.Schema({
  ipHash: { type: String, required: true },
  seenAt: { type: Date, required: true },
}, { _id: false });

const schema = new mongoose.Schema({
  identityKey: { type: String, required: true },
  recentIps: { type: [recentIpSchema], default: [] },
  cooldownUntil: { type: Date, default: null },
  expiresAt: { type: Date, required: true },
  revision: { type: Number, default: 0 },
}, { autoIndex: false });

export const DashboardAccessState = mongoose.model('DashboardAccessState', schema);
