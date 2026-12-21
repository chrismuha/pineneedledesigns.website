import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'

const source = await readFile(new URL('../frontend/src/components/dashboard/DashboardStories.vue', import.meta.url), 'utf8')
function editor(overrides = {}) {
  const navigation = []
  const uploads = []
  const edits = []
  const replacements = []
  const context = vm.createContext({
    ref: value => ({ value }), computed: fn => ({ get value() { return fn() } }),
    onUnmounted() {}, URL: { createObjectURL: file => `blob:${file.name}`, revokeObjectURL() {} },
    useRouter: () => ({ async push(target) { navigation.push(target) } }),
    FormData, dashboardApi: {
      async addStoryPhoto(body) { uploads.push(body); return { id: 'wedding' } },
      async editStory(id, details) { edits.push({ id, details }); return { id } },
      async replaceStoryPhoto(id, index, body) { replacements.push({ id, index, body }); return { id } },
      async getStories() { return [] },
      ...overrides,
    },
  })
  const script = source.match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '')
  vm.runInContext(`${script}\nglobalThis.editor = { choose, previewFailed, publish, preview, previewReady, selectedFile, title, description, alt, message, uploadHint, stories, selectStory, replacing, canPublish }`, context)
  return { ...context.editor, uploads, edits, replacements, navigation }
}
const photo = (name, type, size = 100) => ({ name, type, size })

test('unsupported and oversized selections explain recovery without leaving a broken preview', () => {
  const app = editor()
  app.choose(photo('phone.HEIC', 'image/heic'))
  assert.match(app.message.value, /JPEG/)
  assert.equal(app.preview.value, '')
  app.choose(photo('large.jpg', 'image/jpeg', 13 * 1024 * 1024))
  assert.match(app.message.value, /12 MB/)
  assert.equal(app.selectedFile.value, null)
  app.choose(photo('empty.png', 'image/png', 0))
  assert.match(app.message.value, /nonempty/)
})

test('unreadable photos show an error, and a later valid choice can recover', () => {
  const app = editor()
  app.choose(photo('broken.jpg', 'image/jpeg'))
  app.previewFailed(app.preview.value)
  assert.equal(app.preview.value, '')
  assert.match(app.message.value, /could not be opened/)
  app.choose(photo('good.png', 'image/png'))
  assert.equal(app.message.value, '')
  assert.equal(app.preview.value, 'blob:good.png')
  app.previewFailed('blob:broken.jpg')
  assert.equal(app.preview.value, 'blob:good.png')
})

test('publishing accepts blank text and waits for a readable preview', async () => {
  const app = editor()
  const file = new Blob(['image'], { type: 'image/png' })
  Object.defineProperty(file, 'name', { value: 'photo.png' })
  app.choose(file)
  app.publish()
  assert.equal(app.uploads.length, 0)
  app.previewReady.value = true
  assert.match(app.uploadHint.value, /text fields are optional/)
  assert.match(app.uploadHint.value, /Photo ready/)
  app.publish()
  assert.equal(app.uploads.length, 1)
  assert.equal(app.uploads[0].get('photo').size, file.size)
  assert.equal(app.uploads[0].get('title'), '')
  assert.equal(app.uploads[0].get('description'), '')
  assert.equal(app.uploads[0].get('alt'), '')
  await new Promise(resolve => setImmediate(resolve))
  assert.match(app.message.value, /Photo published/)
})

function existingStory(app) {
  app.stories.value = [{ id: 'wedding', title: 'Wedding', description: 'Original', photo: '/cover.webp', pictures: [], revision: 123 }]
  app.selectStory('wedding')
}

test('Publish saves text edits without requiring another photo', async () => {
  const app = editor()
  existingStory(app)
  app.title.value = ''
  app.description.value = 'Updated story'
  assert.equal(app.canPublish.value, true)
  app.publish()
  assert.equal(app.edits.length, 1)
  assert.equal(app.edits[0].details.title, '')
  assert.equal(app.edits[0].details.description, 'Updated story')
  assert.equal(app.uploads.length, 0)
})

test('Publish includes edited text and revision with added or replacement photos', () => {
  for (const replacement of [false, true]) {
    const app = editor()
    existingStory(app)
    const file = new Blob(['photo'], { type: 'image/png' })
    Object.defineProperty(file, 'name', { value: 'photo.png' })
    app.choose(file)
    app.previewReady.value = true
    app.title.value = 'Updated title'
    app.description.value = ''
    if (replacement) app.replacing.value = 0
    app.publish()
    const body = replacement ? app.replacements[0].body : app.uploads[0]
    assert.equal(body.get('title'), 'Updated title')
    assert.equal(body.get('description'), '')
    assert.equal(body.get('revision'), '123')
    assert.equal(app.edits.length, 0)
  }
})


test('successful Save opens the saved photo on the homepage', async () => {
  const app = editor()
  existingStory(app)
  const file = new Blob(['photo'], { type: 'image/png' })
  Object.defineProperty(file, 'name', { value: 'photo.png' })
  app.choose(file)
  app.previewReady.value = true
  await app.publish()
  assert.equal(app.navigation.length, 1)
  assert.equal(app.navigation[0].path, '/')
  assert.equal(app.navigation[0].hash, '#success-stories')
  assert.equal(app.navigation[0].query.successStory, 'wedding')
  assert.equal(app.navigation[0].query.successPhoto, '1')
})

test('failed Save stays in the editor and preserves the selected photo', async () => {
  const app = editor({ async addStoryPhoto() { throw new Error('Upload failed') } })
  const file = new Blob(['photo'], { type: 'image/png' })
  Object.defineProperty(file, 'name', { value: 'photo.png' })
  app.choose(file)
  app.previewReady.value = true
  await app.publish()
  assert.equal(app.navigation.length, 0)
  assert.equal(app.selectedFile.value, file)
  assert.equal(app.message.value, 'Upload failed')
})

test('homepage selects the saved story photo after loading and scrolls it into view', async () => {
  const homepage = await readFile(new URL('../frontend/src/components/SuccessStories.vue', import.meta.url), 'utf8')
  let mounted
  let scrolled = false
  const context = vm.createContext({
    ref: value => ({ value }), computed: fn => ({ get value() { return fn() } }), watch() {},
    onMounted: fn => { mounted = fn }, onBeforeUnmount() {}, nextTick: async () => {}, AbortController,
    useRoute: () => ({ hash: '#success-stories', query: { successStory: 'wedding', successPhoto: '1' } }),
    window: { matchMedia: () => ({ matches: false, addEventListener() {} }) },
    document: { getElementById: () => ({ scrollIntoView() { scrolled = true } }) }, console,
    catalogApi: { async getSuccessStories() {
      return [{ id: 'other', photo: '/other.webp' }, { id: 'wedding', photo: '/cover.webp', pictures: [{ photo: '/new.webp' }] }]
    } },
  })
  const script = homepage.match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '')
  vm.runInContext(`${script}\nglobalThis.result = { currentStory, paused }`, context)
  await mounted()
  assert.equal(context.result.currentStory.value.photo, '/new.webp')
  assert.equal(context.result.paused.value, true)
  assert.equal(scrolled, true)
})
