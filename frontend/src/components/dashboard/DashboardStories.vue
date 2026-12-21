<script setup>
import { computed, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { dashboardApi } from '../../api/dashboard.js'
import DashboardConfirmDialog from './DashboardConfirmDialog.vue'

const router = useRouter()
const stories = ref([])
const id = ref('')
const title = ref('')
const description = ref('')
const busy = ref(false)
const loaded = ref(false)
const message = ref('')
const preview = ref('')
const selectedFile = ref(null)
const previewReady = ref(false)
const picker = ref(null)
const alt = ref('')
const replacing = ref(null)
const deleting = ref(null)
const story = computed(() => stories.value.find(item => item.id === id.value))
const photos = computed(() => story.value?.photo ? [story.value, ...story.value.pictures] : [])
const picking = computed(() => !!story.value && (!!preview.value || replacing.value !== null))
const changed = computed(() => story.value &&
  (title.value !== (story.value.title || '') || description.value !== (story.value.description || '')))
const deleteMessage = computed(() => {
  if (deleting.value === null) return ''
  const selected = photos.value[deleting.value]
  const consequence = photos.value.length === 1
    ? 'The story will leave the homepage until you add another photo. Its text will stay here.'
    : deleting.value === 0 ? 'The next photo will become the cover.' : 'The other photos will stay in place.'
  return `Remove “${selected.alt}” from “${story.value.title || 'Untitled story'}”? ${consequence}`
})

const uploadHint = computed(() => {
  if (!selectedFile.value && changed.value) return 'Select Save to save your changes. You can also choose a photo to save both together.'
  if (!selectedFile.value) return 'Choose one JPEG, PNG or WebP photo up to 12 MB. For HEIC photos, export or share a JPEG copy first.'
  if (!previewReady.value) return 'Loading photo preview…'
  return 'Photo ready. All text fields are optional. Select Save to put it on the homepage.'
})

function previewFailed(url) {
  if (url !== preview.value) return
  choose(null)
  message.value = 'This photo could not be opened. Export it as JPEG, PNG or WebP and choose the exported copy.'
}

function choose(file) {
  URL.revokeObjectURL(preview.value)
  preview.value = ''
  selectedFile.value = null
  previewReady.value = false
  alt.value = ''
  message.value = ''
  if (file) {
    const supported = /\.(jpe?g|png|webp)$/i.test(file.name) || ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
    if (!supported || file.size > 12 * 1024 * 1024 || !file.size) {
      message.value = !supported
        ? 'This photo format is not supported. For HEIC photos, export or share a JPEG copy, then choose it here.'
        : 'Choose a nonempty photo up to 12 MB. Export a smaller JPEG copy if needed.'
      if (picker.value) picker.value.value = ''
      return
    }
    selectedFile.value = file
    preview.value = URL.createObjectURL(file)
  }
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

async function save(action, success, homepagePhoto = null) {
  if (busy.value) return
  busy.value = true
  message.value = 'Saving…'
  try {
    const result = await action()
    deleting.value = null
    if (homepagePhoto !== null) {
      message.value = success
      try {
        await router.push({ path: '/', hash: '#success-stories', query: {
          successStory: result.id, successPhoto: String(homepagePhoto),
        } })
      } catch {
        message.value = 'Saved successfully. Open the homepage to see your changes.'
      }
      return
    }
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

const canPublish = computed(() => selectedFile.value
  ? previewReady.value
  : !!changed.value && replacing.value === null)

function publish() {
  if (!canPublish.value) return
  if (!selectedFile.value) {
    return save(() => dashboardApi.editStory(id.value, {
      title: title.value, description: description.value, revision: story.value.revision,
    }), 'Story changes published.', 0)
  }
  const body = new FormData()
  body.set('photo', selectedFile.value)
  body.set('alt', alt.value)
  body.set('title', title.value)
  body.set('description', description.value)
  if (story.value) body.set('revision', story.value.revision)
  if (story.value && (replacing.value !== null || !photos.value.length)) {
    return save(() => dashboardApi.replaceStoryPhoto(id.value, replacing.value ?? 0, body),
      photos.value.length ? 'Story and replacement photo published.' : 'Story back on the homepage.', replacing.value ?? 0)
  }
  if (id.value) body.set('id', id.value)
  return save(() => dashboardApi.addStoryPhoto(body), 'Photo published.', photos.value.length)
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
      <label>Add to Success Story
        <select :disabled="changed || picking" :value="id" @change="selectStory($event.target.value)">
          <option value="">Create a new story</option>
          <option v-for="(item, index) in stories" :key="item.id" :value="item.id">{{ item.title || 'Untitled story ' + (index + 1) }}{{ item.photo ? '' : ' (hidden)' }}</option>
        </select>
      </label>
      <form @submit.prevent="publish()">
        <label>Title (optional)<input v-model="title" maxlength="120"></label>
        <label>Story (optional)<textarea v-model="description" maxlength="1000" rows="3"></textarea></label>
        <template v-if="story">
          <button v-if="changed && !picking" type="button" class="btn-outline" @click="selectStory(id)">Discard changes</button>
          <p v-if="!photos.length">This story is hidden. Add a photo to publish it again.</p>
          <div class="gallery">
            <div v-for="(photo, index) in photos" :key="photo.photo" class="photo">
              <img :src="photo.photo" :alt="photo.alt" loading="lazy">
              <strong>{{ index ? 'Photo ' + (index + 1) : 'Cover photo' }}</strong>
              <div class="actions">
                <button class="btn-outline" type="button" :disabled="picking" :aria-label="'Replace photo ' + (index + 1)" @click="replace(index)">Replace</button>
                <button class="btn-danger" type="button" :disabled="changed || picking" :aria-label="'Delete photo ' + (index + 1)" @click="deleting = index">Delete</button>
              </div>
            </div>
          </div>
        </template>
        <fieldset>
          <strong>{{ replacing === null ? 'Add a photo' : 'Replace photo ' + (replacing + 1) }}</strong>
          <button v-if="picking" type="button" class="btn-outline" @click="replace(null)">
            {{ replacing === null ? 'Cancel upload' : 'Cancel replacement' }}
          </button>
          <label>JPEG, PNG or WebP up to 12 MB
            <input ref="picker" class="dashboard-file-input" type="file" accept="image/jpeg,image/png,image/webp" :required="!story || picking" @change="choose($event.target.files[0])">
          </label>
          <img v-if="preview" :key="preview" :src="preview" alt="Selected photo preview" @load="previewReady = true" @error="previewFailed($event.target.getAttribute('src'))">
          <p role="status">{{ uploadHint }}</p>
          <label>Describe the photo for screen readers (optional)<input v-model="alt" maxlength="300"></label>
          <button type="submit" class="btn-primary" :disabled="!canPublish">
            Save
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
