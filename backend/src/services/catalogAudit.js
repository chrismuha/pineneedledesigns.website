import fs from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { Types } from 'mongoose';
import { CatalogAuditEvent } from '../models/CatalogAuditEvent.js';
import { config } from '../config/index.js';
import { getCatalogAuditContext } from './catalogAuditContext.js';

export const catalogTarget = (kind, record) => ({
  key: `${kind}:${record._id}`, name: String(record.name || 'Unnamed'),
});

export const catalogSnapshot = (record) => {
  const { createdAt, updatedAt, __v, ...fields } = record.toObject
    ? record.toObject({ depopulate: true, flattenMaps: true })
    : record;
  return JSON.parse(JSON.stringify(fields));
};

export const catalogRemovalTarget = (kind, record) => ({
  ...catalogTarget(kind, record), before: catalogSnapshot(record),
});

const auditedAction = async (details, action, completedChanges) => {
  const event = await CatalogAuditEvent.create({ ...details, ...getCatalogAuditContext(), startedAt: new Date(), status: 'pending' });
  let result;
  try {
    result = await action();
  } catch (error) {
    await CatalogAuditEvent.updateOne({ _id: event._id }, { $set: { status: 'failed' } })
      .catch(() => console.error('Failed to record catalog action failure; audit entry remains pending.'));
    throw error;
  }
  const changes = completedChanges?.(result);
  await CatalogAuditEvent.updateOne({ _id: event._id }, {
    $set: { status: 'completed', completedAt: new Date(), ...(changes && { changes }) },
  });
  return result;
};

export const auditedRemoval = ({ type = 'catalog-removed', ...details }, action) =>
  auditedAction({ type, ...details }, action);

export const auditedCatalogCreate = (kind, model, fields, reason) => {
  const record = { ...fields, _id: new Types.ObjectId() };
  return auditedAction({
    type: 'catalog-created',
    targets: [catalogTarget(kind, record)],
    reason,
    changes: { before: null, after: catalogSnapshot(record) },
  }, () => model.create(record), (saved) => ({ before: null, after: catalogSnapshot(saved) }));
};

const fieldChanges = (before, after) => {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return Object.fromEntries([...keys].filter((key) => !isDeepStrictEqual(before[key], after[key]))
    .map((key) => [key, { ...(key in before && { before: before[key] }), ...(key in after && { after: after[key] }) }]));
};

export const auditedCatalogUpdate = (kind, record, before, reason, action = () => record.save()) => {
  const changes = fieldChanges(before, catalogSnapshot(record));
  if (!Object.keys(changes).length) return action();
  return auditedAction({ type: 'catalog-updated', targets: [catalogTarget(kind, record)], reason, changes },
    action, () => fieldChanges(before, catalogSnapshot(record)));
};

export const removeUploadedMedia = async (url, reason) => {
  const filename = path.basename(url);
  if (url !== `/uploads/${filename}` || filename === '.' || filename === '..' || filename.includes('\\')) {
    throw new Error('Invalid uploaded-media path');
  }
  return auditedRemoval({ type: 'media-removed', targets: [{ key: `media:${url}`, name: url }], reason },
    () => fs.unlink(path.join(config.uploadsDir, filename)));
};
