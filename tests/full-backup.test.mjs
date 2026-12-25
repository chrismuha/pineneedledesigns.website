import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import { spawn, execFileSync } from 'node:child_process'
import mongoose from 'mongoose'
import { exportDatabase, mediaInventory } from '../scripts/export-full-backup.mjs'
import { restoreDatabase } from '../scripts/restore-full-database.mjs'

let hasLocalMongo = false
try { execFileSync('mongod', ['--version'], { stdio: 'ignore' }); hasLocalMongo = true } catch { /* Integration fixture requires a local MongoDB binary. */ }

test('consistent BSON snapshot restores all collections, indexes and types without touching production', { timeout: 60000, skip: hasLocalMongo ? false : 'Local mongod is not installed; run the restore integration check on the recovery Mac.' }, async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'pnd-backup-test-'))
  const listener = net.createServer()
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve))
  const port = listener.address().port
  await new Promise((resolve) => listener.close(resolve))
  await fs.mkdir(path.join(directory, 'db'))
  const server = spawn('mongod', ['--dbpath', path.join(directory, 'db'), '--bind_ip', '127.0.0.1', '--port', String(port), '--replSet', 'backupTest', '--logpath', path.join(directory, 'mongo.log')], { stdio: 'ignore' })
  let client
  try {
    const uri = `mongodb://127.0.0.1:${port}/?directConnection=true`
    for (let attempt = 0; attempt < 80; attempt += 1) {
      try { client = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 200 }); await client.connect(); break } catch { await client?.close(); await new Promise((resolve) => setTimeout(resolve, 100)) }
    }
    assert.ok(client)
    await client.db('admin').command({ replSetInitiate: { _id: 'backupTest', members: [{ _id: 0, host: `127.0.0.1:${port}` }] } })
    for (let attempt = 0; attempt < 80; attempt += 1) {
      if ((await client.db('admin').command({ hello: 1 })).isWritablePrimary) break
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    const source = client.db('snapshot_fixture')
    const original = { _id: new mongoose.Types.ObjectId(), amount: mongoose.mongo.Decimal128.fromString('12.34'), integer: new mongoose.mongo.Int32(3), wholeDouble: new mongoose.mongo.Double(2), counter: mongoose.mongo.Long.fromString('9007199254740993'), image: new mongoose.mongo.Binary(Buffer.from([0, 1, 255])), date: new Date('2026-12-24T12:00:00Z'), paymentId: 'fixture-payment', state: 'paid' }
    await source.createCollection('payments', { validator: { amount: { $type: 'decimal' } } })
    await source.collection('payments').insertOne(original)
    await source.collection('payments').createIndex({ paymentId: 1 }, { name: 'verified_payment', unique: true, partialFilterExpression: { state: 'paid' } })
    await source.createCollection('empty_future_collection')
    const output = path.join(directory, 'export')
    const manifest = await exportDatabase(client, 'snapshot_fixture', output, mongoose.mongo.BSON)
    assert.deepEqual(Object.keys(manifest.collections), ['empty_future_collection', 'payments'])
    assert.equal(manifest.consistency, 'snapshot transaction')
    await restoreDatabase(client, 'restored_fixture', output, mongoose.mongo.BSON)
    const actual = await client.db('restored_fixture').collection('payments').findOne({}, { promoteLongs: false, promoteValues: false })
    assert.deepEqual(mongoose.mongo.BSON.serialize(actual), mongoose.mongo.BSON.serialize(original))
    const metadata = await client.db('restored_fixture').listCollections({ name: 'payments' }).next()
    assert.deepEqual(metadata.options.validator, { amount: { $type: 'decimal' } })
    const indexes = await client.db('restored_fixture').collection('payments').indexes()
    assert.ok(indexes.some((i) => i.name === 'verified_payment' && i.unique && i.partialFilterExpression.state === 'paid'))
    await assert.rejects(() => restoreDatabase(client, 'pineneedledesigns', output, mongoose.mongo.BSON), /LiveOrSystem/)
    await assert.rejects(() => restoreDatabase(client, 'restored_fixture', output, mongoose.mongo.BSON), /EmptyDatabase/)
    const bsonFile = path.join(output, manifest.collections.payments.file)
    await fs.appendFile(bsonFile, Buffer.from('tampered'))
    await assert.rejects(() => restoreDatabase(client, 'tampered_fixture', output, mongoose.mongo.BSON), /Checksum/)
    assert.equal((await client.db('tampered_fixture').listCollections().toArray()).length, 0)
    await assert.rejects(() => exportDatabase(client, 'admin', path.join(directory, 'forbidden'), mongoose.mongo.BSON), /SystemDatabase/)
  } finally {
    await client?.close()
    if (server.exitCode === null && server.signalCode === null) {
      const exited = new Promise((resolve) => server.once('exit', resolve))
      server.kill('SIGTERM')
      await exited
    }
    await fs.rm(directory, { recursive: true, force: true })
  }
})

test('media inventory hashes real bytes and refuses symbolic links', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pnd-media-test-'))
  try {
    await fs.writeFile(path.join(root, 'photo.webp'), 'test image')
    const inventory = await mediaInventory(root)
    assert.equal(inventory['photo.webp'].bytes, 10)
    await fs.symlink('/etc/hosts', path.join(root, 'unexpected'))
    await assert.rejects(() => mediaInventory(root), /Symlink/)
  } finally { await fs.rm(root, { recursive: true, force: true }) }
})
