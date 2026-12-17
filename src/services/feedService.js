import { apiClient } from './apiClient.js';

function toAttachments(postForm = {}) {
  const attachments = [];

  const photos = Array.isArray(postForm.photoAttachments) && postForm.photoAttachments.length > 0
    ? postForm.photoAttachments
    : postForm.photoUrl
      ? [{ url: postForm.photoUrl, storagePath: null, fileName: 'Post photo', mimeType: null, sizeBytes: null }]
      : [];

  for (const photo of photos) {
    if (!photo?.url) continue;
    attachments.push({
      attachmentType: 'PHOTO',
      fileName: photo.fileName || 'Post photo',
      mimeType: photo.mimeType || (String(photo.url).startsWith('data:image/') ? 'image/*' : null),
      sizeBytes: photo.sizeBytes ?? null,
      storagePath: photo.storagePath || null,
      url: photo.url,
    });
  }

  const video = postForm.videoAttachment?.url
    ? postForm.videoAttachment
    : postForm.videoUrl
      ? { url: postForm.videoUrl, storagePath: null, fileName: 'Post video', mimeType: null, sizeBytes: null }
      : null;

  if (video?.url) {
    attachments.push({
      attachmentType: 'VIDEO',
      fileName: video.fileName || 'Post video',
      mimeType: video.mimeType || (String(video.url).startsWith('data:video/') ? 'video/*' : null),
      sizeBytes: video.sizeBytes ?? null,
      storagePath: video.storagePath || null,
      url: video.url,
    });
  }

  if (postForm.fileAttachment?.url) {
    attachments.push({
      attachmentType: 'FILE',
      fileName: postForm.fileAttachment.name || 'Attachment',
      mimeType: null,
      sizeBytes: null,
      storagePath: null,
      url: postForm.fileAttachment.url,
    });
  }

  return attachments;
}

export function mapPostResponseToUi(post, currentUserId = '') {
  const attachments = Array.isArray(post?.attachments) ? post.attachments : [];
  const photos = attachments.filter((item) => item.attachmentType === 'PHOTO');
  const photo = photos[0] || null;
  const video = attachments.find((item) => item.attachmentType === 'VIDEO');
  const file = attachments.find((item) => item.attachmentType === 'FILE');

  return {
    id: post.id,
    postType: post.postType,
    authorId: post.authorUserId,
    author: post.authorName || post.communityName || 'Vistara Administration',
    authorRole: post.authorRoleLabel || '',
    authorAvatar: post.authorAvatarUrl || '',
    communityId: post.communityId || '',
    communityName: post.communityName || '',
    title: post.title || '',
    content: post.content || '',
    category: post.category || '',
    tags: Array.isArray(post.tags) ? post.tags : [],
    schedule: post.scheduleLabel || '',
    linkUrl: post.linkUrl || '',
    photoUrl: photo?.url || '',
    photoUrls: photos.map((p) => p.url).filter(Boolean),
    photoAttachments: photos.map((p) => ({
      url: p.url || '',
      storagePath: p.storagePath || null,
      fileName: p.fileName || 'Post photo',
      mimeType: p.mimeType || null,
      sizeBytes: p.sizeBytes ?? null,
    })),
    videoUrl: video?.url || '',
    videoAttachment: video
      ? {
          url: video.url || '',
          storagePath: video.storagePath || null,
          fileName: video.fileName || 'Post video',
          mimeType: video.mimeType || null,
          sizeBytes: video.sizeBytes ?? null,
        }
      : null,
    fileAttachment: file
      ? {
          name: file.fileName || 'Attachment',
          size: file.sizeBytes ? `${file.sizeBytes} bytes` : '',
          url: file.url,
        }
      : null,
    likesCount: Number(post.likesCount || 0),
    likedBy: post.likedByMe && currentUserId ? [currentUserId] : [],
    comments: (post.comments || []).map((comment) => ({
      id: comment.id,
      authorId: comment.authorUserId,
      author: comment.authorName,
      authorRole: comment.authorRoleLabel,
      authorAvatar: comment.authorAvatarUrl || '',
      text: comment.body,
      createdAt: comment.createdAt || '',
    })),
    isPinned: Boolean(post.pinned),
    pinnedBy: post.pinnedByName || '',
    pinnedAt: post.pinnedAt || '',
    pinnedByAdmin: Boolean(post.pinnedByAdmin),
    canEdit: Boolean(post.canEdit),
    canDelete: Boolean(post.canDelete),
    canPin: Boolean(post.canPin),
    targetAudience: post.targetAudience || null,
    targetBranches: Array.isArray(post.targetBranches) ? post.targetBranches : [],
    createdAt: post.createdAt || '',
    createdTimestamp: post.createdAt || '',
    updatedAt: post.updatedAt || '',
  };
}

export async function getFeed({ postType, search, page = 0, size = 100 } = {}) {
  return apiClient.get('/posts', {
    params: { postType, search, page, size },
  });
}

export async function createAnnouncement(postForm) {
  const allBranches = postForm.targetBranches?.includes('ALL');
  return apiClient.post('/posts/announcements', {
    title: postForm.title,
    content: postForm.content,
    category: postForm.category || null,
    tags: postForm.tags || [],
    scheduleLabel: postForm.schedule || null,
    linkUrl: postForm.linkUrl || null,
    targetAudience: postForm.targetAudience,
    allBranches,
    targetBranches: allBranches ? [] : postForm.targetBranches || [],
    attachments: toAttachments(postForm),
    pinned: Boolean(postForm.isPinned),
  });
}

export async function createAlumniPost(postForm) {
  return apiClient.post('/posts/alumni', {
    title: postForm.title,
    content: postForm.content,
    category: postForm.category || null,
    tags: postForm.tags || [],
    scheduleLabel: postForm.schedule || null,
    linkUrl: postForm.linkUrl || null,
    attachments: toAttachments(postForm),
    pinned: Boolean(postForm.isPinned),
  });
}

export async function createCommunityPost(postForm) {
  return apiClient.post('/posts/community', {
    title: postForm.title,
    content: postForm.content,
    category: postForm.category || null,
    tags: postForm.tags || [],
    scheduleLabel: postForm.schedule || null,
    linkUrl: postForm.linkUrl || null,
    attachments: toAttachments(postForm),
    pinned: Boolean(postForm.isPinned),
  });
}

export async function updatePost(postId, postForm) {
  const allBranches = postForm.targetBranches?.includes('ALL');
  return apiClient.put(`/posts/${postId}`, {
    title: postForm.title,
    content: postForm.content,
    category: postForm.category || null,
    tags: postForm.tags || [],
    scheduleLabel: postForm.schedule || null,
    linkUrl: postForm.linkUrl || null,
    targetAudience: postForm.targetAudience || null,
    allBranches: allBranches ?? null,
    targetBranches: allBranches ? [] : postForm.targetBranches || null,
    attachments: toAttachments(postForm),
  });
}

export async function deletePost(postId) {
  return apiClient.delete(`/posts/${postId}`);
}

export async function togglePin(postId) {
  return apiClient.patch(`/posts/${postId}/pin`);
}

export async function toggleLike(postId) {
  return apiClient.post(`/posts/${postId}/like`);
}

export async function addComment(postId, body) {
  return apiClient.post(`/posts/${postId}/comments`, { body });
}

export async function deleteComment(postId, commentId) {
  return apiClient.delete(`/posts/${postId}/comments/${commentId}`);
}
