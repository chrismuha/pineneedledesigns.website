// Runs over SSH. Only authenticated, encrypted bytes may reach stdout.
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { execFileSync, spawnSync } from 'node:child_process'
import { pipeline } from 'node:stream/promises'

const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex')
const require = createRequire(path.join(process.cwd(), 'backend/package.json'))

export async function exportDatabase(client, databaseName, directory, BSON) {
  if (['admin', 'config', 'local'].includes(databaseName)) throw new Error('SystemDatabaseRefused')
  const db = client.db(databaseName)
  const metadata = (await db.listCollections().toArray()).filter((c) => !c.name.startsWith('system.'))
  if (metadata.some((c) => c.type !== 'collection')) throw new Error('UnsupportedCollectionType')
  const beforeIndexes = {}
  for (const c of metadata) beforeIndexes[c.name] = await db.collection(c.name).indexes()
  const session = client.startSession()
  const manifest = { database: databaseName, startedAt: new Date().toISOString(), consistency: 'snapshot transaction', collections: {} }
  await fs.mkdir(directory, { recursive: true, mode: 0o700 })
  try {
    session.startTransaction({ readConcern: { level: 'snapshot' } })
    for (const c of metadata.sort((a, b) => a.name.localeCompare(b.name))) {
      // Encode the namespace as a filename, never as an arbitrary filesystem path.
      const filename = `${encodeURIComponent(c.name)}.bson`
      const file = await fs.open(path.join(directory, filename), 'wx', 0o600)
      const digest = crypto.createHash('sha256')
      let count = 0, bytes = 0
      try {
        for await (const document of db.collection(c.name).find({}, { session, promoteValues: false, promoteLongs: false }).sort({ _id: 1 })) {
          const buffer = BSON.serialize(document)
          await file.writeFile(buffer)
          digest.update(buffer)
          count += 1
          bytes += buffer.length
        }
      } finally { await file.close() }
      manifest.collections[c.name] = { file: filename, count, bytes, sha256: digest.digest('hex'), options: c.options || {}, indexes: beforeIndexes[c.name] }
    }
    await session.commitTransaction()
    const after = (await db.listCollections().toArray()).filter((c) => !c.name.startsWith('system.'))
    if (JSON.stringify(metadata.map((c) => c.name).sort()) !== JSON.stringify(after.map((c) => c.name).sort())) throw new Error('CollectionListChanged')
    for (const c of after) {
      if (JSON.stringify(c.options || {}) !== JSON.stringify(metadata.find((m) => m.name === c.name).options || {})) throw new Error('CollectionOptionsChanged')
      if (JSON.stringify(await db.collection(c.name).indexes()) !== JSON.stringify(beforeIndexes[c.name])) throw new Error('IndexesChanged')
    }
    manifest.completedAt = new Date().toISOString()
    await fs.writeFile(path.join(directory, 'manifest.json'), `${BSON.EJSON.stringify(manifest, null, 2, { relaxed: false })}\n`, { mode: 0o600, flag: 'wx' })
    return manifest
  } finally {
    if (session.inTransaction()) await session.abortTransaction()
    await session.endSession()
  }
}

export async function mediaInventory(root) {
  const files = {}
  async function walk(directory, prefix = '') {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name
      const filename = path.join(directory, entry.name)
      if (entry.isSymbolicLink()) throw new Error('MediaSymlinkRefused')
      if (entry.isDirectory()) { await walk(filename, relative); continue }
      if (!entry.isFile()) throw new Error('UnsupportedMediaEntry')
      const before = await fs.stat(filename)
      const digest = crypto.createHash('sha256')
      const file = await fs.open(filename, 'r')
      try { for await (const bytes of file.createReadStream()) digest.update(bytes) } finally { await file.close() }
      const after = await fs.stat(filename)
      if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ino !== after.ino) throw new Error('MediaChangedDuringRead')
      files[relative] = { bytes: after.size, sha256: digest.digest('hex') }
    }
  }
  await walk(root)
  return files
}

async function main() {
  const mongoose = require('mongoose')
  const dotenv = require('dotenv')
  const root = process.cwd()
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'pine-full-backup-'))
  await fs.chmod(temporary, 0o700)
  let cancelled = false
  const cancel = () => { cancelled = true }
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP']
  for (const signal of signals) process.once(signal, cancel)
  const ensureRunning = () => { if (cancelled) throw new Error('BackupInterrupted') }
  try {
    const environmentFile = await fs.readFile(path.join(root, 'backend/.env'))
    const fileEnvironment = dotenv.parse(environmentFile)
    let rootEnvironmentFile
    try { rootEnvironmentFile = await fs.readFile(path.join(root, '.env')) } catch (error) { if (error.code !== 'ENOENT') throw error }
    const processes = JSON.parse(execFileSync('pm2', ['jlist'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }))
    const app = processes.find((p) => p.name === 'server')
    const uri = app?.pm2_env?.MONGODB_URI || app?.pm2_env?.env?.MONGODB_URI
    if (!uri || uri !== fileEnvironment.MONGODB_URI || app.pm2_env.status !== 'online') throw new Error('RuntimeConfigurationMismatch')
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000, autoIndex: false, autoCreate: false })
    if (mongoose.connection.db.databaseName !== 'pineneedledesigns') throw new Error('UnexpectedProductionDatabase')
    const payload = path.join(temporary, 'recovery')
    const configuration = path.join(payload, 'configuration')
    await fs.mkdir(configuration, { recursive: true, mode: 0o700 })
    const manifest = await exportDatabase(mongoose.connection.getClient(), mongoose.connection.db.databaseName, path.join(payload, 'database'), mongoose.mongo.BSON)
    ensureRunning()
    await fs.writeFile(path.join(configuration, 'backend.env'), environmentFile, { mode: 0o600 })
    if (rootEnvironmentFile) await fs.writeFile(path.join(configuration, 'root.env'), rootEnvironmentFile, { mode: 0o600 })
    const environment = { ...(rootEnvironmentFile ? dotenv.parse(rootEnvironmentFile) : {}), ...fileEnvironment }
    const keys = new Set([...Object.keys(environment), ...Object.keys(app.pm2_env.env || {}), 'NODE_ENV', 'PORT', 'MONGODB_URI', 'SESSION_SECRET', 'APP_BASE_URL'])
    for (const key of keys) {
      const value = app.pm2_env[key] ?? app.pm2_env.env?.[key]
      if (typeof value === 'string') environment[key] = value
    }
    await fs.writeFile(path.join(configuration, 'runtime-environment.json'), `${JSON.stringify(environment, null, 2)}\n`, { mode: 0o600 })
    const nginx = spawnSync('nginx', ['-T'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
    if (nginx.status !== 0) throw new Error('NginxConfigurationUnavailable')
    await fs.writeFile(path.join(configuration, 'nginx.conf.txt'), nginx.stdout, { mode: 0o600 })
    // Provider accounts and machine-specific SSH identities are not website data.
    const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
    const localChanges = execFileSync('git', ['diff', '--binary', 'HEAD', '--', 'backend/src', 'frontend/src', 'package.json', 'backend/package.json', 'frontend/package.json'], { maxBuffer: 16 * 1024 * 1024 })
    await fs.writeFile(path.join(configuration, 'uncommitted-source.patch'), localChanges, { mode: 0o600 })
    const media = await mediaInventory(path.join(root, 'backend/uploads'))
    ensureRunning()
    if (hash(await fs.readFile(path.join(root, 'backend/.env'))) !== hash(environmentFile)) throw new Error('ConfigurationChangedDuringBackup')
    await fs.writeFile(path.join(payload, 'media-manifest.json'), `${JSON.stringify({ sourceRevision: revision, databaseSnapshot: manifest.completedAt, consistency: 'Database is a consistent snapshot. Media and configuration are checked separately; this is not an atomic full-server image.', files: media }, null, 2)}\n`, { mode: 0o600 })
    // Only this nonsensitive inventory is sent separately for verification against
    // the existing retained media mirror. Private records stay in the ciphertext.
    const publicInventory = path.join(temporary, 'media-manifest.json')
    await fs.copyFile(path.join(payload, 'media-manifest.json'), publicInventory)
    await fs.chmod(publicInventory, 0o600)
    const publicKey = Buffer.from(process.env.PINE_BACKUP_PUBLIC_KEY_B64 || '', 'base64')
    const fingerprint = process.env.PINE_BACKUP_FINGERPRINT || ''
    if (!/^[A-F0-9]{40}$/.test(fingerprint) || !publicKey.toString().includes('BEGIN PGP PUBLIC KEY BLOCK')) throw new Error('InvalidRecoveryPublicKey')
    const keyFile = path.join(temporary, 'recovery-public.asc')
    await fs.writeFile(keyFile, publicKey, { mode: 0o600 })
    const home = path.join(temporary, 'gnupg')
    await fs.mkdir(home, { mode: 0o700 })
    const options = { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 }
    execFileSync('gpg', ['--no-options', '--homedir', home, '--batch', '--import', keyFile], options)
    const archive = path.join(temporary, 'recovery.tar.gz')
    execFileSync('tar', ['-czf', archive, '-C', temporary, 'recovery'], options)
    const encrypted = path.join(temporary, 'recovery.tar.gz.gpg')
    execFileSync('gpg', ['--no-options', '--homedir', home, '--batch', '--trust-model', 'always', '--recipient', fingerprint, '--output', encrypted, '--encrypt', archive], options)
    ensureRunning()
    // Package only the encrypted archive and its media inventory for transport.
    const transport = path.join(temporary, 'transport.tar')
    execFileSync('tar', ['-cf', transport, '-C', temporary, 'recovery.tar.gz.gpg', 'media-manifest.json'], options)
    const file = await fs.open(transport, 'r')
    try {
      await pipeline(file.createReadStream(), process.stdout)
    } finally { await file.close() }
  } finally {
    await mongoose.disconnect()
    await fs.rm(temporary, { recursive: true, force: true })
    for (const signal of signals) process.removeListener(signal, cancel)
  }
}

if (process.env.PINE_FULL_BACKUP_EXPORT === '1') {
  main().catch((error) => {
    // Driver/CLI errors can embed credentials. Never log their message or stack.
    process.stderr.write(`Full database backup failed (${error.name}).\n`)
    process.exitCode = 1
  })
}
