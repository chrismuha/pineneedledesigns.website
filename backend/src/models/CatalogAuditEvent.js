import mongoose from 'mongoose';

// Store catalog records and minimal verified administrator identity. Never store
// tokens, cookies, request bodies, or customer records. Identity is backed up
// only inside the encrypted full database export, not readable catalog reports.
const schema = new mongoose.Schema({
  type: { type: String, enum: ['catalog-created', 'catalog-updated', 'catalog-removed', 'media-removed'], required: true },
  targets: [{ _id: false, key: String, name: String, before: mongoose.Schema.Types.Mixed }],
  changes: mongoose.Schema.Types.Mixed,
  reason: { type: String, required: true },
  actor: { type: new mongoose.Schema({
    source: { type: String, enum: ['cloudflare-access', 'local-development'], required: true },
    email: { type: String, maxlength: 320 },
    subject: { type: String, maxlength: 255 },
  }, { _id: false }), default: undefined },
  requestId: { type: String, maxlength: 36 },
  startedAt: { type: Date, required: true },
  completedAt: Date,
  status: { type: String, enum: ['pending', 'completed', 'failed'], required: true },
});
export const CatalogAuditEvent = mongoose.model('CatalogAuditEvent', schema);
