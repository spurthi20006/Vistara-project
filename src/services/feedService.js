import { apiClient } from './apiClient';

function toAttachments(postForm = {}) {
  const attachments = [];

  if (postForm.photoUrl) {
    attachments.push({
      attachmentType: 'PHOTO',
      fileName: 'Post photo',
      mimeType: postForm.photoUrl.startsWith('data:image/') ? 'image/*' : null,
      sizeBytes: null,
      storagePath: null,
      url: postForm.photoUrl,
    });
  }

  if (postForm.videoUrl) {
    attachments.push({
      attachmentType: 'VIDEO',
      fileName: 'Post video',
      mimeType: postForm.videoUrl.startsWith('data:video/') ? 'video/*' : null,
      sizeBytes: null,
      storagePath: null,
      url: postForm.videoUrl,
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
  const photo = attachments.find((item) => item.attachmentType === 'PHOTO');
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
    videoUrl: video?.url || '',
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
