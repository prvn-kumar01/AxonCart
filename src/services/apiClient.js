import axios from 'axios';
import { getEnv } from '../utils/env';

const resolveBaseURL = () => {
  const envUrl =
    getEnv('VITE_API_BASE_URL', 'REACT_APP_API_BASE_URL') || getEnv('VITE_API_URL', 'REACT_APP_API_URL');
  if (envUrl) {
    return envUrl.replace(/\/$/, '');
  }

  if (getEnv('VITE_API_USE_PROXY', 'REACT_APP_API_USE_PROXY') === 'true') {
    return '/api';
  }

  if (typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname)) {
    return '/api';
  }

  return '/api';
};

export const API_BASE_URL = resolveBaseURL();

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  withCredentials: true,
});

export async function withRetry(request, { retries = 2, delay = 400 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await request();
    } catch (error) {
      const status = error?.response?.status;
      if (status && status >= 400 && status < 500) {
        throw error;
      }
      lastError = error;
      if (attempt === retries) break;
      await new Promise(resolve => setTimeout(resolve, delay * (attempt + 1)));
    }
  }
  throw lastError;
}
