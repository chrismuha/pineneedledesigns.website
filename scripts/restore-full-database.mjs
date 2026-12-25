// Offline restore helper. Importing this module performs no writes.
import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { parseArgs } from 'node:util'

export async function restoreDatabase(client, targetDatabase, directory, BSON) {
  if (['admin', 'local', 'config', 'pineneedledesigns'].includes(targetDatabase)) throw new Error('LiveOrSystemDatabaseRefused')
  const manifest = BSON.EJSON.parse(await fs.readFile(path.join(directory, 'manifest.json'), 'utf8'))
  const db = client.db(targetDatabase)
  if ((await db.listCollections({}, { nameOnly: true }).toArray()).length) throw new Error('RestoreRequiresEmptyDatabase')
  // Verify every byte before making the first write.
  const verified = []
  for (const [name, meta] of Object.entries(manifest.collections)) {
    if (path.basename(meta.file) !== meta.file || name.startsWith('system.')) throw new Error('UnsafeNamespace')
    const bytes = await fs.readFile(path.join(directory, meta.file))
    if (bytes.length !== Number(meta.bytes) || crypto.createHash('sha256').update(bytes).digest('hex') !== meta.sha256) throw new Error('BsonChecksumMismatch')
    const docs = []
    for (let offset = 0; offset < bytes.length;) {
      if (offset + 4 > bytes.length) throw new Error('InvalidBson')
      const length = bytes.readInt32LE(offset)
      if (length < 5 || offset + length > bytes.length) throw new Error('InvalidBson')
      docs.push(BSON.deserialize(bytes.subarray(offset, offset + length), { promoteValues: false, promoteLongs: false, promoteBuffers: false }))
      offset += length
    }
    if (docs.length !== Number(meta.count)) throw new Error('BsonCountMismatch')
    verified.push({ name, meta, docs })
  }
  for (const { name, meta, docs } of verified) {
    const collection = await db.createCollection(name, meta.options)
    if (docs.length) await collection.insertMany(docs, { ordered: true })
    const indexes = meta.indexes.filter((i) => i.name !== '_id_').map(({ v, ns, ...i }) => i)
    if (indexes.length) await collection.createIndexes(indexes)
    if (await collection.countDocuments({}) !== Number(meta.count)) throw new Error('RestoredCountMismatch')
  }
  return manifest
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let client
  try {
    const { values } = parseArgs({ options: { directory: { type: 'string' }, 'uri-file': { type: 'string' }, target: { type: 'string' }, apply: { type: 'boolean', default: false } } })
    if (!values.directory) throw new Error('MissingRecoveryDirectory')
    const { mongo } = createRequire(new URL('../backend/package.json', import.meta.url))('mongoose')
    const manifest = mongo.BSON.EJSON.parse(await fs.readFile(path.join(values.directory, 'manifest.json'), 'utf8'))
    if (!values.apply) {
      console.log(`Preview only: ${Object.keys(manifest.collections).length} collections. Supply an isolated target, a private URI file, and --apply to restore.`)
    } else {
      if (!values.target || !values['uri-file']) throw new Error('ExplicitTargetAndPrivateUriFileRequired')
      if (['admin', 'local', 'config', 'pineneedledesigns'].includes(values.target)) throw new Error('LiveOrSystemDatabaseRefused')
      const uri = (await fs.readFile(values['uri-file'], 'utf8')).trim()
      client = new mongo.MongoClient(uri, { serverSelectionTimeoutMS: 15000 })
      await client.connect()
      await restoreDatabase(client, values.target, values.directory, mongo.BSON)
      console.log(`Restored ${Object.keys(manifest.collections).length} collections into the specified isolated database.`)
    }
  } catch (error) {
    console.error(`Database recovery failed (${error.name}). Review the isolated target before retrying. Production recovery is not automatic.`)
    process.exitCode = 1
  } finally { await client?.close() }
}
