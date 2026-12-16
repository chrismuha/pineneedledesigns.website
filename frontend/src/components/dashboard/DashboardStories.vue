<script setup>
import { onUnmounted, ref } from 'vue'
import { catalogApi } from '../../api/catalog.js'
import { dashboardApi } from '../../api/dashboard.js'

const stories = ref([])
const id = ref('')
const busy = ref(false)
const message = ref('')
const preview = ref('')
const picker = ref(null)
const alt = ref('')

function choose(file) {
  URL.revokeObjectURL(preview.value)
  preview.value = file ? URL.createObjectURL(file) : ''
  alt.value = ''
  message.value = ''
}
onUnmounted(() => URL.revokeObjectURL(preview.value))

async function load() {
  try {
    stories.value = await catalogApi.getSuccessStories()
  } catch {
    message.value = 'Could not load stories. Close and reopen this section to retry.'
  }
}

async function publish(event) {
  const body = new FormData(event.target)
  busy.value = true
  message.value = 'Publishing photo…'
  try {
    const result = await dashboardApi.addStoryPhoto(body)
    if (!id.value) stories.value.unshift({ id: result.id, title: body.get('title') })
    id.value = result.id
    picker.value.value = ''
    choose(null)
    message.value = 'Photo published. Choose another to add it to this story.'
  } catch (error) {
    message.value = error.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <details @toggle="$event.target.open && load()">
    <summary><i class="bi bi-images"></i> Success Stories • Add photos</summary>
    <form @submit.prevent="publish">
      <fieldset :disabled="busy">
        <label>Homepage story
          <select v-model="id" name="id">
            <option value="">Create a new story</option>
            <option v-for="story in stories" :key="story.id" :value="story.id">{{ story.title }}</option>
          </select>
        </label>
        <template v-if="!id">
          <label>Title<input name="title" required maxlength="120"></label>
          <label>Story<textarea name="description" required maxlength="1000" rows="3"></textarea></label>
        </template>
        <label>Photo (JPEG, PNG or WebP up to 12 MB)
          <input ref="picker" class="dashboard-file-input" type="file" name="photo" accept="image/jpeg,image/png,image/webp" required @change="choose($event.target.files[0])">
        </label>
        <img v-if="preview" :src="preview" alt="Selected photo preview">
        <label>Describe the photo for screen readers<input v-model="alt" name="alt" required maxlength="300"></label>
        <button class="btn-primary" :disabled="!preview || !alt.trim()">Publish photo to homepage</button>
      </fieldset>
      <p role="status">{{ message }}</p>
    </form>
  </details>
</template>

<style scoped>
summary { cursor: pointer; font-size: 14pt; font-weight: 600; }
fieldset, label { display: grid; gap: 8pt; min-width: 0; }
fieldset { border: none; padding: 12pt 0 0; gap: 14pt; max-width: 420pt; }
input, textarea, select { min-width: 0; padding: 8pt; font-size: 12pt; border-radius: 6pt; }
img { max-height: 180pt; max-width: 100%; border-radius: 8pt; }
</style>
