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

// Request interceptor to add auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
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
        if (data.access_token) {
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

// Response interceptor: on 401, try one silent refresh + retry, else clear session.
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error?.config;
    const url = config?.url || '';
    const isAuthEndpoint = ['/auth/login', '/auth/refresh', '/auth/register', '/auth/change-password', '/auth/forgot-password', '/auth/reset-password'].some((p) => url.includes(p));
    if (error?.response?.status === 401 && config && !config._retried && !isAuthEndpoint) {
      const newToken = await refreshAccessToken();
      if (newToken) {
        config._retried = true;
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${newToken}`;
        return api(config);
      }
    }
    if (error?.response?.status === 401) {
      const hadToken = (() => { try { return !!localStorage.getItem('token') } catch { return false } })();
      try {
        localStorage.removeItem('token');
        localStorage.removeItem('refresh_token');
      } catch {
        // ignore storage errors
      }
      if (hadToken && typeof window !== 'undefined') {
        window.dispatchEvent(new Event('eventify:session-expired'));
      }
      // Do not hard-redirect from public pages; let UI/auth state handle it.
    }
    return Promise.reject(error);
  }
);

export const authApi = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  refresh: (data) => api.post('/auth/refresh', data),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me'),
  updateMe: (data) => api.patch('/auth/me', data),
  changePassword: (data) => api.post('/auth/change-password', data),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }),
  resetPassword: (token, newPassword) => api.post('/auth/reset-password', { token, new_password: newPassword }),
  sendVerificationEmail: () => api.post('/auth/verify-email/request'),
  confirmVerification: (token) => api.post('/auth/verify-email/confirm', { token }),
};

export const eventsApi = {
  list: (params) => api.get('/events', { params }),
  detail: (idOrSlug) => api.get(`/events/${idOrSlug}`),
  create: (data) => api.post('/events', data),
  update: (id, data) => api.patch(`/events/${id}`, data),
  delete: (id) => api.delete(`/events/${id}`),
  availability: (id) => api.get(`/events/${id}/availability`),
  ticketTypes: (id, params) => api.get(`/events/${id}/ticket-types`, { params }),
  register: (id, payload) => api.post(`/events/${id}/register`, payload),
  publish: (id) => api.post(`/events/${id}/publish`),
  cancel: (id) => api.post(`/events/${id}/cancel`),
  setStatus: (id, status) => api.patch(`/events/${id}/status`, { status }),
  createTicketType: (eventId, payload) => api.post(`/events/${eventId}/ticket-types`, payload),
  updateTicketType: (eventId, ticketTypeId, payload) =>
    api.patch(`/events/${eventId}/ticket-types/${ticketTypeId}`, payload),
};

export const categoriesApi = {
  list: (params) => api.get('/categories', { params }),
  create: (data) => api.post('/categories', data),
  update: (id, data) => api.patch(`/categories/${id}`, data),
  remove: (id) => api.delete(`/categories/${id}`),
};

export const venuesApi = {
  list: (params) => api.get('/venues', { params }),
  create: (data) => api.post('/venues', data),
  update: (id, data) => api.patch(`/venues/${id}`, data),
  remove: (id) => api.delete(`/venues/${id}`),
};

export const favoritesApi = {
  list: () => api.get('/favorites/me'),
  add: (eventId) => api.post(`/favorites/${eventId}`),
  remove: (eventId) => api.delete(`/favorites/${eventId}`),
};

export const notificationsApi = {
  list: () => api.get('/notifications/me'),
  markRead: (id) => api.post(`/notifications/${id}/read`),
  markAllRead: () => api.post('/notifications/read-all'),
};

export const reviewsApi = {
  list: (eventId) => api.get(`/events/${eventId}/reviews`),
  summary: (eventId) => api.get(`/events/${eventId}/reviews/summary`),
  create: (eventId, payload) => api.post(`/events/${eventId}/reviews`, payload),
  update: (eventId, reviewId, payload) => api.patch(`/events/${eventId}/reviews/${reviewId}`, payload),
  remove: (eventId, reviewId) => api.delete(`/events/${eventId}/reviews/${reviewId}`),
};

export const registrationsApi = {
  myRegistrations: () => api.get('/registrations/me'),
  detail: (id) => api.get(`/registrations/${id}`),
  cancel: (id) => api.post(`/registrations/${id}/cancel`),
  // Simulated demo payment. outcome: 'success' | 'failed' | 'cancelled'.
  payDemo: (id, outcome) => api.post(`/registrations/${id}/payment-demo`, { outcome }),
  receipt: (id) => api.get(`/registrations/${id}/receipt`, { responseType: 'blob' }),
};

export const ticketsApi = {
  myTickets: () => api.get('/tickets/me'),
  detail: (id) => api.get(`/tickets/${id}`),
  qr: (id) => api.get(`/tickets/${id}/qr`),
  downloadQr: (id, format = 'png') =>
    api.get(`/tickets/${id}/download`, { params: { format }, responseType: 'blob' }),
};

export const attendanceApi = {
  verify: (eventId, qrToken) => api.post(`/events/${eventId}/tickets/verify`, { qr_token: qrToken }),
  checkIn: (eventId, qrToken) => api.post(`/events/${eventId}/check-in`, { qr_token: qrToken }),
  manualCheckIn: (eventId, ticketId) => api.post(`/events/${eventId}/check-in/manual`, { ticket_id: ticketId }),
  summary: (eventId) => api.get(`/events/${eventId}/attendance/summary`),
  list: (eventId) => api.get(`/events/${eventId}/attendance`),
  exportCsv: (eventId) => api.get(`/events/${eventId}/attendance/export`, { responseType: 'blob' }),
};

export const organizerApi = {
  myEvents: (params) => api.get('/organizer/events', { params }),
  eventRegistrations: (eventId) => api.get(`/organizer/events/${eventId}/registrations`),
  eventTickets: (eventId) => api.get(`/organizer/events/${eventId}/tickets`),
  exportRegistrationsCsv: (eventId) =>
    api.get(`/organizer/events/${eventId}/registrations/export`, { responseType: 'blob' }),
};

export const adminApi = {
  categories: () => api.get('/categories'),
  venues: () => api.get('/venues'),
  events: (params) => api.get('/events', { params }),
  users: (params) => api.get('/auth/users', { params }),
  updateUser: (id, data) => api.patch(`/auth/users/${id}`, data),
  check: () => api.get('/auth/admin-check'),
  payments: (params) => api.get('/admin/payments', { params }),
};

export const fetchEvents = async (filters = {}) => {
  const response = await eventsApi.list(filters);
  return response.data;
};

export default api;
