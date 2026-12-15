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

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      try {
        localStorage.removeItem('token');
      } catch {
        // ignore storage errors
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
};

export const eventsApi = {
  list: (params) => api.get('/events', { params }),
  detail: (idOrSlug) => api.get(`/events/${idOrSlug}`),
  create: (data) => api.post('/events', data),
  update: (id, data) => api.patch(`/events/${id}`, data),
  delete: (id) => api.delete(`/events/${id}`),
  availability: (id) => api.get(`/events/${id}/availability`),
  ticketTypes: (id) => api.get(`/events/${id}/ticket-types`),
  register: (id, payload) => api.post(`/events/${id}/register`, payload),
};

export const categoriesApi = {
  list: (params) => api.get('/categories', { params }),
};

export const registrationsApi = {
  myRegistrations: () => api.get('/registrations/me'),
  detail: (id) => api.get(`/registrations/${id}`),
  cancel: (id) => api.post(`/registrations/${id}/cancel`),
  // Simulated demo payment. outcome: 'success' | 'failed' | 'cancelled'.
  payDemo: (id, outcome) => api.post(`/registrations/${id}/payment-demo`, { outcome }),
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
};

export const fetchEvents = async (filters = {}) => {
  const response = await eventsApi.list(filters);
  return response.data;
};

export default api;

export const organizerApi = {
  myEvents: (params) => api.get('/organizer/events', { params }),
};

export const adminApi = {
  categories: () => api.get('/categories'),
  venues: () => api.get('/venues'),
  events: (params) => api.get('/events', { params }),
};
