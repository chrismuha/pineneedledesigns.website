import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import sharp from 'sharp'
import { once } from 'node:events'
import dashboard from '../backend/src/routes/dashboard.js'
import stories from '../backend/src/routes/successStories.js'
import { SuccessStory } from '../backend/src/models/SuccessStory.js'

test('publishes and appends photos without changing the cover or caption', async t => {
  const app = express().use('/dashboard', dashboard).use('/stories', stories)
  const server = app.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  let story
  t.mock.method(SuccessStory, 'create', async data => {
    story = new SuccessStory(data)
    await story.validate()
    return story
  })
  t.mock.method(SuccessStory, 'updateOne', async (where, update) => {
    assert.equal(where._id, story.id)
    assert.equal(where.published, true)
    story.pictures.push(update.$push.pictures)
    await story.validate()
    return { matchedCount: 1 }
  })
  const upload = (photo, id = '') => {
    const form = new FormData()
    if (id) form.set('id', id)
    else {
      form.set('title', 'Wedding')
      form.set('description', 'An autumn wedding')
    }
    form.set('alt', id ? 'Back' : 'Front')
    form.set('photo', new Blob([photo]), 'test.png')
    return fetch(url + '/dashboard/success-stories', { method: 'POST', body: form })
  }
  assert.equal((await upload('bad')).status, 400)
  const image = await sharp({ create: { width: 80, height: 50, channels: 3, background: 'red' } }).png().toBuffer()
  assert.equal((await upload(image)).status, 201)
  const cover = Buffer.from(story.photoData)
  assert.equal((await upload(image, story.id)).status, 201)
  assert.deepEqual(Buffer.from(story.photoData), cover)
  assert.equal(story.pictures.length, 1)
  assert.equal(story.title, 'Wedding')
  t.mock.method(SuccessStory, 'find', filter => {
    assert.equal(filter.published, true)
    return { select: () => ({ sort: () => ({ lean: () => [story.toObject()] }) }) }
  })
  const [entry] = await (await fetch(url + '/stories')).json()
  assert.equal(entry.photo, '/api/success-stories/photos/wedding-picture-01.webp')
  assert.deepEqual(entry.pictures, [{
    photo: '/api/success-stories/photos/wedding-picture-02.webp', alt: 'Back', width: 80, height: 50,
  }])
  t.mock.method(SuccessStory, 'findOne', filter => {
    assert.deepEqual(filter, { _id: 'wedding', published: true })
    return {
      select: projection => {
        if (projection.includes('+photoData')) return story
        return { slice(field, range) {
          assert.equal(field, 'pictures')
          assert.deepEqual(range, [0, 1])
          return story
        } }
      },
    }
  })
  for (const photo of [entry.photo, entry.pictures[0].photo]) {
    const response = await fetch(url + photo.replace('/api/success-stories', '/stories'))
    assert.equal(response.status, 200)
    assert.equal((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).format, 'webp')
  }
})

test('photo-only stories have unique IDs and accept blank metadata when adding or editing', async t => {
  const app = express().use(express.json()).use('/dashboard', dashboard)
  const server = app.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const url = `http://127.0.0.1:${server.address().port}/dashboard/success-stories`
  const created = []
  t.mock.method(SuccessStory, 'create', async data => {
    const record = new SuccessStory(data)
    await record.validate()
    created.push(record)
    return record
  })
  const updates = []
  t.mock.method(SuccessStory, 'updateOne', async (filter, update) => {
    updates.push(update)
    if (update.$push) {
      created[0].pictures.push(update.$push.pictures)
      await created[0].validate()
    }
    return { matchedCount: 1 }
  })
  const image = await sharp({ create: { width: 20, height: 30, channels: 3, background: 'blue' } }).png().toBuffer()
  const upload = async (fields = {}) => {
    const form = new FormData()
    for (const [key, value] of Object.entries(fields)) form.set(key, value)
    form.set('photo', new Blob([image]), 'photo.png')
    return fetch(url, { method: 'POST', body: form })
  }
  assert.equal((await upload()).status, 201)
  assert.equal((await upload({ title: '  ', description: '', alt: '' })).status, 201)
  assert.notEqual(created[0].id, created[1].id)
  assert.equal(created[0].title, '')
  assert.equal(created[0].description, '')
  assert.equal(created[0].photoAlt, '')
  assert.equal((await upload({ id: created[0].id })).status, 201)
  assert.equal(created[0].pictures[0].alt, '')
  const edit = await fetch(`${url}/${created[0].id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision: 0, title: '', description: '' }),
  })
  assert.equal(edit.status, 200)
  assert.deepEqual(updates.at(-1).$set, { title: '', description: '' })
  assert.equal((await upload({ title: 'x'.repeat(121) })).status, 400)
  assert.equal((await upload({ alt: 'x'.repeat(301) })).status, 400)
})

test('photo publishing writes text and image together and rejects stale changes', async t => {
  const app = express().use('/dashboard', dashboard)
  const server = app.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const url = `http://127.0.0.1:${server.address().port}/dashboard/success-stories`
  let matched = true
  const writes = []
  t.mock.method(SuccessStory, 'updateOne', async (filter, update) => {
    writes.push({ filter, update })
    return { matchedCount: matched ? 1 : 0 }
  })
  t.mock.method(SuccessStory, 'findOne', () => ({ select: async () => ({ photoData: Buffer.from('old'), pictures: [] }) }))
  const image = await sharp({ create: { width: 20, height: 30, channels: 3, background: 'blue' } }).png().toBuffer()
  const publish = (replacement = false) => {
    const form = new FormData()
    form.set('title', 'Changed title')
    form.set('description', '')
    form.set('revision', '123')
    form.set('alt', '')
    if (!replacement) form.set('id', 'wedding')
    form.set('photo', new Blob([image]), 'photo.png')
    return fetch(url + (replacement ? '/wedding/photos/0' : ''), { method: replacement ? 'PUT' : 'POST', body: form })
  }
  assert.equal((await publish()).status, 201)
  assert.equal(writes.length, 1)
  assert.deepEqual(writes[0].update.$set, { title: 'Changed title', description: '' })
  assert.ok(writes[0].update.$push.pictures.data.length)
  assert.equal(writes[0].filter.updatedAt.getTime(), 123)
  assert.equal(writes[0].filter._id, 'wedding')
  assert.equal((await publish(true)).status, 200)
  assert.equal(writes.length, 2)
  assert.equal(writes[1].update.$set.title, 'Changed title')
  assert.equal(writes[1].update.$set.description, '')
  assert.ok(writes[1].update.$set.photoData.length)
  matched = false
  assert.equal((await publish()).status, 409)
})
