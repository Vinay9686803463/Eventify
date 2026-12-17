import axios from 'axios';

const baseURL =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://127.0.0.1:8000/api/v1';

const api = axios.create({
  baseURL,
  timeout: 15000,
  withCredentials: true,
});

// In-flight request dedup for idempotent GETs. Concurrent identical reads
// (StrictMode double-mount, several dashboard sections, repeated /auth/me)
// share one network call instead of firing one per caller.
const IN_FLIGHT = new Map();

const SAFE_METHODS = new Set(['get', 'head', 'options']);

function requestKey(config) {
  const method = (config.method || 'get').toLowerCase();
  const session = localStorage.getItem('token') || '';
  return `${session}|${method}|${config.url}|${JSON.stringify(config.params ?? {})}`;
}

function http(config) {
  const method = (config.method || 'get').toLowerCase();
  if (SAFE_METHODS.has(method)) {
    const key = requestKey(config);
    const inFlight = IN_FLIGHT.get(key);
    if (inFlight) return inFlight;
    const promise = api
      .request(config)
      .finally(() => {
        IN_FLIGHT.delete(key);
      });
    IN_FLIGHT.set(key, promise);
    return promise;
  }
  return api.request(config);
}

// Capture the current session synchronously. Logout clears local storage
// immediately after dispatch, before an async interceptor would run.
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => { throw error; },
  { synchronous: true }
);

let refreshPromise = null;

async function refreshAccessToken() {
  const refreshToken = localStorage.getItem('refresh_token');
  if (!refreshToken) return null;
  if (!refreshPromise) {
    refreshPromise = axios
      .post(`${baseURL}/auth/refresh`, { refresh_token: refreshToken }, { timeout: 15000 })
      .then((res) => {
        const data = res?.data || {};
        if (data.access_token && localStorage.getItem('refresh_token') === refreshToken) {
          localStorage.setItem('token', data.access_token);
          if (data.refresh_token) localStorage.setItem('refresh_token', data.refresh_token);
          return data.access_token;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

// Response interceptor: on 401, try one silent refresh + retry for safe
// read-only requests only. Mutations are never replayed automatically.
// Non-refreshable 401s clear the session and surface the error.
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error?.config;
    const url = config?.url || '';
    const isAuthEndpoint = ['/auth/login', '/auth/refresh', '/auth/register', '/auth/change-password', '/auth/forgot-password', '/auth/reset-password'].some((p) => url.includes(p));
    const isSafe = config && SAFE_METHODS.has(String(config.method || 'get').toLowerCase());

    if (
      error?.response?.status === 401 &&
      config &&
      !config._retried &&
      !isAuthEndpoint &&
      isSafe
    ) {
      const newToken = await refreshAccessToken();
      if (newToken) {
        config._retried = true;
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${newToken}`;
        // Calling http() here would return the very request waiting for us.
        return api.request(config);
      }
    }
    // One bounded retry for safe read-only GETs on transient network/timeout
    // failures (e.g. Neon cold-start waking during the first attempt).
    // Mutations (booking/payment/cancel/check-in/password) are never retried.
    const isTransient =
      !error?.response &&
      (error?.code === 'ECONNABORTED' || error?.code === 'ERR_NETWORK' || error?.message === 'Network Error');
    if (isTransient && isSafe && config && !config._netRetried) {
      config._netRetried = true;
      await new Promise((resolve) => setTimeout(resolve, 500));
      return api.request(config);
    }
    if (error?.response?.status === 401 && url !== '/auth/logout') {
      const hadToken = (() => {
        try {
          return !!localStorage.getItem('token');
        } catch {
          return false;
        }
      })();
      try {
        localStorage.removeItem('token');
        localStorage.removeItem('refresh_token');
      } catch {
        // ignore storage errors
      }
      if (hadToken && typeof window !== 'undefined') {
        window.dispatchEvent(new Event('eventify:session-expired'));
      }
    }
    return Promise.reject(error);
  }
);

export const authApi = {
  register: (data) => http({ method: 'post', url: '/auth/register', data }),
  login: (data) => http({ method: 'post', url: '/auth/login', data }),
  refresh: (data) => http({ method: 'post', url: '/auth/refresh', data }),
  logout: () => http({ method: 'post', url: '/auth/logout' }),
  me: () => http({ method: 'get', url: '/auth/me' }),
  updateMe: (data) => http({ method: 'patch', url: '/auth/me', data }),
  changePassword: (data) => http({ method: 'post', url: '/auth/change-password', data }),
  forgotPassword: (email) => http({ method: 'post', url: '/auth/forgot-password', data: { email } }),
  resetPassword: (token, newPassword) =>
    http({ method: 'post', url: '/auth/reset-password', data: { token, new_password: newPassword } }),
  sendVerificationEmail: () => http({ method: 'post', url: '/auth/verify-email/request' }),
  confirmVerification: (token) =>
    http({ method: 'post', url: '/auth/verify-email/confirm', data: { token } }),
};

// Catalogue filters, dashboard selectors and totals need the whole result.
// Request the maximum page size so small catalogues still cost one GET.
async function allEventPages(list, params = {}) {
  const load = (page) => list({ ...params, page, page_size: 100 });
  const { data } = await load(1);
  const events = [...data.items];
  for (let page = 2; page <= data.pages; page++) {
    const next = await load(page);
    events.push(...next.data.items);
  }
  return events;
}

export const eventsApi = {
  list: (params) => http({ method: 'get', url: '/events', params }),
  published: (params) => allEventPages(eventsApi.list, { ...params, status: 'published' }),
  detail: (idOrSlug) => http({ method: 'get', url: `/events/${idOrSlug}` }),
  create: (data) => http({ method: 'post', url: '/events', data }),
  update: (id, data) => http({ method: 'patch', url: `/events/${id}`, data }),
  delete: (id) => http({ method: 'delete', url: `/events/${id}` }),
  availability: (id) => http({ method: 'get', url: `/events/${id}/availability` }),
  joinWaitlist: (id) => http({ method: 'post', url: `/events/${id}/waitlist` }),
  leaveWaitlist: (id) => http({ method: 'delete', url: `/events/${id}/waitlist` }),
  ticketTypes: (id, params) => http({ method: 'get', url: `/events/${id}/ticket-types`, params }),
  register: (id, payload) => http({ method: 'post', url: `/events/${id}/register`, data: payload }),
  publish: (id) => http({ method: 'post', url: `/events/${id}/publish` }),
  cancel: (id) => http({ method: 'post', url: `/events/${id}/cancel` }),
  setStatus: (id, status) => http({ method: 'patch', url: `/events/${id}/status`, data: { status } }),
  createTicketType: (eventId, payload) => http({ method: 'post', url: `/events/${eventId}/ticket-types`, data: payload }),
  updateTicketType: (eventId, ticketTypeId, payload) =>
    http({ method: 'patch', url: `/events/${eventId}/ticket-types/${ticketTypeId}`, data: payload }),
};

export const categoriesApi = {
  list: (params) => http({ method: 'get', url: '/categories', params }),
  create: (data) => http({ method: 'post', url: '/categories', data }),
  update: (id, data) => http({ method: 'patch', url: `/categories/${id}`, data }),
  remove: (id) => http({ method: 'delete', url: `/categories/${id}` }),
};

export const venuesApi = {
  list: (params) => http({ method: 'get', url: '/venues', params }),
  create: (data) => http({ method: 'post', url: '/venues', data }),
  update: (id, data) => http({ method: 'patch', url: `/venues/${id}`, data }),
  remove: (id) => http({ method: 'delete', url: `/venues/${id}` }),
};

export const favoritesApi = {
  list: () => http({ method: 'get', url: '/favorites/me' }),
  add: (eventId) => http({ method: 'post', url: `/favorites/${eventId}` }),
  remove: (eventId) => http({ method: 'delete', url: `/favorites/${eventId}` }),
};

export const notificationsApi = {
  list: () => http({ method: 'get', url: '/notifications/me' }),
  markRead: (id) => http({ method: 'post', url: `/notifications/${id}/read` }),
  markAllRead: () => http({ method: 'post', url: '/notifications/read-all' }),
};

export const reviewsApi = {
  list: (eventId) => http({ method: 'get', url: `/events/${eventId}/reviews` }),
  summary: (eventId) => http({ method: 'get', url: `/events/${eventId}/reviews/summary` }),
  create: (eventId, payload) => http({ method: 'post', url: `/events/${eventId}/reviews`, data: payload }),
  update: (eventId, reviewId, payload) =>
    http({ method: 'patch', url: `/events/${eventId}/reviews/${reviewId}`, data: payload }),
  remove: (eventId, reviewId) => http({ method: 'delete', url: `/events/${eventId}/reviews/${reviewId}` }),
};

export const registrationsApi = {
  myRegistrations: () => http({ method: 'get', url: '/registrations/me' }),
  detail: (id) => http({ method: 'get', url: `/registrations/${id}` }),
  cancel: (id) => http({ method: 'post', url: `/registrations/${id}/cancel` }),
  // Simulated demo payment. outcome: 'success' | 'failed' | 'cancelled'.
  payDemo: (id, outcome) => http({ method: 'post', url: `/registrations/${id}/payment-demo`, data: { outcome } }),
  receipt: (id) => http({ method: 'get', url: `/registrations/${id}/receipt`, responseType: 'blob' }),
};

export const ticketsApi = {
  myTickets: () => http({ method: 'get', url: '/tickets/me' }),
  detail: (id) => http({ method: 'get', url: `/tickets/${id}` }),
  qr: (id) => http({ method: 'get', url: `/tickets/${id}/qr` }),
  downloadQr: (id, format = 'png') =>
    http({ method: 'get', url: `/tickets/${id}/download`, params: { format }, responseType: 'blob' }),
};

export const attendanceApi = {
  verify: (eventId, qrToken) => http({ method: 'post', url: `/events/${eventId}/tickets/verify`, data: { qr_token: qrToken } }),
  checkIn: (eventId, qrToken) => http({ method: 'post', url: `/events/${eventId}/check-in`, data: { qr_token: qrToken } }),
  manualCheckIn: (eventId, ticketId) => http({ method: 'post', url: `/events/${eventId}/check-in/manual`, data: { ticket_id: ticketId } }),
  summary: (eventId) => http({ method: 'get', url: `/events/${eventId}/attendance/summary` }),
  list: (eventId) => http({ method: 'get', url: `/events/${eventId}/attendance` }),
  exportCsv: (eventId) => http({ method: 'get', url: `/events/${eventId}/attendance/export`, responseType: 'blob' }),
};

export const organizerApi = {
  myEvents: (params) => http({ method: 'get', url: '/organizer/events', params }),
  allEvents: () => allEventPages(organizerApi.myEvents),
  eventRegistrations: (eventId) => http({ method: 'get', url: `/organizer/events/${eventId}/registrations` }),
  eventTickets: (eventId) => http({ method: 'get', url: `/organizer/events/${eventId}/tickets` }),
  waitlist: (eventId) => http({ method: 'get', url: `/organizer/events/${eventId}/waitlist` }),
  exportRegistrationsCsv: (eventId) =>
    http({ method: 'get', url: `/organizer/events/${eventId}/registrations/export`, responseType: 'blob' }),
};

export const adminApi = {
  categories: () => http({ method: 'get', url: '/categories' }),
  venues: () => http({ method: 'get', url: '/venues' }),
  events: (params) => http({ method: 'get', url: '/events', params }),
  users: (params) => http({ method: 'get', url: '/auth/users', params }),
  updateUser: (id, data) => http({ method: 'patch', url: `/auth/users/${id}`, data }),
  check: () => http({ method: 'get', url: '/auth/admin-check' }),
  payments: (params) => http({ method: 'get', url: '/admin/payments', params }),
};

export const dashboardApi = {
  summary: () => http({ method: 'get', url: '/attendee/dashboard' }),
};

export const fetchEvents = async (filters = {}) => {
  const response = await eventsApi.list(filters);
  return response.data;
};

export default api;
