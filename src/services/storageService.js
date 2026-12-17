import { ApiError, apiClient, buildApiUrl } from './apiClient.js';
import { getCurrentAccessToken } from './supabaseClient.js';

export const STORAGE_LIMITS = {
  AVATAR: {
    maxBytes: 5 * 1024 * 1024,
    maxLabel: '5 MB',
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    accept: 'image/jpeg,image/png,image/webp',
    description: 'JPG, PNG, or WebP up to 5 MB',
  },
  RESUME: {
    maxBytes: 5 * 1024 * 1024,
    maxLabel: '5 MB',
    mimeTypes: ['application/pdf'],
    accept: 'application/pdf,.pdf',
    description: 'PDF up to 5 MB',
  },
  CERTIFICATE: {
    maxBytes: 10 * 1024 * 1024,
    maxLabel: '10 MB',
    mimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    accept: 'application/pdf,image/jpeg,image/png,image/webp,.pdf',
    description: 'PDF, JPG, PNG, or WebP up to 10 MB',
  },
  FEED_IMAGE: {
    maxBytes: 10 * 1024 * 1024,
    maxLabel: '10 MB',
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
    accept: 'image/jpeg,image/png,image/webp,image/gif',
    description: 'JPG, PNG, WebP, or GIF up to 10 MB',
  },
  VIDEO: {
    maxBytes: 10 * 1024 * 1024,
    maxLabel: '10 MB',
    mimeTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
    accept: 'video/mp4,video/webm,video/quicktime',
    description: 'MP4, WebM, or MOV up to 10 MB',
  },
  PROJECT_THUMBNAIL: {
    maxBytes: 5 * 1024 * 1024,
    maxLabel: '5 MB',
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    accept: 'image/jpeg,image/png,image/webp',
    description: 'JPG, PNG, or WebP up to 5 MB',
  },
  PROJECT_SCREENSHOT: {
    maxBytes: 10 * 1024 * 1024,
    maxLabel: '10 MB',
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    accept: 'image/jpeg,image/png,image/webp',
    description: 'JPG, PNG, or WebP up to 10 MB',
  },
  COMMUNITY_LOGO: {
    maxBytes: 5 * 1024 * 1024,
    maxLabel: '5 MB',
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    accept: 'image/jpeg,image/png,image/webp',
    description: 'JPG, PNG, or WebP up to 5 MB',
  },
  COMMUNITY_BANNER: {
    maxBytes: 5 * 1024 * 1024,
    maxLabel: '5 MB',
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    accept: 'image/jpeg,image/png,image/webp',
    description: 'JPG, PNG, or WebP up to 5 MB',
  },
};

export function validateClientFile(file, category) {
  if (!file) {
    return 'Please select a file.';
  }
  const rule = STORAGE_LIMITS[category];
  if (!rule) {
    return 'Unsupported upload category.';
  }
  if (file.size <= 0) {
    return 'Selected file is empty.';
  }
  if (file.size > rule.maxBytes) {
    if (category === 'VIDEO') {
      return `Video exceeds maximum size of ${rule.maxLabel}. For larger videos, paste an external link (e.g. YouTube unlisted URL).`;
    }
    return `File exceeds maximum size of ${rule.maxLabel}.`;
  }
  const mime = String(file.type || '').trim().toLowerCase();
  const normalizedMime = mime === 'image/jpg' ? 'image/jpeg' : mime;
  const isPdfByExt = category !== 'AVATAR' && /\.pdf$/i.test(file.name || '') && !normalizedMime;
  if (!isPdfByExt && !rule.mimeTypes.includes(normalizedMime)) {
    return `Unsupported file type. Allowed: ${rule.description}.`;
  }
  return '';
}

async function uploadMultipartWithProgress(path, formData, { onProgress, queryParams } = {}) {
  const token = await getCurrentAccessToken();
  if (!token) {
    throw new ApiError({
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Please sign in again to upload files.',
      path,
    });
  }

  const url = buildApiUrl(path, queryParams);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    if (typeof onProgress === 'function') {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
          onProgress(pct);
        }
      };
    }

    xhr.onload = () => {
      let parsed = null;
      try {
        parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        parsed = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        if (typeof onProgress === 'function') onProgress(100);
        resolve(parsed);
        return;
      }
      reject(
        new ApiError({
          status: xhr.status,
          code: parsed?.errorCode || parsed?.code || 'UPLOAD_FAILED',
          message: parsed?.message || 'File upload failed.',
          fieldErrors: parsed?.fieldErrors || null,
          path: parsed?.path || path,
        })
      );
    };

    xhr.onerror = () => {
      reject(
        new ApiError({
          status: 0,
          code: 'NETWORK_ERROR',
          message: 'Unable to reach the server. Please check your connection and try again.',
          path,
        })
      );
    };

    xhr.send(formData);
  });
}

export async function uploadStorageFile(category, file, { onProgress } = {}) {
  const validationError = validateClientFile(file, category);
  if (validationError) {
    throw new ApiError({ status: 400, code: 'INVALID_FILE', message: validationError });
  }
  const formData = new FormData();
  formData.append('file', file);
  return uploadMultipartWithProgress('/storage/upload', formData, {
    onProgress,
    queryParams: { category },
  });
}

export async function uploadMyAvatar(file, { onProgress } = {}) {
  const validationError = validateClientFile(file, 'AVATAR');
  if (validationError) {
    throw new ApiError({ status: 400, code: 'INVALID_FILE', message: validationError });
  }
  const formData = new FormData();
  formData.append('file', file);
  return uploadMultipartWithProgress('/profiles/me/avatar', formData, { onProgress });
}

export async function uploadStudentResume(file, { onProgress } = {}) {
  const validationError = validateClientFile(file, 'RESUME');
  if (validationError) {
    throw new ApiError({ status: 400, code: 'INVALID_FILE', message: validationError });
  }
  const formData = new FormData();
  formData.append('file', file);
  return uploadMultipartWithProgress('/profiles/student/me/resume', formData, { onProgress });
}

export async function getStudentResumeDownloadUrl(studentUserId) {
  return apiClient.get(`/profiles/student/${studentUserId}/resume/download`);
}

export async function deleteStudentResume() {
  return apiClient.delete('/profiles/student/me/resume');
}

export async function getCertificateDownloadUrl(studentUserId, certId) {
  return apiClient.get(`/profiles/student/${studentUserId}/certificates/${certId}/download`);
}

export async function deleteStorageObject(bucket, storagePath) {
  if (!bucket || !storagePath) return;
  try {
    await apiClient.delete('/storage/object', { params: { bucket, path: storagePath } });
  } catch {
    // Best-effort cleanup of orphaned uploads.
  }
}

export async function openFreshSignedDownload(fetcher) {
  const response = await fetcher();
  if (!response?.signedUrl) {
    throw new Error('Download URL was not returned by the server.');
  }
  window.open(response.signedUrl, '_blank', 'noopener,noreferrer');
  return response;
}

export function formatFileSize(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '';
  if (num >= 1024 * 1024) {
    return `${(num / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(num / 1024))} KB`;
}
