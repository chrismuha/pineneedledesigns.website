import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import express from 'express'
import mongoose from 'mongoose'
import sharp from 'sharp'
import dashboard from '../backend/src/routes/dashboard.js'
import stories from '../backend/src/routes/successStories.js'

// Discover the local server automatically; TEST_MONGOD can override its location.
// Always start a temporary localhost database. Never use the app database.
const mongod = process.env.TEST_MONGOD || 'mongod'
const mongodCheck = spawnSync(mongod, ['--version'], { encoding: 'utf8' })
const missingMongo = !process.env.TEST_MONGOD && mongodCheck.error?.code === 'ENOENT'
test('edit, replace, delete, hide and restore a story', {
  skip: missingMongo ? 'Install MongoDB Community or set TEST_MONGOD to its executable.' : false,
  timeout: 60000,
}, async t => {
  assert.equal(mongodCheck.status, 0, mongodCheck.error?.message || mongodCheck.stderr)
  const dir = await mkdtemp(join(tmpdir(), 'stories-'))
  const db = spawn(mongod, ['--dbpath', dir, '--bind_ip', '127.0.0.1', '--port', '0', '--nounixsocket'])
  const exited = once(db, 'exit')
  t.after(async () => {
    await mongoose.disconnect()
    db.kill()
    await exited
    await rm(dir, { recursive: true })
  })
  let port
  for await (const line of createInterface({ input: db.stdout })) {
    if (line.includes('Waiting for connections')) {
      port = JSON.parse(line).attr.port
      break
    }
  }
  assert.ok(port)
  db.stdout.resume()
  await mongoose.connect('mongodb://127.0.0.1:' + port + '/story_test')
  const app = express().use(express.json()).use('/api/dashboard', dashboard).use('/api/success-stories', stories)
  const server = app.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  const url = origin + '/api/dashboard/success-stories'
  const get = async (publicView = false) => (await fetch(publicView ? origin + '/api/success-stories' : url)).json()
  const current = async () => (await get())[0]
  const send = async (path, method, data, expected = 200) => {
    const form = data instanceof FormData
    const response = await fetch(url + path, {
      method, body: form ? data : JSON.stringify(data),
      headers: form ? {} : { 'Content-Type': 'application/json' },
    })
    assert.equal(response.status, expected, await response.text())
  }
  const photo = async (color, fields, index) => {
    const image = await sharp({ create: { width: 40, height: 60, channels: 3, background: color } }).png().toBuffer()
    const data = new FormData()
    for (const [key, value] of Object.entries(fields)) data.set(key, value)
    data.set('alt', color)
    data.set('photo', new Blob([image]), 'photo.png')
    if (index == null) return send('', 'POST', data, 201)
    data.set('revision', (await current()).revision)
    return send('/autumn/photos/' + index, 'PUT', data)
  }
  const remove = async index => send('/autumn/photos/' + index, 'DELETE', { revision: (await current()).revision })
  await photo('red', { title: 'Autumn', description: 'A wedding' })
  await photo('green', { id: 'autumn' })
  await photo('blue', { id: 'autumn' })
  const { revision, photo: original } = await current()
  await send('/autumn', 'PATCH', { revision, title: {}, description: 'New' }, 400)
  await send('/autumn', 'PATCH', { revision, title: 'Fall', description: 'New' })
  await send('/autumn/photos/0', 'DELETE', { revision }, 409)
  const [edited] = await get(true)
  assert.equal(edited.title, 'Fall')
  assert.equal(edited.description, 'New')
  assert.equal(edited.alt, 'red')
  await photo('yellow', {}, 0)
  await photo('purple', {}, 1)
  const replaced = await current()
  assert.notEqual(replaced.photo, original)
  assert.equal(replaced.alt, 'yellow')
  assert.deepEqual(replaced.pictures.map(p => p.alt), ['purple', 'blue'])
  for (const item of [replaced, ...replaced.pictures]) {
    assert.equal((await fetch(origin + item.photo)).status, 200)
  }
  await remove(2)
  await remove(0)
  assert.equal((await current()).alt, 'purple')
  await remove(0)
  assert.deepEqual(await get(true), [])
  assert.equal((await current()).photo, null)
  assert.equal((await fetch(origin + original)).status, 404)
  await photo('orange', {}, 0)
  const [restored] = await get(true)
  assert.equal(restored.title, 'Fall')
  assert.equal(restored.alt, 'orange')
})
