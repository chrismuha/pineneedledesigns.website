<script setup>
import { computed, onUnmounted, ref } from 'vue'
import { dashboardApi } from '../../api/dashboard.js'
import DashboardConfirmDialog from './DashboardConfirmDialog.vue'

const stories = ref([])
const id = ref('')
const title = ref('')
const description = ref('')
const busy = ref(false)
const loaded = ref(false)
const message = ref('')
const preview = ref('')
const picker = ref(null)
const alt = ref('')
const replacing = ref(null)
const deleting = ref(null)
const story = computed(() => stories.value.find(item => item.id === id.value))
const photos = computed(() => story.value?.photo ? [story.value, ...story.value.pictures] : [])
const picking = computed(() => !!story.value && (!!preview.value || replacing.value !== null))
const changed = computed(() => story.value &&
  (title.value !== story.value.title || description.value !== story.value.description))
const deleteMessage = computed(() => {
  if (deleting.value === null) return ''
  const selected = photos.value[deleting.value]
  const consequence = photos.value.length === 1
    ? 'The story will leave the homepage until you add another photo. Its text will stay here.'
    : deleting.value === 0 ? 'The next photo will become the cover.' : 'The other photos will stay in place.'
  return `Remove “${selected.alt}” from “${story.value.title}”? ${consequence}`
})

function choose(file) {
  URL.revokeObjectURL(preview.value)
  preview.value = file ? URL.createObjectURL(file) : ''
  if (file && replacing.value !== null) picker.value?.scrollIntoView({ block: 'center' })
  if (!file && picker.value) picker.value.value = ''
  alt.value = ''
  message.value = ''
}
onUnmounted(() => URL.revokeObjectURL(preview.value))

function selectStory(value) {
  id.value = value
  title.value = story.value?.title || ''
  description.value = story.value?.description || ''
  replacing.value = null
  deleting.value = null
  choose(null)
}

function replace(index) {
  choose(null)
  replacing.value = index
  if (index !== null) picker.value?.click()
}

async function refresh(selected = id.value) {
  stories.value = await dashboardApi.getStories()
  selectStory(stories.value.some(item => item.id === selected) ? selected : '')
  loaded.value = true
}

async function load() {
  if (busy.value) return
  busy.value = true
  try {
    await refresh()
  } catch {
    message.value = 'Could not load stories. Try Reload stories.'
  } finally {
    busy.value = false
  }
}

async function save(action, success) {
  if (busy.value) return
  busy.value = true
  message.value = 'Saving…'
  try {
    const result = await action()
    deleting.value = null
    try {
      await refresh(result.id)
      message.value = success
    } catch {
      loaded.value = false
      message.value = 'Saved. Reload stories to see the changes.'
    }
  } catch (error) {
    message.value = error.message
    if (error.status === 409 && id.value) loaded.value = false
  } finally {
    deleting.value = null
    busy.value = false
  }
}

function saveText() {
  if (!changed.value || !title.value.trim() || !description.value.trim()) return
  save(() => dashboardApi.editStory(id.value, {
    title: title.value, description: description.value, revision: story.value.revision,
  }), 'Story updated.')
}

function publish() {
  if (!preview.value || !alt.value.trim() || !title.value.trim() || !description.value.trim()) return
  const body = new FormData()
  body.set('photo', picker.value.files[0])
  body.set('alt', alt.value)
  if (story.value && (replacing.value !== null || !photos.value.length)) {
    body.set('revision', story.value.revision)
    return save(() => dashboardApi.replaceStoryPhoto(id.value, replacing.value ?? 0, body),
      photos.value.length ? 'Photo replaced.' : 'Story back on the homepage.')
  }
  if (id.value) body.set('id', id.value)
  else {
    body.set('title', title.value)
    body.set('description', description.value)
  }
  save(() => dashboardApi.addStoryPhoto(body), 'Photo published. Choose another to add it to this story.')
}

function remove() {
  save(() => dashboardApi.deleteStoryPhoto(id.value, deleting.value, story.value.revision), 'Photo deleted.')
}
</script>

<template>
  <details @toggle="$event.target.open && !loaded && load()">
    <summary><i class="bi bi-images"></i> Success Stories • Add photos and edit stories</summary>
    <p role="status">{{ message }}</p>
    <button v-if="!loaded" class="btn-outline" :disabled="busy" type="button" @click="load">Reload stories</button>
    <fieldset v-else :disabled="busy || deleting !== null">
      <label>Homepage story
        <select :disabled="changed || picking" :value="id" @change="selectStory($event.target.value)">
          <option value="">Create a new story</option>
          <option v-for="item in stories" :key="item.id" :value="item.id">{{ item.title }}{{ item.photo ? '' : ' (hidden)' }}</option>
        </select>
      </label>
      <form @submit.prevent="story && !picking ? saveText() : publish()">
        <label>Title<input v-model="title" :disabled="picking" required maxlength="120"></label>
        <label>Story<textarea v-model="description" :disabled="picking" required maxlength="1000" rows="3"></textarea></label>
        <template v-if="story">
          <div v-if="!picking" class="actions">
            <button class="btn-primary" :disabled="!changed || !title.trim() || !description.trim()">Save story text</button>
            <button v-if="changed" type="button" class="btn-outline" @click="selectStory(id)">Discard changes</button>
          </div>
          <p v-if="changed">Save or discard text changes before changing photos.</p>
          <p v-else-if="!photos.length">This story is hidden. Add a photo to publish it again.</p>
          <div class="gallery">
            <div v-for="(photo, index) in photos" :key="photo.photo" class="photo">
              <img :src="photo.photo" :alt="photo.alt" loading="lazy">
              <strong>{{ index ? 'Photo ' + (index + 1) : 'Cover photo' }}</strong>
              <div class="actions">
                <button class="btn-outline" type="button" :disabled="changed || picking" :aria-label="'Replace photo ' + (index + 1)" @click="replace(index)">Replace</button>
                <button class="btn-danger" type="button" :disabled="changed || picking" :aria-label="'Delete photo ' + (index + 1)" @click="deleting = index">Delete</button>
              </div>
            </div>
          </div>
        </template>
        <fieldset :disabled="changed">
          <strong>{{ replacing === null ? 'Add a photo' : 'Replace photo ' + (replacing + 1) }}</strong>
          <button v-if="picking" type="button" class="btn-outline" @click="replace(null)">
            {{ replacing === null ? 'Cancel upload' : 'Cancel replacement' }}
          </button>
          <label>JPEG, PNG or WebP up to 12 MB
            <input ref="picker" class="dashboard-file-input" type="file" accept="image/jpeg,image/png,image/webp" :required="!story || picking" @change="choose($event.target.files[0])">
          </label>
          <img v-if="preview" :src="preview" alt="Selected photo preview">
          <label>Describe the photo for screen readers<input v-model="alt" :required="!story || picking" maxlength="300"></label>
          <button type="submit" class="btn-primary" :disabled="!preview || !alt.trim() || !title.trim() || !description.trim()">
            {{ replacing === null ? 'Publish photo to homepage' : 'Publish replacement' }}
          </button>
        </fieldset>
      </form>
    </fieldset>
    <DashboardConfirmDialog :open="deleting !== null" title="Delete photo?" :message="deleteMessage"
      confirm-label="Delete photo" :busy="busy" @cancel="deleting = null" @confirm="remove" />
  </details>
</template>

<style scoped>
summary { cursor: pointer; font-size: 14pt; font-weight: 600; }
fieldset, form, label, .photo { display: grid; gap: 8pt; min-width: 0; }
fieldset { border: none; margin: 0; padding: 10pt 0 0; max-width: 480pt; }
form, fieldset { gap: 12pt; }
input, textarea, select { min-width: 0; padding: 8pt; font-size: 12pt; border-radius: 6pt; }
.gallery { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 150pt), 1fr)); gap: 12pt; }
.actions { display: flex; flex-wrap: wrap; gap: 6pt; }
.actions button { flex: 1; }
img { max-height: 180pt; max-width: 100%; border-radius: 8pt; }
.photo img { width: 100%; height: 132pt; object-fit: contain; }
</style>
