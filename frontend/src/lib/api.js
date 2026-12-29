import axios from 'axios';
import Cookies from 'js-cookie';
import { toast } from 'sonner';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5050/api';

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true, // Important for CORS with credentials
});

api.interceptors.request.use(
  (config) => {
    // Check both cookie and localStorage (with safety check for SSR)
    const token = Cookies.get('token') || (typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Axios network failures have no HTTP status. Keep them distinct from rejected credentials.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.code === 'ERR_NETWORK' || error.message === 'Network Error') {
      error.connectionMessage = 'Cannot reach EduTrace. Check your connection and try again.';
      if (!['/auth/login', '/auth/signup'].includes(error.config?.url)) {
        toast.error(error.connectionMessage, { id: 'api-unreachable' });
      }
    }
    return Promise.reject(error);
  }
);

export default api;
