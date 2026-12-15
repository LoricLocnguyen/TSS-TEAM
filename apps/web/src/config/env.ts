export const SERVER_URL = (
  import.meta.env.VITE_SERVER_URL || 'http://localhost:3001'
).replace(/\/+$/, '');

export const API_BASE_URL = `${SERVER_URL}/api`;
