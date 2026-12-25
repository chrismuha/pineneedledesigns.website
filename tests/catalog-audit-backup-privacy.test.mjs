import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { exportDatabase } from '../scripts/export-full-backup.mjs';
const require = createRequire(new URL('../backend/package.json', import.meta.url));
const { BSON } = require('mongoose').mongo;
const fixture = { _id: 'audit-event', type: 'catalog-removed', targets: [{ key: 'products:one', name: 'One' }],
  reason: 'Product deleted', startedAt: new Date('2026-12-25T12:00:00Z'), status: 'completed',
  actor: { source: 'cloudflare-access', email: 'private-admin@example.test', subject: 'private-subject' }, requestId: 'private-request-reference' };
const mongoModule = pathToFileURL(require.resolve('mongoose')).href;
const dotenvModule = pathToFileURL(require.resolve('dotenv')).href;
mock.module(mongoModule, { defaultExport: {
  connect: async () => {}, disconnect: async () => {}, mongo: { BSON: { EJSON: { serialize: (value) => value } } },
  connection: { db: { collection: (name) => ({ find: (_query, options) => {
    const docs = name === 'catalogauditevents' ? [fixture] : [];
    const projected = options?.projection ? docs.map((doc) => Object.fromEntries(
      Object.keys(options.projection).filter((key) => Object.hasOwn(doc, key)).map((key) => [key, doc[key]]),
    )) : docs;
    const cursor = { sort: () => cursor, toArray: async () => projected };
    return cursor;
  } }) } },
} });
mock.module(dotenvModule, { defaultExport: { config: () => {} } });

test('readable catalog export excludes verified account identity and request references', async (t) => {
  const python = await fs.readFile(new URL('../scripts/backup-uploaded-media.py', import.meta.url), 'utf8');
  const program = python.match(/REMOTE_CATALOG = r"""([\s\S]*?)"""/)[1]
    .replace("from 'mongoose'", `from '${mongoModule}'`).replace("from 'dotenv'", `from '${dotenvModule}'`);
  const oldUri = process.env.MONGODB_URI;
  process.env.MONGODB_URI = 'test-only-no-network';
  const readdir = fs.readdir.bind(fs);
  const directoryMock = t.mock.method(fs, 'readdir', async (name, options) => name === 'backend/uploads' ? [] : readdir(name, options));
  let output = '';
  const stdoutMock = t.mock.method(process.stdout, 'write', (chunk) => { output += chunk; return true; });
  try { await import(`data:text/javascript;base64,${Buffer.from(program).toString('base64')}`); }
  finally {
    stdoutMock.mock.restore(); directoryMock.mock.restore();
    if (oldUri === undefined) delete process.env.MONGODB_URI; else process.env.MONGODB_URI = oldUri;
  }
  const result = JSON.parse(output);
  assert.equal(result._auditEvents.length, 1);
  assert.equal(result._auditEvents[0].reason, fixture.reason);
  for (const secret of ['private-admin', 'private-subject', 'private-request-reference']) assert.equal(output.includes(secret), false);
  assert.equal(Object.hasOwn(result._auditEvents[0], 'actor'), false);
  assert.equal(Object.hasOwn(result._auditEvents[0], 'requestId'), false);
});

test('full database BSON export preserves private attribution for encrypted recovery', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'pine-audit-export-'));
  let inTransaction = false;
  const session = { startTransaction: () => { inTransaction = true; }, commitTransaction: async () => { inTransaction = false; },
    inTransaction: () => inTransaction, abortTransaction: async () => { inTransaction = false; }, endSession: async () => {} };
  const client = { startSession: () => session, db: () => ({
    listCollections: () => ({ toArray: async () => [{ name: 'catalogauditevents', type: 'collection', options: {} }] }),
    collection: () => ({ indexes: async () => [{ name: '_id_', key: { _id: 1 } }],
      find: () => ({ sort: () => ({ async *[Symbol.asyncIterator]() { yield fixture; } }) }) }),
  }) };
  try {
    const manifest = await exportDatabase(client, 'test_fixture', directory, BSON);
    const stored = BSON.deserialize(await fs.readFile(path.join(directory, manifest.collections.catalogauditevents.file)));
    assert.deepEqual(stored.actor, fixture.actor);
    assert.equal(stored.requestId, fixture.requestId);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});
