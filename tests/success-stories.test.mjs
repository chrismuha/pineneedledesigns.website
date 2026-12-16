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
