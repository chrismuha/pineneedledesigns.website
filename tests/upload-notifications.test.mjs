import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'

const source = await readFile(new URL('../frontend/src/api/dashboard.js', import.meta.url), 'utf8')
function api({ event = 'load', status = 201, tokenFails = false } = {}) {
  const notices = []
  class Xhr {
    listeners = {}
    upload = { addEventListener() {} }
    status = status
    responseText = status >= 400 ? JSON.stringify({ error: 'Photo could not be saved.' }) : '{}'
    open() {}
    setRequestHeader() {}
    addEventListener(name, fn) { this.listeners[name] = fn }
    send() { this.listeners[event]() }
  }
  const context = vm.createContext({
    FormData, XMLHttpRequest: Xhr,
    getCsrfToken: async () => { if (tokenFails) throw new Error('Session unavailable'); return 'token' },
    clearCsrfToken() {}, showDashboardToast: (message, options) => notices.push({ message, ...options }),
    fetch: async () => ({ ok: true, headers: new Headers({ 'Content-Type': 'application/json' }), json: async () => ({}) }),
  })
  vm.runInContext(source.replace(/^import .*$/gm, '').replace('export const dashboardApi', 'globalThis.dashboardApi'), context)
  return { client: context.dashboardApi, notices }
}

test('Collections and Success Stories show success notifications for completed uploads', async () => {
  for (const method of ['createProduct', 'addStoryPhoto']) {
    const app = api()
    await app.client[method](new FormData())
    assert.equal(app.notices.length, 1)
    assert.equal(app.notices[0].type, 'success')
    assert.match(app.notices[0].message, /uploaded successfully/)
  }
  const app = api()
  await app.client.replaceStoryPhoto('story', 0, new FormData())
  assert.equal(app.notices[0].type, 'success')
  await app.client.editStory('story', { title: '' })
  assert.equal(app.notices[1].type, 'success')
})

test('server rejection, interruption, cancellation, and session failure show upload failures', async () => {
  for (const options of [{ status: 400 }, { event: 'error' }, { event: 'abort' }, { tokenFails: true }]) {
    const app = api(options)
    await assert.rejects(app.client.addStoryPhoto(new FormData()))
    assert.equal(app.notices.length, 1)
    assert.equal(app.notices[0].title, 'Upload failed')
    assert.notEqual(app.notices[0].type, 'success')
  }
})

test('notifications stay visible until dismissed or their display duration ends', async () => {
  const component = await readFile(new URL('../frontend/src/components/DashboardNotifications.vue', import.meta.url), 'utf8')
  const listeners = new Map()
  const timers = []
  let mount
  const context = vm.createContext({
    ref: value => ({ value }), onMounted: fn => { mount = fn }, onBeforeUnmount() {},
    window: {
      addEventListener: (name, fn) => listeners.set(name, fn),
      setTimeout: fn => timers.push(fn),
    },
  })
  const script = component.match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '')
  vm.runInContext(`${script}\nglobalThis.notices = { toasts, dismissToast }`, context)
  mount()
  listeners.get('dashboard-toast')({ detail: { message: 'Photo uploaded successfully.', type: 'success' } })
  assert.equal(context.notices.toasts.value.length, 1)
  timers.shift()()
  assert.equal(context.notices.toasts.value.length, 0)
})
