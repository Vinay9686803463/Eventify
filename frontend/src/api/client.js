import axios from 'axios';

// Create axios instance with base URL from env
const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api/v1',
  timeout: 15000,
  withCredentials: true, // Send cookies for session auth
});

// Request interceptor for auth error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (!error.response) {
      // Network error
      error._network = true;
    }
    return Promise.reject(error);
  }
);

export default api;

// API endpoints
export const authApi = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  refresh: (data) => api.post('/auth/refresh', data),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me'),
};

export const eventsApi = {
  list: (params) => api.get('/events', { params }),
  detail: (id) => api.get(`/events/${id}`),
  create: (data) => api.post('/events', data),
  update: (id, data) => api.patch(`/events/${id}`, data),
  delete: (id, userRole, userId) => {
    // Admin or owner can delete
    return api.delete(`/events/${id}`);
  },
  availability: (id) => api.get(`/events/${id}/availability`),
  ticketTypes: (id, includeInactive = false) =>
    api.get(`/events/${id}/ticket-types`, { params: { include_inactive: includeInactive } }),
  register: (eventId, data) => api.post(`/events/${eventId}/register`, data),
  waitlist: (eventId) => api.post(`/events/${eventId}/waitlist`),
  leaveWaitlist: (eventId) => api.delete(`/events/${eventId}/waitlist`),
};

export const categoriesApi = {
  list: (includeInactive = false) =>
    api.get('/categories', { params: { include_inactive: includeInactive } }),
  detail: (id) => api.get(`/categories/${id}`),
};

export const venuesApi = {
  list: (includeInactive = false) =>
    api.get('/venues', { params: { include_inactive: includeInactive } }),
  detail: (id) => api.get(`/venues/${id}`),
};

export const registrationsApi = {
  my: () => api.get('/registrations/me'),
  detail: (id) => api.get(`/registrations/${id}`),
  cancel: (id) => api.post(`/registrations/${id}/cancel`),
};

export const ticketsApi = {
  my: () => api.get('/tickets/me'),
  detail: (id) => api.get(`/tickets/${id}`),
};

export const organizerApi = {
  myEvents: (params) => api.get('/organizer/events', { params }),
  eventRegistrations: (eventId) => api.get(`/organizer/events/${eventId}/registrations`),
  eventTickets: (eventId) => api.get(`/organizer/events/${eventId}/tickets`),
};

export const apiHelpers = {
  // Check if user is authenticated
  isAuthenticated: () => {
    try {
      const token = localStorage.getItem('token');
      return !!token;
    } catch {
      return false;
    }
  },
  
  // Get current user from token
  getCurrentUser: () => {
    try {
      const token = localStorage.getItem('token');
      if (!token) return null;
      // Decode JWT payload (no verification, just for client-side use)
      const payload = JSON.parse(atob(token.split('.')[1]));
      return payload;
    } catch {
      return null;
    }
  },
  
  // Safe token removal (logout)
  safeLogout: () => {
    try {
      localStorage.removeItem('token');
      sessionStorage.removeItem('token');
    } catch {}
  },
};
