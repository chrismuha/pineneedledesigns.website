import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { createConnection } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const frontendPort = Number(process.env.VITE_PORT || 5203)
const frontendUrl = `http://127.0.0.1:${frontendPort}`
const mongoPort = 27017
process.env.APP_BASE_URL = frontendUrl
process.env.CLOVER_BOOKING_DEPOSITS_ENABLED = 'false'

const { config } = await import('../backend/src/config/index.js')
process.env.VITE_LIVE_STOREFRONT ??= process.env.MONGODB_URI ? 'false' : 'true'
const children = []
const shutdown = new AbortController()
let vite

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => shutdown.abort())
}

function startChild(command, args, options, label) {
  const child = spawn(command, args, { stdio: 'inherit', ...options })
  const closed = new Promise((resolve) => child.once('close', resolve))
  children.unshift({ child, closed })
  child.on('error', (error) => {
    shutdown.abort(new Error(`Could not start ${label}: ${error.message}`))
  })
  child.on('exit', (code, signal) => {
    shutdown.abort(new Error(`${label} stopped (${signal || `exit ${code}`}).`))
  })
}

function portIsListening(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: '127.0.0.1', port })
    const finish = (listening) => {
      socket.destroy()
      resolve(listening)
    }
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
    socket.setTimeout(500, () => finish(false))
  })
}

async function waitFor(check, timeout, failureMessage) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    shutdown.signal.throwIfAborted()
    if (await check()) return
    await delay(250, undefined, { signal: shutdown.signal })
  }
  throw new Error(failureMessage)
}

async function ensureMongo() {
  if (process.env.MONGODB_URI || await portIsListening(mongoPort)) return

  const localData = process.platform === 'darwin'
    ? join(homedir(), 'Library', 'Application Support')
    : process.env.LOCALAPPDATA || join(homedir(), '.local', 'share')
  const dbPath = join(localData, 'Pine Needle Designs', 'mongodb')
  await mkdir(dbPath, { recursive: true })
  console.log(`Starting local MongoDB (data: ${dbPath})`)
  startChild('mongod', [
    '--bind_ip', '127.0.0.1',
    '--port', String(mongoPort),
    '--dbpath', dbPath,
    '--logpath', join(dbPath, 'mongod.log'),
    '--logappend',
  ], {}, 'MongoDB (install MongoDB Community or configure MONGODB_URI)')
  await waitFor(() => portIsListening(mongoPort), 15000, `MongoDB did not start. See ${join(dbPath, 'mongod.log')}.`)
}

async function backendIsHealthy() {
  try {
    const response = await fetch(`http://127.0.0.1:${config.port}/api/health`, {
      signal: AbortSignal.timeout(800),
    })
    return response.ok && (await response.json()).mongo === 'connected'
  } catch {
    return false
  }
}

async function hasLiveSuccessStories() {
  if (process.env.VITE_LIVE_STOREFRONT !== 'true') return false
  try {
    const response = await fetch(new URL('/api/success-stories', config.productionMediaOrigin), {
      signal: AbortSignal.timeout(2000),
    })
    return response.ok && Array.isArray(await response.json())
  } catch {
    return false
  }
}

async function openChrome() {
  if (process.env.BROWSER === 'none') return
  if (process.platform !== 'darwin') {
    vite.openBrowser()
    return
  }
  try {
    await new Promise((resolve, reject) => {
      const browser = spawn('open', ['-a', 'Google Chrome', frontendUrl], { stdio: 'inherit' })
      browser.once('error', reject)
      browser.once('close', (code) => {
        if (code === 0) resolve()
        else reject(new Error(`open exited with code ${code}`))
      })
    })
  } catch (error) {
    console.warn(`Could not open Google Chrome (${error.message}). Open ${frontendUrl} in Chrome.`)
  }
}

try {
  if (frontendPort === config.port) throw new Error('The frontend and API need different ports.')
  const occupied = await Promise.all([frontendPort, config.port].map(portIsListening))
  if (occupied[0]) throw new Error(`Frontend port ${frontendPort} is already in use.`)
  if (occupied[1]) throw new Error(`API port ${config.port} is already in use.`)
  await ensureMongo()
  startChild(process.execPath, ['--watch', 'src/server.js'], { cwd: join(root, 'backend') }, 'Backend')
  await waitFor(backendIsHealthy, 35000, 'The backend did not become healthy. Check the server output above.')
  process.env.PINE_LIVE_SUCCESS_STORIES = String(await hasLiveSuccessStories())
  vite = await createServer({
    root: join(root, 'frontend'),
    server: { port: frontendPort, open: false },
  })
  await vite.listen()
  vite.printUrls()
  if (process.env.VITE_LIVE_STOREFRONT === 'true') {
    console.log('Storefront catalog, media, and shipping settings are served by the live site.')
  }
  await openChrome()
  if (!shutdown.signal.aborted) {
    await new Promise((resolve) => shutdown.signal.addEventListener('abort', resolve, { once: true }))
  }
  shutdown.signal.throwIfAborted()
} catch (error) {
  const failure = shutdown.signal.aborted ? shutdown.signal.reason : error
  if (failure.name !== 'AbortError') {
    console.error(failure.message)
    process.exitCode = 1
  }
} finally {
  await vite?.close()
  for (const { child, closed } of children) {
    child.kill('SIGTERM')
    await closed
  }
}
