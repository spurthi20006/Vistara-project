import { getCurrentAccessToken } from './supabaseClient.js';

function getViteEnv() {
  try {
    return import.meta.env || {};
  } catch {
    return {};
  }
}

export class ApiError extends Error {
  constructor({ status = 0, code = 'API_ERROR', message = 'Request failed.', fieldErrors = null, path = '', reason = null }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.path = path;
    this.reason = reason;
  }
}

export function getApiBaseUrl() {
  const env = getViteEnv();
  return String(env.VITE_API_BASE_URL || 'http://localhost:8080').trim().replace(/\/+$/, '');
}

/**
 * Builds an API URL ensuring a single /api/v1 prefix and clean query parameter encoding.
 */
export function buildApiUrl(path, params = null, baseUrlOverride = null) {
  const rawBase = (baseUrlOverride ?? getApiBaseUrl()).replace(/\/+$/, '');
  const rawPath = String(path || '').trim();

  let fullPath;
  if (/^https?:\/\//i.test(rawPath)) {
    fullPath = rawPath;
  } else {
    const clean = rawPath.replace(/^\/+/, '');
    const apiPath = clean.startsWith('api/v1/')
      ? `/${clean}`
      : clean === 'api/v1'
      ? '/api/v1'
      : `/api/v1/${clean}`;
    fullPath = `${rawBase}${apiPath}`;
  }

  if (!params || typeof params !== 'object') {
    return fullPath;
  }

  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') {
      continue;
    }
    if (Array.isArray(value)) {
      value.forEach((item) => {
        if (item !== undefined && item !== null && item !== '') {
          searchParams.append(key, String(item));
        }
      });
    } else {
      searchParams.append(key, String(value));
    }
  }

  const qs = searchParams.toString();
  return qs ? `${fullPath}?${qs}` : fullPath;
}

let unauthorizedHandler = null;
let handlingUnauthorized = false;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
}

async function parseResponseBody(response) {
  if (response.status === 204) {
    return null;
  }
  const contentType = response.headers.get('content-type') || '';
  const text = await response.text();
  if (!text) {
    return null;
  }
  if (contentType.includes('application/json') || text.trim().startsWith('{') || text.trim().startsWith('[')) {
    try {
      return JSON.parse(text);
    } catch {
      return { message: text };
    }
  }
  return text;
}

export async function apiRequest(
  path,
  {
    method = 'GET',
    params = null,
    body = undefined,
    auth = true,
    accessToken = null,
    headers = {},
    skipUnauthorizedHandler = false,
  } = {}
) {
  const url = buildApiUrl(path, params);
  const requestHeaders = { ...headers };

  if (auth) {
    const token = accessToken || (await getCurrentAccessToken());
    if (!token) {
      throw new ApiError({
        status: 401,
        code: 'NO_SESSION',
        message: 'Authentication required. Please sign in to continue.',
        path,
      });
    }
    requestHeaders.Authorization = `Bearer ${token}`;
  }

  const init = {
    method: String(method || 'GET').toUpperCase(),
    headers: requestHeaders,
  };

  if (body !== undefined && init.method !== 'GET' && init.method !== 'HEAD') {
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      init.body = body;
    } else {
      if (!requestHeaders['Content-Type']) {
        requestHeaders['Content-Type'] = 'application/json';
      }
      init.body = typeof body === 'string' ? body : JSON.stringify(body);
    }
  }

  let response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Unable to connect to the Vistara server. Check that the backend is running.',
      path,
    });
  }

  const payload = await parseResponseBody(response);

  if (!response.ok) {
    const errPayload = payload && typeof payload === 'object' ? payload : {};
    const status = response.status;
    const code = errPayload.error || (status === 401 ? 'UNAUTHORIZED' : status === 403 ? 'FORBIDDEN' : 'API_ERROR');
    const message =
      errPayload.message ||
      (status === 401
        ? 'Your session is invalid or has expired. Please sign in again.'
        : status === 403
        ? 'You do not have permission to access this resource.'
        : `Request failed with status ${status}.`);

    if (status === 401 && unauthorizedHandler && !skipUnauthorizedHandler && !handlingUnauthorized) {
      handlingUnauthorized = true;
      try {
        await unauthorizedHandler();
      } finally {
        handlingUnauthorized = false;
      }
    }

    throw new ApiError({
      status,
      code,
      message,
      fieldErrors: errPayload.fieldErrors || null,
      path: errPayload.path || path,
      reason: errPayload.reason || null,
    });
  }

  return payload;
}

export const apiClient = {
  request: apiRequest,
  get: (path, options = {}) => apiRequest(path, { ...options, method: 'GET' }),
  post: (path, body, options = {}) => apiRequest(path, { ...options, method: 'POST', body }),
  put: (path, body, options = {}) => apiRequest(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options = {}) => apiRequest(path, { ...options, method: 'PATCH', body }),
  delete: (path, options = {}) => apiRequest(path, { ...options, method: 'DELETE' }),
};
