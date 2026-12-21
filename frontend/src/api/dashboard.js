import { showDashboardToast } from '../utils/dashboardToast.js';
import { clearCsrfToken, getCsrfToken } from './csrf.js';

const jsonHeaders = {
  'Content-Type': 'application/json',
};

const statusMessages = {
  400: 'The submitted information is invalid. Check the form and try again.',
  401: 'Your session has expired. Sign in again and retry the request.',
  403: 'The request was blocked because your session is no longer valid. Refresh the page and try again.',
  404: 'The requested item could not be found. It may have been removed.',
  408: 'The request timed out. Check your connection and try again.',
  409: 'The request conflicts with a recent change. Refresh the page and try again.',
  413: 'The selected files are too large to upload in one request. Try fewer or smaller files.',
  422: 'Some submitted information could not be processed. Review the form and try again.',
  429: 'Too many requests were sent. Wait a moment and try again.',
  500: 'The server encountered an error while completing the request. Please try again.',
  502: 'The server is temporarily unavailable. Please try again shortly.',
  503: 'The service is temporarily unavailable. Please try again shortly.',
  504: 'The server took too long to respond. Please try again.',
};

const request = async (url, options = {}, successMessage = '') => {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  let response;
  try {
    response = await fetch(url, {
      credentials: 'include',
      ...options,
      headers: isFormData
        ? { ...options.headers }
        : {
          ...jsonHeaders,
          ...options.headers,
        },
    });
  } catch (cause) {
    const message = typeof navigator !== 'undefined' && !navigator.onLine
      ? 'The request failed because this device is offline. Reconnect and try again.'
      : 'The request could not reach the server. Check your connection and try again.';
    const error = new Error(message, { cause });
    error.status = 0;
    showDashboardToast(message, { title: 'Request failed' });
    throw error;
  }

  const responseType = response.headers.get('content-type') || '';
  const data = responseType.includes('application/json')
    ? await response.json().catch(() => ({}))
    : {};

  if (!response.ok) {
    const fallbackMessage = statusMessages[response.status]
      || 'An unknown error occurred. Please try again.';
    const error = new Error(data.error || data.message || fallbackMessage);
    error.status = response.status;
    showDashboardToast(error.message, { title: 'Request failed' });
    throw error;
  }

  if (successMessage) {
    showDashboardToast(successMessage, { type: 'success', title: 'Success' });
  }

  return data;
};

const uploadRequest = async (url, method, formData, onProgress, successMessage, retryingExpiredToken = false) => {
  let token;
  try {
    token = await getCsrfToken();
  } catch (error) {
    showDashboardToast('The upload could not start. Refresh the page and try again.', { title: 'Upload failed' });
    throw error;
  }
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.withCredentials = true;
    xhr.setRequestHeader('x-csrf-token', token);
    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    });
    xhr.addEventListener('load', () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText || '{}'); } catch {}
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        if (successMessage) showDashboardToast(successMessage, { type: 'success', title: 'Success' });
        resolve(data);
        return;
      }
      const message = data.error || data.message || statusMessages[xhr.status]
        || 'An unknown error occurred while uploading the media. Your local draft is still available; please try again.';
      if (xhr.status === 403 && !retryingExpiredToken && /token expired|csrf/i.test(String(message))) {
        clearCsrfToken();
        uploadRequest(url, method, formData, onProgress, successMessage, true).then(resolve, reject);
        return;
      }
      const error = new Error(message);
      error.status = xhr.status;
      showDashboardToast(error.message, { title: 'Upload failed' });
      reject(error);
    });
    const interrupted = (message) => {
      showDashboardToast(message, { title: 'Upload failed' });
      reject(new Error(message));
    };
    xhr.addEventListener('error', () => interrupted('The upload was interrupted. Your changes are still in the editor; check the connection and retry.'));
    xhr.addEventListener('abort', () => interrupted('The upload was canceled. Your changes are still in the editor; please try again.'));
    xhr.send(formData);
  });
};

export const dashboardApi = {
  getStories: () => request('/api/dashboard/success-stories', { cache: 'no-store' }),
  editStory: (id, details) => request(`/api/dashboard/success-stories/${id}`, {
    method: 'PATCH', body: JSON.stringify(details),
  }, 'Success Story saved successfully.'),
  replaceStoryPhoto: (id, index, body) => uploadRequest(`/api/dashboard/success-stories/${id}/photos/${index}`, 'PUT', body, undefined, 'Photo and Success Story saved successfully.'),
  deleteStoryPhoto: (id, index, revision) => request(`/api/dashboard/success-stories/${id}/photos/${index}`, {
    method: 'DELETE', body: JSON.stringify({ revision }),
  }),
  addStoryPhoto: (body) => uploadRequest('/api/dashboard/success-stories', 'POST', body, undefined, 'Photo uploaded successfully.'),
  getStats: () => request('/api/dashboard/stats'),
  updateNewArrivals: (settings) => request('/api/settings/new-arrivals', {
    method: 'PUT',
    body: JSON.stringify(settings),
  }, 'New Arrivals settings saved successfully.'),
  getSettings: () => request('/api/settings'),
  updateSettings: (settings) => request('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  }, 'Store settings saved successfully.'),
  getOrders: (status = 'all') => request(`/api/orders${status && status !== 'all' ? `?status=${status}` : ''}`),
  getOrderItemOptions: () => request('/api/orders/item-options'),
  getOrder: (id) => request(`/api/orders/${id}`),
  deleteOrder: (id) => request(`/api/orders/${id}`, {
    method: 'DELETE',
  }),
  permanentlyDeleteOrder: (id) => request(`/api/orders/${id}/permanent`, {
    method: 'DELETE',
  }, 'Order permanently deleted.'),
  refundOrderInCloverOnly: (id) => request(`/api/orders/${id}/refund-clover-only`, {
    method: 'POST',
  }),
  changeOrder: (id, items) => request(`/api/orders/${id}/change`, {
    method: 'POST',
    body: JSON.stringify({ items }),
  }, 'Order change processed successfully.'),
  updateOrderStatus: (id, status) => request(`/api/orders/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  }, 'Order status updated successfully.'),
  verifyOrderPayment: (id, status) => request(`/api/orders/${id}/payment-verification`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  }, `Payment marked ${status === 'paid' ? 'Paid' : 'Not Paid'}.`),
  updateOrderNumber: (id, orderNumber) => request(`/api/orders/${id}/order-number`, {
    method: 'PATCH',
    body: JSON.stringify({ orderNumber }),
  }),
  resolveOrder: (id, resolution) => request(`/api/orders/${id}/resolve`, {
    method: 'POST',
    body: JSON.stringify({ resolution }),
  }, 'Order resolved successfully.'),
  getGroupedProducts: () => request('/api/products/grouped'),
  getProducts: (params = {}) => {
    const search = new URLSearchParams()
    if (params.collectionId) search.set('collectionId', params.collectionId)
    if (params.subCollectionId) search.set('subCollectionId', params.subCollectionId)
    const query = search.toString()
    return request(`/api/products${query ? `?${query}` : ''}`)
  },
  getProduct: (id) => request(`/api/products/${id}`),
  getCollections: () => request('/api/collections'),
  createCollection: (name) => request('/api/collections', {
    method: 'POST',
    body: JSON.stringify({ name }),
  }, 'Collection created successfully.'),
  updateCollection: (id, name) => request(`/api/collections/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ name }),
  }, 'Collection renamed successfully.'),
  setCollectionVisibility: (id, shown) => request(`/api/collections/${id}`, {
    method: 'PUT', body: JSON.stringify({ hidden: !shown }),
  }, 'Collection visibility saved.'),
  deleteCollection: (id, confirmName) => request(`/api/collections/${id}`, {
    method: 'DELETE',
    body: JSON.stringify({ confirmDelete: true, confirmName }),
  }, 'Collection deleted successfully.'),
  createProduct: (formData, options = {}) => uploadRequest('/api/products', 'POST', formData, options.onProgress, 'Item and media uploaded successfully.'),
  updateProduct: (id, payload, options = {}) => payload instanceof FormData
    ? uploadRequest(`/api/products/${id}`, 'PUT', payload, options.onProgress, 'Item changes and media saved successfully.')
    : request(`/api/products/${id}`, { method: 'PUT', body: JSON.stringify(payload) }, 'Item changes and media saved successfully.'),
  deleteProduct: (id) => request(`/api/products/${id}`, {
    method: 'DELETE',
  }, 'Item removed successfully.'),
  setSubcollectionVisibility: (collectionId, subcollectionId, shown) => request(`/api/collections/${collectionId}/subcollections/${subcollectionId}`, {
    method: 'PUT', body: JSON.stringify({ hidden: !shown }),
  }, 'Sub-collection visibility saved.'),
  getSubcollections: (collectionId) => request(`/api/collections/${collectionId}/subcollections`),
  createSubcollection: (collectionId, name) => request(`/api/collections/${collectionId}/subcollections`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  }, 'Filter/sub-collection created successfully.'),
  updateSubcollection: (collectionId, subcollectionId, name) => request(
    `/api/collections/${collectionId}/subcollections/${subcollectionId}`,
    {
      method: 'PUT',
      body: JSON.stringify({ name }),
    },
    'Filter/sub-collection renamed successfully.',
  ),
  deleteSubcollection: (collectionId, subcollectionId) => request(
    `/api/collections/${collectionId}/subcollections/${subcollectionId}`,
    {
      method: 'DELETE',
    },
    'Filter/sub-collection deleted successfully.',
  ),
};
