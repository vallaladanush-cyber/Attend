import { router } from 'expo-router';
import axios from 'axios';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { ENDPOINTS } from '@attend/shared';
import { useAuthStore } from '@/store/auth';

const BACKEND_PORT = (process.env.EXPO_PUBLIC_API_PORT || '8000').trim();
const CLOUD_API = 'https://api.builditmuj.club';

function isSimulator(): boolean {
  return Constants.isDevice === false;
}

function isLoopback(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function isIPv4(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
}

function isPrivateIPv4(host: string): boolean {
  if (!isIPv4(host)) return false;
  if (host.startsWith('10.')) return true;
  if (host.startsWith('192.168.')) return true;
  if (host.startsWith('169.254.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
  return false;
}

function isPrivateHttpUrl(url: string): boolean {
  try {
    const { hostname, protocol } = new URL(url);
    return protocol === 'http:' && (isLoopback(hostname) || isIPv4(hostname));
  } catch {
    return false;
  }
}

function getExpoDevHost(): string | null {
  const debuggerHost = Constants.expoGoConfig?.debuggerHost?.split(':').shift();
  if (debuggerHost && !isLoopback(debuggerHost)) {
    return debuggerHost;
  }
  const hostUri = Constants.expoConfig?.hostUri?.split(':').shift();
  if (hostUri && !isLoopback(hostUri)) {
    return hostUri;
  }
  return null;
}

/** Resolve on every call — Expo debugger host is not always ready at first import. */
export function getApiBase(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();

  // Release APK / IPA: never use laptop IP or Expo debugger host.
  if (typeof __DEV__ !== 'undefined' && !__DEV__) {
    if (!envUrl) {
      throw new Error('Missing EXPO_PUBLIC_API_URL in this release build.');
    }
    return envUrl.replace(/\/$/, '');
  }

  if (Platform.OS === 'web') {
    return `http://localhost:${BACKEND_PORT}`;
  }

  // Simulator must use loopback. A LAN IP in .env will fail here.
  if (isSimulator()) {
    if (Platform.OS === 'android') {
      return `http://10.0.2.2:${BACKEND_PORT}`;
    }
    return `http://localhost:${BACKEND_PORT}`;
  }

  // Public URL override (production API, custom tunnel, etc.)
  if (envUrl && !isPrivateHttpUrl(envUrl)) {
    return envUrl.replace(/\/$/, '');
  }

  const expoHost = getExpoDevHost();
  // Same Wi‑Fi LAN session: Metro host is the laptop IP, so the local backend is reachable.
  if (expoHost && isPrivateIPv4(expoHost)) {
    return `http://${expoHost}:${BACKEND_PORT}`;
  }

  // Expo --tunnel (or any non-LAN Metro host): phone is not on the laptop LAN.
  // Hitting the tunnel hostname:8000 cannot reach uvicorn — use the cloud API instead.
  return CLOUD_API;
}

function isFormDataBody(data: unknown): boolean {
  if (typeof FormData !== 'undefined' && data instanceof FormData) return true;
  return !!data && typeof data === 'object' && Array.isArray((data as { _parts?: unknown })._parts);
}

export const api = axios.create({
  timeout: 120000,
  maxBodyLength: Infinity,
  maxContentLength: Infinity,
});

api.interceptors.request.use((config) => {
  const base = getApiBase();
  config.baseURL = base;
  api.defaults.baseURL = base;
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (isFormDataBody(config.data)) {
    const headers = config.headers;
    if (headers && typeof headers.delete === 'function') {
      headers.delete('Content-Type');
      headers.delete('content-type');
    } else if (headers) {
      delete headers['Content-Type'];
      delete headers['content-type'];
    }
  } else if (!config.headers['Content-Type'] && !config.headers['content-type']) {
    config.headers['Content-Type'] = 'application/json';
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err?.response?.status === 401) {
      useAuthStore.getState().logout();
      router.replace('/(auth)/login');
    }
    return Promise.reject(err);
  }
);

/** Multipart upload using the same axios client as login (fetch fails on device). */
export async function uploadForm<T = unknown>(path: string, formData: FormData): Promise<T> {
  const { data } = await api.post<T>(path, formData, { timeout: 120000 });
  return data;
}

export { ENDPOINTS };
