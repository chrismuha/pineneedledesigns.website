<template>
  <section
    id="success-stories"
    :class="{ 'success-stories': currentStory }"
    :aria-labelledby="currentStory ? 'success-stories-heading' : undefined"
  >
    <div v-if="currentStory" class="container">
      <div class="success-stories__heading">
        <h2 id="success-stories-heading">Success Stories</h2>
        <button
          v-if="hasMultipleStories && !reducedMotion"
          class="btn success-stories__toggle"
          type="button"
          @click="paused = !paused"
        >
          {{ paused ? 'Play slideshow' : 'Pause slideshow' }}
        </button>
      </div>

      <article
        class="success-story"
        role="group"
        aria-roledescription="carousel"
        aria-label="Success stories"
        @pointerenter="hovered = true"
        @pointerleave="hovered = false"
        @focusin="paused = true"
        @keydown.left.prevent="selectStory(-1)"
        @keydown.right.prevent="selectStory(1)"
      >
        <div class="success-story__photo">
          <Transition :name="direction" mode="out-in">
            <img
              :key="currentStory.id"
              :src="currentStory.photo"
              :alt="currentStory.alt || ''"
              :width="currentStory.width"
              :height="currentStory.height"
              decoding="async"
            />
          </Transition>
          <button
            type="button"
            class="success-story__arrow success-story__arrow--previous"
            aria-label="Previous success story"
            :disabled="!hasMultipleStories"
            @click="selectStory(-1)"
          >
            <i class="bi bi-chevron-left" aria-hidden="true"></i>
          </button>
          <button
            type="button"
            class="success-story__arrow success-story__arrow--next"
            aria-label="Next success story"
            :disabled="!hasMultipleStories"
            @click="selectStory(1)"
          >
            <i class="bi bi-chevron-right" aria-hidden="true"></i>
          </button>
        </div>

        <div class="success-story__caption" :aria-live="playing ? 'off' : 'polite'">
          <h3 v-if="currentStory.title">{{ currentStory.title }}</h3>
          <p v-if="currentStory.description">{{ currentStory.description }}</p>
          <p v-if="hasMultipleStories" class="success-story__position">
            Photo {{ currentIndex + 1 }} of {{ successStories.length }}
          </p>
        </div>
      </article>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { catalogApi } from '../api/catalog.js'

const route = useRoute()
const successStories = ref([])
const hasMultipleStories = computed(() => successStories.value.length > 1)
const currentIndex = ref(0)
const currentStory = computed(() => successStories.value[currentIndex.value])
const direction = ref('next')
const paused = ref(false)
const hovered = ref(false)
const reducedMotion = ref(false)
const playing = computed(() =>
  hasMultipleStories.value && !paused.value && !hovered.value && !reducedMotion.value
)

const storiesRequest = new AbortController()
let motionPreference

function moveStory(step) {
  direction.value = step > 0 ? 'next' : 'previous'
  const storyCount = successStories.value.length
  currentIndex.value = (currentIndex.value + step + storyCount) % storyCount
}

function selectStory(step) {
  if (!hasMultipleStories.value) return
  paused.value = true
  moveStory(step)
}

function updateMotionPreference(event) {
  reducedMotion.value = event.matches
}

watch(playing, (canPlay, _previous, onCleanup) => {
  if (!canPlay) return
  const timer = window.setInterval(() => moveStory(1), 6500)
  onCleanup(() => window.clearInterval(timer))
})

onMounted(async () => {
  motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
  updateMotionPreference(motionPreference)
  motionPreference.addEventListener('change', updateMotionPreference)
  try {
    const stories = await catalogApi.getSuccessStories(storiesRequest.signal)
    successStories.value = stories.flatMap(story => [
      { ...story, storyId: story.id }, ...(story.pictures || []).map(photo => ({ ...story, ...photo, storyId: story.id, id: photo.photo })),
    ])
    const savedIndex = successStories.value.findIndex(story => story.storyId === route.query.successStory)
    if (savedIndex >= 0) {
      const photoIndex = Number(route.query.successPhoto || 0)
      const requested = savedIndex + (Number.isSafeInteger(photoIndex) && photoIndex >= 0 ? photoIndex : 0)
      currentIndex.value = successStories.value[requested]?.storyId === route.query.successStory ? requested : savedIndex
      paused.value = true
    }
    if (route.hash === '#success-stories') {
      await nextTick()
      document.getElementById('success-stories')?.scrollIntoView({ block: 'start' })
    }
  } catch (error) {
    if (!storiesRequest.signal.aborted) console.error('Could not load success stories:', error)
  }
})

onBeforeUnmount(() => {
  storiesRequest.abort()
  motionPreference?.removeEventListener('change', updateMotionPreference)
})
</script>

<style scoped>
.success-stories {
  padding: clamp(24px, 4vw, 48px) 0;
  background: var(--pale-blue-2);
}

.success-stories__heading,
.success-story {
  max-width: 980px;
  margin-inline: auto;
}

.success-stories__heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}

.success-stories__heading h2 {
  margin: 0;
  font-size: 28pt;
}

.success-stories__toggle {
  min-height: 44px;
}

.success-story {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: center;
  gap: clamp(20px, 5vw, 56px);
  padding: clamp(12px, 3vw, 32px);
  border-radius: 16px;
  background: var(--white);
}

.success-story__photo {
  position: relative;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  place-items: center;
  overflow: hidden;
  aspect-ratio: 2 / 3;
  width: min(100%, 380px);
  justify-self: center;
  border-radius: 12px;
  background: var(--pale-blue);
}

.success-story__photo img {
  grid-area: 1 / 1;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.success-story__arrow {
  position: absolute;
  top: 50%;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 44px;
  height: 48px;
  padding: 0;
  border: 1px solid #ffffff80;
  border-radius: 10px;
  background: #174c36;
  color: var(--white);
  box-shadow: 0 2px 8px #00000026;
  font-size: 15pt;
  line-height: 1;
  cursor: pointer;
  appearance: none;
  transition: box-shadow 160ms ease;
  transform: translateY(-50%);
}

.success-story__arrow--previous { left: 8px; }
.success-story__arrow--next { right: 8px; }
.success-story__arrow i { pointer-events: none; }

.success-story__arrow:enabled:hover {
  box-shadow: 0 4px 12px #00000040;
}
.success-story__arrow:focus-visible {
  outline: 3px solid #174c36;
  outline-offset: 2px;
  box-shadow: 0 0 0 6px #fff;
}
.success-story__arrow:disabled { opacity: 0.5; cursor: default; }

.success-story__caption h3 {
  margin: 0 0 8px;
  font-size: 25pt;
}

.success-story__caption p {
  max-width: 42ch;
  margin: 0;
  font-size: 13pt;
  line-height: 1.55;
}

.success-story__caption .success-story__position {
  margin-top: 16px;
  font-size: 11pt;
}

@media (prefers-reduced-motion: no-preference) {
  .next-enter-active, .previous-enter-active,
  .next-leave-active, .previous-leave-active {
    transition: transform 220ms ease, opacity 220ms ease;
  }

  .next-enter-from, .previous-leave-to { transform: translateX(10%); opacity: 0; }
  .previous-enter-from, .next-leave-to { transform: translateX(-10%); opacity: 0; }
}

@media (max-width: 580px) {
  .success-story {
    grid-template-columns: 1fr;
  }

  .success-stories__heading h2 { font-size: 22pt; }
  .success-story__caption h3 { font-size: 18pt; }
}
</style>
