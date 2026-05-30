import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export const api = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      window.location.href = '/login'
    }
    return Promise.reject(err)
  }
)

export const authApi = {
  registerCustomer: (data) => api.post('/auth/register/customer', data),
  registerCompany: (data) => api.post('/companies/', data),
  login: (data) => api.post('/auth/login', data),
  me: () => api.get('/auth/me'),
  updateProfile: (data) => api.patch('/auth/me', data),
  changePassword: (data) => api.post('/auth/change-password', data),
}

export const companiesApi = {
  list: () => api.get('/companies/'),
  get: (id) => api.get(`/companies/${id}`),
  stats: (id) => api.get(`/companies/${id}/stats`),
  agents: (id) => api.get(`/companies/${id}/agents`),
  removeAgent: (companyId, agentId) => api.delete(`/companies/${companyId}/agents/${agentId}`),
}

export const ticketsApi = {
  list: (params) => api.get('/tickets/', { params }),
  get: (id) => api.get(`/tickets/${id}`),
  create: (data) => api.post('/tickets/', data),
  update: (id, data) => api.patch(`/tickets/${id}`, data),
  addMessage: (id, data) => api.post(`/tickets/${id}/messages`, data),
  transferToHuman: (id) => api.post(`/tickets/${id}/transfer-to-human`),
  reactivateAI: (id) => api.post(`/tickets/${id}/reactivate-ai`),
  retryAI: (id) => api.post(`/tickets/${id}/retry-ai`),
}

export const kbApi = {
  list: (companyId) => api.get(`/kb/${companyId}`),
  listAll: (companyId) => api.get(`/kb/${companyId}?published_only=false`),
  create: (companyId, data) => api.post(`/kb/${companyId}`, data),
  update: (companyId, id, data) => api.put(`/kb/${companyId}/${id}`, data),
  delete: (companyId, id) => api.delete(`/kb/${companyId}/${id}`),
  resync: (companyId) => api.post(`/kb/${companyId}/resync`),
  debug: (companyId) => api.get(`/kb/${companyId}/debug`),
}

export const aiApi = {
  chat: (data) => api.post('/ai/chat', data),
  chatAuthenticated: (data) => api.post('/ai/chat/authenticated', data),
  regenerateReply: (ticketId) => api.post(`/ai/regenerate-reply/${ticketId}`),
}

export const invitesApi = {
  create: (data) => api.post('/invites/', data),
  list: () => api.get('/invites/'),
  revoke: (id) => api.delete(`/invites/${id}`),
  validate: (token) => api.get(`/invites/validate/${token}`),
  register: (data) => api.post('/invites/register', data),
}

export default api