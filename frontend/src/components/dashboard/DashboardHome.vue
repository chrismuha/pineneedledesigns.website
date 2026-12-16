<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { dashboardApi } from '../../api/dashboard.js'
import { listItemDrafts } from '../../utils/itemDrafts.js'
import DashboardStories from './DashboardStories.vue'
import DashboardConfirmDialog from './DashboardConfirmDialog.vue'
import { refreshDashboardApp, resetDashboardSession } from '../../api/csrf.js'
import { showDashboardToast } from '../../utils/dashboardToast.js'
import { getDashboardLoginResetEnabled } from '../../utils/dashboardTroubleshooting.js'
import { isInstalledPwa } from '../../utils/pwaDisplayMode.js'

const loading = ref(true)
const route = useRoute()
const installedApp = isInstalledPwa()
const error = ref('')
const draftCount = ref(0)
const pendingProductDelete = ref(null)
const productDeleteStep = ref(0)
const deletingProduct = ref(false)
const showSessionReset = ref(false)
const resettingSession = ref(false)
const showAppRefresh = ref(false)
const refreshingApp = ref(false)
const loginResetEnabled = ref(false)
const stats = ref({
  productCount: 0,
  collectionCount: 0,
  openOrderCount: 0,
  closedOrderCount: 0,
  recentProducts: [],
  recentOrders: [],
})

const formatMoney = (value) => `$${Number(value || 0).toFixed(2)}`
const hasStyleSpecificPrice = (product) => product.blingPrice != null || product.noBlingPrice != null

const orderLabel = (order) => (order.orderNumber ? `#${order.orderNumber}` : 'Order')
const recentItemsSection = ref(null)
const bookingCalendars = reactive({
  fitting: 'https://calendar.app.google/NU1nzMP69Vjz7JU4A',
  brides: 'https://calendar.app.google/EU8HAuemRhmr4zBY6',
})
const bookingAmounts = reactive({
  fitting: '$10.00',
  brides: '$25.00',
})
const bookingTitles = reactive({
  fitting: 'First Fitting Deposit',
  brides: 'Bridal Appointment Deposit',
})
const bookingDetails = computed(() => {
  if (route.query.notice !== 'booking') return null
  const service = String(route.query.service || '')
  if (!bookingTitles[service]) return null
  return {
    title: bookingTitles[service],
    amount: bookingAmounts[service],
    calendarUrl: bookingCalendars[service],
    payment: String(route.query.payment || ''),
  }
})

const loadBookingConfig = async () => {
  try {
    const response = await fetch('/api/booking-deposit/config', { credentials: 'include' })
    const config = await response.json().catch(() => ({}))
    if (config?.services?.fitting) {
      bookingCalendars.fitting = config.services.fitting.calendarUrl || bookingCalendars.fitting
      bookingAmounts.fitting = `$${config.services.fitting.amount}`
      bookingTitles.fitting = config.services.fitting.title || bookingTitles.fitting
    }
    if (config?.services?.brides) {
      bookingCalendars.brides = config.services.brides.calendarUrl || bookingCalendars.brides
      bookingAmounts.brides = `$${config.services.brides.amount}`
      bookingTitles.brides = config.services.brides.title || bookingTitles.brides
    }
  } catch {}
}

const scrollToRecentItems = () => {
  recentItemsSection.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const requestProductDeletion = (product) => {
  pendingProductDelete.value = product
  productDeleteStep.value = 1
}

const cancelProductDeletion = () => {
  pendingProductDelete.value = null
  productDeleteStep.value = 0
}

const confirmProductDeletion = async () => {
  if (productDeleteStep.value === 1) {
    productDeleteStep.value = 2
    return
  }
  const product = pendingProductDelete.value
  if (!product?._id) return
  deletingProduct.value = true
  error.value = ''
  try {
    await dashboardApi.deleteProduct(product._id)
    stats.value.recentProducts = stats.value.recentProducts.filter((item) => item._id !== product._id)
    stats.value.productCount = Math.max(0, Number(stats.value.productCount || 0) - 1)
    cancelProductDeletion()
  } catch (err) {
    error.value = err.message
  } finally {
    deletingProduct.value = false
  }
}

const loadStats = async () => {
  loading.value = true
  error.value = ''

  try {
    const [nextStats, drafts] = await Promise.all([dashboardApi.getStats(), listItemDrafts()])
    stats.value = nextStats
    draftCount.value = drafts.length
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

const formatDate = (value) => {
  if (!value) return ''
  return new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

const resetSession = async () => {
  resettingSession.value = true
  error.value = ''
  try {
    await resetDashboardSession()
    window.location.assign('/cdn-cgi/access/logout')
  } catch (err) {
    showDashboardToast(err.message, { title: 'Session reset failed' })
    resettingSession.value = false
    showSessionReset.value = false
  }
}

const refreshApp = async () => {
  refreshingApp.value = true
  error.value = ''
  try {
    await refreshDashboardApp()
    window.location.reload()
  } catch (err) {
    showDashboardToast(err.message, { title: 'Refresh failed' })
    refreshingApp.value = false
    showAppRefresh.value = false
  }
}

onMounted(() => {
  loginResetEnabled.value = getDashboardLoginResetEnabled()
  loadStats()
  loadBookingConfig()
})
</script>

<template>
  <div class="dashboard-home dashboard-page">
    <div class="page-header">
      <h1>Dashboard</h1>
      <div class="header-actions">
        <RouterLink class="new-item-btn btn-primary" to="/dashboard/create">Add New Item</RouterLink>
        <RouterLink class="new-item-btn btn-primary" to="/dashboard/items">Edit Items</RouterLink>
        <a
          class="website-btn btn-outline"
          href="/?view=website"
          :target="installedApp ? undefined : '_blank'"
          :rel="installedApp ? undefined : 'noopener noreferrer'"
        >
          Go to Website <i class="bi bi-box-arrow-up-right" aria-hidden="true"></i>
        </a>
        <button type="button" class="session-reset-btn btn-outline" title="Clear cached app files and refresh" @click="showAppRefresh = true">
          <i class="bi bi-arrow-clockwise" aria-hidden="true"></i> Fix &amp; Refresh
        </button>
        <button v-if="loginResetEnabled" type="button" class="session-reset-btn btn-outline" title="Reset login and sign out" @click="showSessionReset = true">
          <i class="bi bi-box-arrow-right" aria-hidden="true"></i> Reset Login
        </button>
      </div>
    </div>

    <section v-if="bookingDetails" class="notification-detail notification-detail--booking">
      <div class="notification-detail__icon" aria-hidden="true"><i class="bi bi-calendar2-check"></i></div>
      <div>
        <span class="notification-detail__eyebrow">Paid booking notification</span>
        <h2>{{ bookingDetails.title }}</h2>
        <p>Deposit received: <strong>{{ bookingDetails.amount }}</strong></p>
        <p v-if="bookingDetails.payment" class="notification-detail__reference">Payment reference: {{ bookingDetails.payment }}</p>
      </div>
      <a class="btn-primary" :href="bookingDetails.calendarUrl" target="_blank" rel="noopener noreferrer">Open Booking Calendar</a>
    </section>

    <p v-if="loading" class="status-text">Loading dashboard...</p>
    <section v-else class="stats-grid">
      <RouterLink to="/dashboard/items" class="stat-card stat-card-link">
        <h2>{{ stats.productCount }}</h2>
        <p>Total Items</p>
      </RouterLink>

      <RouterLink :to="{ path: '/dashboard/items', query: { manage: 'collections' } }" class="stat-card stat-card-link">
        <h2>{{ stats.collectionCount }}</h2>
        <p>Collections</p>
      </RouterLink>

      <RouterLink to="/dashboard/drafts" class="stat-card stat-card-link">
        <h2>{{ draftCount }}</h2>
        <p>Drafts</p>
      </RouterLink>

      <RouterLink :to="{ path: '/dashboard/orders', query: { status: 'open' } }" class="stat-card stat-card-link">
        <h2>{{ stats.openOrderCount }}</h2>
        <p>Open Orders</p>
      </RouterLink>

      <RouterLink :to="{ path: '/dashboard/orders', query: { status: 'closed' } }" class="stat-card stat-card-link">
        <h2>{{ stats.closedOrderCount }}</h2>
        <p>Closed Orders</p>
      </RouterLink>
    </section>

    <DashboardStories class="recent-section" />
    <section v-if="!loading" class="recent-section">
      <div class="section-header">
        <h2 class="section-title">
          <RouterLink class="section-title-action" to="/dashboard/orders">Recent Orders</RouterLink>
        </h2>
        <RouterLink class="btn-primary" to="/dashboard/orders">View all orders</RouterLink>
      </div>

      <RouterLink v-if="!stats.recentOrders?.length" class="recent-empty-link" to="/dashboard/orders">
        <p class="status-text">No orders yet. Completed checkout orders will appear here.</p>
      </RouterLink>

      <div v-else class="recent-list">
        <RouterLink v-for="order in stats.recentOrders" :key="order._id" class="recent-card recent-card-link" to="/dashboard/orders">
          <div>
            <h3>{{ orderLabel(order) }}</h3>
            <p>{{ order.customer?.email || 'No email' }}</p>
            <p class="recent-date">
              {{ formatMoney(order.summary?.finalTotal) }} ·
              {{ order.status === 'open' ? 'Open' : 'Closed' }} ·
              {{ formatDate(order.createdAt) }}
            </p>
          </div>
        </RouterLink>
      </div>
    </section>

    <section v-if="!loading" ref="recentItemsSection" class="recent-section">
      <div class="section-header">
        <h2 class="section-title">
          <button type="button" class="section-title-action" @click="scrollToRecentItems">Recent Items</button>
        </h2>
        <RouterLink class="btn-primary" to="/dashboard/items">View all items</RouterLink>
      </div>

      <RouterLink v-if="!stats.recentProducts.length" class="recent-empty-link" to="/dashboard/items">
        <p class="status-text">No items yet. Create your first product to get started.</p>
      </RouterLink>

      <div v-else class="recent-list">
        <div v-for="product in stats.recentProducts" :key="product._id" class="recent-card recent-item-card">
          <RouterLink class="recent-item-link" :to="{ path: '/dashboard/items', query: { item: product._id } }">
            <img
              v-if="product.photos?.[0]"
              :src="product.photos[0]"
              :alt="product.name"
              class="recent-photo"
            >
            <div>
              <h3>{{ product.name }}</h3>
              <p v-if="!hasStyleSpecificPrice(product)">${{ Number(product.price).toFixed(2) }}</p>
              <p v-if="product.blingPrice != null">With Bling: {{ formatMoney(product.blingPrice) }}</p>
              <p v-if="product.noBlingPrice != null">Without Bling: {{ formatMoney(product.noBlingPrice) }}</p>
              <p class="recent-date">{{ formatDate(product.createdAt) }}</p>
            </div>
          </RouterLink>
          <button type="button" class="recent-delete-button" :aria-label="`Delete ${product.name}`" @click="requestProductDeletion(product)">
            <i class="bi bi-trash" aria-hidden="true"></i>
          </button>
        </div>
      </div>
    </section>

    <DashboardConfirmDialog
      :open="showAppRefresh"
      title="Fix and refresh the dashboard?"
      message="This clears Pine Needle Designs app caches, unregisters the Pine Needle service worker, and reloads the latest app. It does not clear login cookies, reset your security session, sign you out of Cloudflare Access, or affect saved drafts and preferences."
      confirm-label="Fix & Refresh"
      cancel-label="Cancel"
      :busy="refreshingApp"
      @confirm="refreshApp"
      @cancel="showAppRefresh = false"
    />

    <DashboardConfirmDialog
      :open="showSessionReset"
      title="Reset login and sign out?"
      message="This clears Pine Needle Designs cookies and app caches, resets the dashboard security session, and signs out of Cloudflare Access. A one-time PIN or another sign-in may be required. Use this only for login problems."
      confirm-label="Reset Login & Sign Out"
      cancel-label="Cancel"
      :busy="resettingSession"
      @confirm="resetSession"
      @cancel="showSessionReset = false"
    />

    <DashboardConfirmDialog
      :open="Boolean(pendingProductDelete)"
      :step-label="`Confirmation ${productDeleteStep} of 2`"
      :title="productDeleteStep === 1 ? `Delete ${pendingProductDelete?.name || 'item'}?` : 'Permanently delete this item?'"
      :message="productDeleteStep === 1 ? 'The item will be removed from the store.' : 'This action cannot be undone.'"
      :confirm-label="productDeleteStep === 1 ? 'Continue' : 'Delete Item'"
      :cancel-label="productDeleteStep === 1 ? 'Keep Item' : 'Go Back'"
      :busy="deletingProduct"
      @confirm="confirmProductDeletion"
      @cancel="productDeleteStep === 1 ? cancelProductDeletion() : productDeleteStep = 1"
    />
  </div>
</template>

<style src="../../styles/dashboard.css"></style>

<style scoped>
.section-header {
  display: flex;
  flex-direction: column;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 16px;
}

.section-header .btn-primary {
  white-space: nowrap;
}

.website-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  text-decoration: none;
}

.session-reset-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
}

.notification-detail { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 16px; margin-bottom: 24px; padding: 20px; border: 1px solid var(--dashboard-home-notification-detail-border); border-radius: 14px; background: var(--dashboard-home-notification-detail-surface); }
.notification-detail__icon { display: grid; width: 48px; height: 48px; place-items: center; border-radius: 50%; background: var(--dashboard-home-notification-detail-icon-surface); color: var(--dashboard-primary-action-color); font-size: 15.6pt; }
.notification-detail__eyebrow { color: var(--dashboard-home-notification-detail-eyebrow-text); font-size: 8.88pt; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
.notification-detail h2 { margin: 3px 0 5px; color: var(--dashboard-home-notification-detail-h2-text); font-size: 14.4pt; }
.notification-detail p { margin: 0; color: var(--dashboard-home-notification-detail-p-text); }
.notification-detail__reference { margin-top: 4px !important; font-size: 9.36pt; overflow-wrap: anywhere; }
.notification-detail .btn-primary { text-align: center; text-decoration: none; }

.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
}

.stat-card-link {
  text-decoration: none;
  color: inherit;
  transition: border-color 0.15s ease;
}

.stat-card-link:hover {
  border-color: var(--dashboard-primary-action-color);
}

.stat-card,
.recent-section {
  background: var(--dashboard-home-card-surface);
  border: 1px solid var(--dashboard-home-recent-section-border);
  border-radius: 14px;
  padding: 24px;
}

@media (max-width: 700px) {
  .notification-detail { grid-template-columns: auto minmax(0, 1fr); }
  .notification-detail .btn-primary { grid-column: 1 / -1; min-height: 46px; align-content: center; }
}

.stat-card h2 {
  margin: 0 0 8px;
  color: var(--dashboard-home-stat-card-h2-text);
  font-size: 24pt;
}

.stat-card p,
.recent-date,
.status-text {
  color: var(--dashboard-home-status-text-text);
}

.recent-section {
  margin-top: 24px;
}

.section-title {
  margin: 0;
  font-size: 18pt;
  white-space: nowrap;
}

.section-title-action {
  appearance: none;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  text-decoration: none;
  white-space: nowrap;
}

.section-title-action:hover,
.section-title-action:active,
.section-title-action:visited {
  color: inherit;
}

.section-title-action:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 4px;
  border-radius: 2px;
}

.recent-empty-link {
  display: flex;
  align-items: center;
  min-height: 58px;
  margin-top: 16px;
  padding: 12px;
  border: 1px solid var(--dashboard-home-recent-empty-link-border);
  border-radius: 10px;
  color: inherit;
  text-decoration: none;
  transition: border-color .15s ease, background .15s ease;
}

.recent-empty-link:hover,
.recent-empty-link:focus-visible {
  border-color: var(--dashboard-primary-action-color);
  background: var(--dashboard-home-recent-empty-link-surface);
}

.recent-empty-link .status-text {
  margin: 0;
}

.recent-list {
  display: grid;
  gap: 12px;
  margin-top: 16px;
}

.recent-card {
  display: flex;
  gap: 16px;
  align-items: center;
  padding: 12px;
  border: 1px solid var(--dashboard-home-recent-card-border);
  border-radius: 10px;
}
.recent-card-link { color: inherit; text-decoration: none; }
.recent-card-link:hover { border-color: var(--dashboard-primary-action-color); }
.recent-item-card { justify-content: space-between; }
.recent-item-link { display: flex; min-width: 0; flex: 1; align-items: center; gap: 16px; color: inherit; text-decoration: none; }
.recent-delete-button { display: grid; width: 44px; height: 44px; flex: 0 0 44px; place-items: center; border: 1px solid var(--dashboard-destructive-action-color); border-radius: 10px; background: var(--dashboard-destructive-action-soft-surface); color: var(--dashboard-destructive-action-color); font-size: 14.4pt; cursor: pointer; }
.recent-delete-button:focus-visible { outline: 3px solid var(--dashboard-destructive-action-color); outline-offset: 2px; }

.recent-photo {
  width: 72px;
  height: 72px;
  object-fit: cover;
  border-radius: 8px;
}

.recent-card h3 {
  margin: 0 0 4px;
}

@media (max-width: 1100px) {
  .stats-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 520px) {
  .stats-grid {
    grid-template-columns: 1fr;
  }
}
</style>
