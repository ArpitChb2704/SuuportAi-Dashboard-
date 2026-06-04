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

export const smartReplyApi = {
  generate: (ticketId, replyType) => api.post(`/smart-reply/${ticketId}`, { reply_type: replyType }),
  types: () => api.get('/smart-reply/types'),
}

export const csatApi = {
  submit: (ticketId, data) => api.post(`/csat/${ticketId}`, data),
  get: (ticketId) => api.get(`/csat/${ticketId}`),
  companyStats: (companyId) => api.get(`/csat/company/${companyId}/stats`),
  agentStats: (agentId) => api.get(`/csat/agent/${agentId}/stats`),
}

export const activityApi = {
  timeline: (ticketId) => api.get(`/activity/ticket/${ticketId}`),
  companySLA: (companyId) => api.get(`/activity/company/${companyId}/sla`),
}

export const cannedApi = {
  list: (companyId, search) => api.get(`/canned/${companyId}`, { params: search ? { search } : {} }),
  create: (companyId, data) => api.post(`/canned/${companyId}`, data),
  update: (companyId, id, data) => api.put(`/canned/${companyId}/${id}`, data),
  delete: (companyId, id) => api.delete(`/canned/${companyId}/${id}`),
}

export const attachmentsApi = {
  upload: (ticketId, formData) => api.post(`/attachments/upload/${ticketId}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
  list: (ticketId) => api.get(`/attachments/ticket/${ticketId}`),
  delete: (id) => api.delete(`/attachments/${id}`),
  url: (id) => `${api.defaults.baseURL}/attachments/file/${id}`,
}

export const customersApi = {
  history: (customerId) => api.get(`/customers/${customerId}/history`),
}