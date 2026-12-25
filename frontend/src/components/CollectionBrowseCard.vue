<template>
  <article class="browse-card">
    <component :is="canOpen ? RouterLink : 'div'" :to="canOpen ? collection.path : undefined" class="browse-card__link">
      <img
        class="browse-card__image"
        :class="{ 'browse-card__image--placeholder': !collection.cardImage || collection.cardImage.includes('/comingsoon/') }"
        :src="collection.cardImage || '/images/comingsoon/comingsoon015.webp'"
        :alt="collection.title"
        :loading="loading"
        :fetchpriority="priority"
        decoding="async"
      />
      <div class="browse-card__details">
        <h3>{{ collection.title }}</h3>
        <div v-if="labels.length" class="browse-card__contents">
          <p>{{ collection.children ? 'Collections' : 'Subcollections' }}</p>
          <ul>
            <li v-for="label in labels" :key="label">{{ label }}</li>
          </ul>
        </div>
        <p class="browse-card__count">{{ collection.count ? `${collection.count} ITEMS` : 'Coming Soon' }}</p>
      </div>
    </component>
  </article>
</template>

<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

const props = defineProps({
  collection: { type: Object, required: true },
  canOpen: { type: Boolean, default: true },
  loading: { type: String, default: 'lazy' },
  priority: { type: String, default: 'auto' },
})
const labels = computed(() => [...new Set(props.collection.children
  ? props.collection.children.map((child) => child.title)
  : props.collection.filters || [])].filter(Boolean))
</script>

<style scoped>
.browse-card { min-width: 0; overflow: hidden; border: 1px solid var(--border); border-radius: 12px; background: var(--white); box-shadow: var(--shadow-sm); }
.browse-card__link { display: flex; flex-direction: column; height: 100%; color: var(--ink); text-decoration: none; }
.browse-card__image { display: block; width: 100%; aspect-ratio: 1 / 1.18; object-fit: cover; object-position: center; }
.browse-card__image--placeholder { object-fit: contain; background: var(--white); }
.browse-card__details { display: flex; flex-direction: column; flex: 1; gap: 14px; padding: 18px; text-align: center; }
.browse-card__details h3 { margin: 0; color: var(--ink); font-size: 17pt; font-weight: 800; line-height: 1.2; text-transform: uppercase; overflow-wrap: anywhere; }
.browse-card__contents p { margin: 0 0 8px; color: var(--ink); font-size: 11pt; font-weight: 700; line-height: 1.4; }
.browse-card__contents ul { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 0; padding: 0; list-style: none; }
.browse-card__contents li { max-width: 100%; padding: 6px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--pale-blue-2); color: var(--ink); font-size: 12pt; font-weight: 700; line-height: 1.4; overflow-wrap: anywhere; }
.browse-card__count { margin: auto 0 0; color: var(--ink); font-size: 11pt; font-weight: 700; line-height: 1.4; }
.browse-card__link:is(a):hover h3 { color: var(--accent-2); }
.browse-card__link:focus-visible { outline: 3px solid var(--accent); outline-offset: -4px; }
@media (max-width: 580px) {
  .browse-card__details { padding: 14px 10px; }
  .browse-card__details h3 { font-size: 14pt; }
  .browse-card__contents li { padding: 5px 7px; font-size: 11pt; }
}
</style>
