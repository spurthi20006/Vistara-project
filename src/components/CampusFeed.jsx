import { useState, useMemo, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CopyButton } from './CopyButton';
import { AlumniPostInteractions } from './AlumniPostInteractions';
import { AlumniPostTagPicker, PostHashtags } from './AlumniPostTagPicker';
import { ProjectLikeButton } from './ProjectLikeButton';
import { ProjectVideoPlayer } from './ProjectVideoPlayer';
import { ProjectAlumniSupport } from './ProjectAlumniSupport';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import * as feedService from '../services/feedService';
import {
  STORAGE_LIMITS,
  deleteStorageObject,
  uploadStorageFile,
  validateClientFile,
} from '../services/storageService';
import { ALUMNI_POST_TAGS, CAMPUS_BRANCHES } from '../data/mockData';
import { formatDateTime } from '../utils/dateFormat';
import {
  FEED_POST_TYPES,
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_AUDIENCE_LABELS,
  normalizeTargetAudience,
  normalizeTargetBranches,
  canUserPublishCommunityPost,
  formatAnnouncementAudienceSummary,
  sortSharedFeedItems,
  validateOfficialAnnouncementForm,
} from '../utils/announcementsFeed';
import '../pages/HomePage.css';
import '../pages/ProfileDetailPage.css';

const EMPTY_POST_FORM = {
  title: '',
  category: 'Mentorship',
  tags: [],
  content: '',
  linkUrl: '',
  schedule: '',
  photoUrl: '',
  photoAttachments: [],
  videoUrl: '',
  videoAttachment: null,
  fileAttachment: null,
  targetAudience: ANNOUNCEMENT_AUDIENCES.BOTH,
  targetBranches: ['ALL'],
  isPinned: false,
};

const EMPTY_COMMUNITY_POST_FORM = {
  communityId: '',
  title: '',
  category: '',
  content: '',
  schedule: '',
  linkUrl: '',
  photoUrl: '',
  photoAttachments: [],
  videoUrl: '',
  videoAttachment: null,
  fileAttachment: null,
  isPinned: false,
};

function readFileAsDataUrl(file, onLoaded) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    onLoaded(ev.target?.result || '');
  };
  reader.readAsDataURL(file);
}

function readFileAsAttachment(file, onLoaded) {
  if (!file) return;
  const sizeStr =
    file.size > 1024 * 1024
      ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(file.size / 1024))} KB`;
  readFileAsDataUrl(file, (url) => {
    onLoaded({ name: file.name, size: sizeStr, url });
  });
}

export function CampusFeed({ isAdminSection = false }) {
  const {
    communities,
    upvoteQuestion,
    currentUser,
  } = useAppData();
  const { showToast } = useToast();

  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('all');
  const [selectedPostTag, setSelectedPostTag] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [upvotedQuestions, setUpvotedQuestions] = useState(new Set());
  const [backendPosts, setBackendPosts] = useState([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState('');

  const isAdmin = currentUser?.role === 'admin';
  const isAlumni = currentUser?.role === 'alumni';
  const effectiveTab = activeTab;

  // Shared Post Modal State (Alumni Posts & Admin Official Announcements)
  const [isPostModalOpen, setIsPostModalOpen] = useState(false);
  const [postModalMode, setPostModalMode] = useState('alumni'); // 'alumni' | 'admin'
  const [editingPostId, setEditingPostId] = useState(null);
  const [postForm, setPostForm] = useState(EMPTY_POST_FORM);

  // Community Post Modal State (create & edit)
  const manageableCommunities = useMemo(() => {
    if (currentUser?.role !== 'community') return [];
    const contextCommunities = (communities || []).filter((c) =>
      canUserPublishCommunityPost(c, currentUser)
    );
    if (currentUser?.role === 'community' && currentUser.communityId) {
      const exists = contextCommunities.some((c) => c.id === currentUser.communityId);
      if (!exists) {
        contextCommunities.push({
          id: currentUser.communityId,
          name: currentUser.name || 'Campus Community',
          category: currentUser.category || 'Community',
        });
      }
    }
    return contextCommunities;
  }, [communities, currentUser]);
  const [isCommunityModalOpen, setIsCommunityModalOpen] = useState(false);
  const [editingCommunityPostId, setEditingCommunityPostId] = useState(null);
  const [communityPostForm, setCommunityPostForm] = useState(EMPTY_COMMUNITY_POST_FORM);

  // In-app delete confirmation modal
  const [pendingDeletePost, setPendingDeletePost] = useState(null);
  const [pinningPostId, setPinningPostId] = useState(null);
  const [mediaUploadState, setMediaUploadState] = useState({
    inProgress: false,
    progress: 0,
    label: '',
    error: '',
  });
  const [unsavedUploadedPaths, setUnsavedUploadedPaths] = useState([]);

  const handleFeedPhotosUpload = async (fileList, setFormFn) => {
    const files = Array.from(fileList || []).filter(Boolean);
    if (files.length === 0 || mediaUploadState.inProgress) return;
    for (const file of files) {
      const errMsg = validateClientFile(file, 'FEED_IMAGE');
      if (errMsg) {
        setMediaUploadState({ inProgress: false, progress: 0, label: '', error: errMsg });
        showToast({ type: 'error', title: 'Invalid image', message: errMsg });
        return;
      }
    }
    setMediaUploadState({ inProgress: true, progress: 0, label: `Uploading ${files.length} image(s)…`, error: '' });
    try {
      const uploadedItems = [];
      for (let i = 0; i < files.length; i += 1) {
        const res = await uploadStorageFile('FEED_IMAGE', files[i], {
          onProgress: (pct) => {
            const overall = Math.round(((i + pct / 100) / files.length) * 100);
            setMediaUploadState((prev) => ({ ...prev, progress: overall }));
          },
        });
        uploadedItems.push({
          url: res.url,
          storagePath: res.storagePath,
          fileName: res.originalFileName || files[i].name,
          mimeType: res.mimeType || files[i].type,
          sizeBytes: res.sizeBytes ?? files[i].size,
        });
      }
      setUnsavedUploadedPaths((prev) => [...prev, ...uploadedItems.map((u) => u.storagePath).filter(Boolean)]);
      setFormFn((prev) => {
        const existing = Array.isArray(prev.photoAttachments) && prev.photoAttachments.length > 0
          ? prev.photoAttachments
          : prev.photoUrl
            ? [{ url: prev.photoUrl, storagePath: null, fileName: 'Post photo' }]
            : [];
        const nextPhotos = [...existing, ...uploadedItems];
        return {
          ...prev,
          photoAttachments: nextPhotos,
          photoUrl: nextPhotos[0]?.url || '',
        };
      });
      setMediaUploadState({ inProgress: false, progress: 100, label: '', error: '' });
    } catch (err) {
      const msg = err?.message || 'Unable to upload image(s).';
      setMediaUploadState({ inProgress: false, progress: 0, label: '', error: msg });
      showToast({ type: 'error', title: 'Image upload failed', message: msg });
    }
  };

  const handleFeedVideoUpload = async (file, setFormFn) => {
    if (!file || mediaUploadState.inProgress) return;
    const errMsg = validateClientFile(file, 'VIDEO');
    if (errMsg) {
      setMediaUploadState({ inProgress: false, progress: 0, label: '', error: errMsg });
      showToast({ type: 'error', title: 'Invalid video', message: errMsg });
      return;
    }
    setMediaUploadState({ inProgress: true, progress: 0, label: `Uploading ${file.name}…`, error: '' });
    try {
      const res = await uploadStorageFile('VIDEO', file, {
        onProgress: (pct) => setMediaUploadState((prev) => ({ ...prev, progress: pct })),
      });
      if (res.storagePath) {
        setUnsavedUploadedPaths((prev) => [...prev, res.storagePath]);
      }
      setFormFn((prev) => ({
        ...prev,
        videoUrl: res.url,
        videoAttachment: {
          url: res.url,
          storagePath: res.storagePath,
          fileName: res.originalFileName || file.name,
          mimeType: res.mimeType || file.type,
          sizeBytes: res.sizeBytes ?? file.size,
        },
      }));
      setMediaUploadState({ inProgress: false, progress: 100, label: '', error: '' });
    } catch (err) {
      const msg = err?.message || 'Unable to upload video.';
      setMediaUploadState({ inProgress: false, progress: 0, label: '', error: msg });
      showToast({ type: 'error', title: 'Video upload failed', message: msg });
    }
  };

  const handleRemoveFeedPhoto = (index, setFormFn) => {
    setFormFn((prev) => {
      const existing = Array.isArray(prev.photoAttachments) && prev.photoAttachments.length > 0
        ? prev.photoAttachments
        : prev.photoUrl
          ? [{ url: prev.photoUrl, storagePath: null, fileName: 'Post photo' }]
          : [];
      const removed = existing[index];
      if (removed?.storagePath && unsavedUploadedPaths.includes(removed.storagePath)) {
        void deleteStorageObject('vistara-public', removed.storagePath);
        setUnsavedUploadedPaths((paths) => paths.filter((p) => p !== removed.storagePath));
      }
      const nextPhotos = existing.filter((_, idx) => idx !== index);
      return {
        ...prev,
        photoAttachments: nextPhotos,
        photoUrl: nextPhotos[0]?.url || '',
      };
    });
  };

  const handleRemoveFeedVideo = (setFormFn) => {
    setFormFn((prev) => {
      const removedPath = prev.videoAttachment?.storagePath;
      if (removedPath && unsavedUploadedPaths.includes(removedPath)) {
        void deleteStorageObject('vistara-public', removedPath);
        setUnsavedUploadedPaths((paths) => paths.filter((p) => p !== removedPath));
      }
      return { ...prev, videoUrl: '', videoAttachment: null };
    });
  };

  useEffect(() => {
    if (isAdminSection) return;
    if (searchParams.get('compose') === '1') {
      if (isAlumni) {
        setPostModalMode('alumni');
        setEditingPostId(null);
        setPostForm(EMPTY_POST_FORM);
        setIsPostModalOpen(true);
      }
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('compose');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, isAlumni, isAdminSection, setSearchParams]);

  const refreshBackendFeed = useCallback(async () => {
    setFeedLoading(true);
    setFeedError('');
    try {
      const page = await feedService.getFeed({ page: 0, size: 100 });
      setBackendPosts(Array.isArray(page?.content) ? page.content : []);
    } catch (err) {
      setBackendPosts([]);
      setFeedError(err?.message || 'Unable to load the Campus Feed.');
    } finally {
      setFeedLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentUser) {
      refreshBackendFeed();
    }
  }, [currentUser, refreshBackendFeed]);

  // Aggregate and normalize shared feed items
  const allFeedItems = useMemo(() => {
    const backendItems = (backendPosts || []).map((post) => {
      const attachments = Array.isArray(post.attachments) ? post.attachments : [];
      const photo = attachments.find((a) => a.attachmentType === 'PHOTO');
      const video = attachments.find((a) => a.attachmentType === 'VIDEO');
      const file = attachments.find((a) => a.attachmentType === 'FILE');
      const postType = String(post.postType || '').toUpperCase();
      const isAnnouncement = postType === FEED_POST_TYPES.ADMIN_ANNOUNCEMENT;
      const isCommunity = postType === FEED_POST_TYPES.COMMUNITY_POST;
      const feedType = isAnnouncement ? 'announcement' : isCommunity ? 'community' : 'alumni';

      const photoAttachments = attachments
        .filter((a) => a.attachmentType === 'PHOTO')
        .map((a) => ({
          url: a.url || '',
          storagePath: a.storagePath || null,
          fileName: a.fileName || 'Post photo',
          mimeType: a.mimeType || null,
          sizeBytes: a.sizeBytes ?? null,
        }));
      const photoUrls = photoAttachments.map((p) => p.url).filter(Boolean);
      const videoObj = attachments.find((a) => a.attachmentType === 'VIDEO') || null;
      const videoAttachment = videoObj
        ? {
            url: videoObj.url || '',
            storagePath: videoObj.storagePath || null,
            fileName: videoObj.fileName || 'Post video',
            mimeType: videoObj.mimeType || null,
            sizeBytes: videoObj.sizeBytes ?? null,
          }
        : null;

      return {
        id: `feed-${postType.toLowerCase()}-${post.id}`,
        originalId: post.id,
        postType,
        authorId: post.authorUserId,
        authorAvatar: post.authorAvatarUrl || '',
        author: isCommunity
          ? (post.communityName || 'Campus Community')
          : isAnnouncement
            ? 'Vistara Administration'
            : (post.authorName || 'Alumni Mentor'),
        authorRole: isCommunity
          ? `${post.category || 'Campus'} Community`
          : (post.authorRoleLabel || (isAnnouncement ? 'Campus Administration' : 'Alumni')),
        communityId: post.communityId || '',
        communityLogo: '🏛️',
        feedType,
        badgeLabel: isAnnouncement ? 'Official Announcement' : isCommunity ? 'Community Post' : 'Alumni Post',
        title: post.title,
        summary: post.content,
        date: post.createdAt || '',
        createdTimestamp: post.createdAt || '',
        primaryTag: post.category || (isAnnouncement ? 'Official' : isCommunity ? 'Community' : 'Mentorship'),
        postTags: Array.isArray(post.tags) ? post.tags : [],
        tags: isAnnouncement
          ? (Array.isArray(post.targetBranches) ? post.targetBranches : [])
          : (Array.isArray(post.tags) ? post.tags : []),
        schedule: post.scheduleLabel || '',
        linkUrl: post.linkUrl || '',
        photoUrl: photoUrls[0] || photo?.url || '',
        photoUrls,
        photoAttachments,
        videoUrl: videoAttachment?.url || video?.url || '',
        videoAttachment,
        fileAttachment: file ? { name: file.fileName, size: file.sizeBytes ? `${file.sizeBytes} bytes` : '', url: file.url } : null,
        targetAudience: post.targetAudience || null,
        targetBranches: Array.isArray(post.targetBranches) ? post.targetBranches : [],
        likesCount: Number(post.likesCount || 0),
        likedBy: post.likedByMe ? [currentUser?.id] : [],
        commentsCount: Number(post.commentsCount || 0),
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
        rawRecord: {
          ...post,
          postType,
          canEdit: post.canEdit,
          canDelete: post.canDelete,
          canPin: post.canPin,
        },
        targetUrl: isAnnouncement ? '' : isCommunity ? `/communities/${post.communityId || ''}` : isAdmin ? '' : `/alumni/${post.authorUserId}`,
      };
    });

    return sortSharedFeedItems(backendItems);
  }, [backendPosts, currentUser, isAdmin]);

  const availableAlumniTags = useMemo(() => {
    const seen = new Set();
    const collected = [];
    const pushTag = (raw) => {
      const t = String(raw || '').trim();
      if (!t || t.toLowerCase() === 'alumni') return;
      const key = t.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        collected.push(t);
      }
    };
    ALUMNI_POST_TAGS.forEach(pushTag);
    (backendPosts || []).forEach((post) => {
      if (String(post.postType || '').toUpperCase() !== FEED_POST_TYPES.ALUMNI_POST) return;
      if (Array.isArray(post.tags)) {
        post.tags.forEach(pushTag);
      }
      if (post.category) pushTag(post.category);
    });
    return collected;
  }, [backendPosts]);

  // Filtered by active tab, tag dropdown, and search query (preserves sort order!)
  const filteredFeed = useMemo(() => {
    let items = allFeedItems;

    if (effectiveTab === 'announcement') {
      items = items.filter((item) => item.feedType === 'announcement');
    } else if (effectiveTab === 'alumni') {
      items = items.filter((item) => item.feedType === 'alumni');
    } else if (effectiveTab === 'communities') {
      items = items.filter((item) => item.feedType === 'community');
    }

    if (selectedPostTag !== 'All') {
      const targetTag = selectedPostTag.toLowerCase();
      items = items.filter(
        (item) =>
          item.feedType === 'alumni' &&
          [...(item.postTags || []), item.primaryTag, ...(item.tags || [])].some(
            (t) => String(t).toLowerCase() === targetTag
          )
      );
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;

    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q) ||
        item.primaryTag.toLowerCase().includes(q) ||
        item.tags.some((t) => String(t).toLowerCase().includes(q)) ||
        (item.postTags || []).some((t) => String(t).toLowerCase().includes(q))
    );
  }, [allFeedItems, effectiveTab, selectedPostTag, searchQuery]);

  const pinnedFeedItems = useMemo(
    () => filteredFeed.filter((item) => item.isPinned),
    [filteredFeed]
  );
  const regularFeedItems = useMemo(
    () => filteredFeed.filter((item) => !item.isPinned),
    [filteredFeed]
  );

  const handleLikeUpdate = async (updateId) => {
    try {
      await feedService.toggleLike(updateId);
      await refreshBackendFeed();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Unable to update like',
        message: err?.message || 'Please try again.',
      });
    }
  };

  const handleUpvoteQuestion = (questionId) => {
    if (upvotedQuestions.has(questionId)) return;
    upvoteQuestion(questionId);
    setUpvotedQuestions((prev) => new Set(prev).add(questionId));
  };

  const handleOpenCreateAlumniModal = () => {
    setPostModalMode('alumni');
    setEditingPostId(null);
    setPostForm(EMPTY_POST_FORM);
    setIsPostModalOpen(true);
  };

  const handleOpenCreateAdminModal = () => {
    setPostModalMode('admin');
    setEditingPostId(null);
    setPostForm(EMPTY_POST_FORM);
    setIsPostModalOpen(true);
  };

  const handleOpenEditPostModal = (item) => {
    if (item.postType === FEED_POST_TYPES.COMMUNITY_POST) {
      handleOpenEditCommunityModal(item);
      return;
    }

    const isOfficialEdit = item.postType === FEED_POST_TYPES.ADMIN_ANNOUNCEMENT;
    setPostModalMode(isOfficialEdit ? 'admin' : 'alumni');
    setEditingPostId(item.originalId);
    setPostForm({
      ...EMPTY_POST_FORM,
      title: item.title || '',
      category: item.primaryTag || 'Mentorship',
      tags: Array.isArray(item.postTags) ? item.postTags : [],
      content: item.summary || '',
      linkUrl: item.linkUrl || '',
      schedule: item.schedule || '',
      photoUrl: item.photoUrl || '',
      photoAttachments: Array.isArray(item.photoAttachments)
        ? item.photoAttachments
        : item.photoUrl
          ? [{ url: item.photoUrl, storagePath: null, fileName: 'Post photo' }]
          : [],
      videoUrl: item.videoUrl || '',
      videoAttachment: item.videoAttachment || (item.videoUrl ? { url: item.videoUrl, storagePath: null, fileName: 'Post video' } : null),
      fileAttachment: item.fileAttachment || null,
      targetAudience: normalizeTargetAudience(item.targetAudience),
      targetBranches: normalizeTargetBranches(item.targetBranches),
      isPinned: Boolean(item.isPinned),
    });
    setIsPostModalOpen(true);
  };

  const handleToggleAllBranches = (checked) => {
    setPostForm((prev) => ({
      ...prev,
      targetBranches: checked ? ['ALL'] : [CAMPUS_BRANCHES[0]?.code || 'CS&E'],
    }));
  };

  const handleToggleSpecificBranch = (code) => {
    setPostForm((prev) => {
      const current = prev.targetBranches.includes('ALL') ? [] : prev.targetBranches;
      const exists = current.includes(code);
      const next = exists ? current.filter((c) => c !== code) : [...current, code];
      const attachments = Array.isArray(post.attachments) ? post.attachments : [];
      const photoAttachments = attachments
        .filter((a) => a.attachmentType === 'PHOTO')
        .map((a) => ({
          url: a.url || '',
          storagePath: a.storagePath || null,
          fileName: a.fileName || 'Post photo',
          mimeType: a.mimeType || null,
          sizeBytes: a.sizeBytes ?? null,
        }));
      const photoUrls = photoAttachments.map((p) => p.url).filter(Boolean);
      const videoObj = attachments.find((a) => a.attachmentType === 'VIDEO') || null;
      const videoAttachment = videoObj
        ? {
            url: videoObj.url || '',
            storagePath: videoObj.storagePath || null,
            fileName: videoObj.fileName || 'Post video',
            mimeType: videoObj.mimeType || null,
            sizeBytes: videoObj.sizeBytes ?? null,
          }
        : null;

      return {
        ...prev,
        targetBranches: next.length === 0 ? ['ALL'] : next,
      };
    });
  };

  const handlePublishPost = async (e) => {
    e.preventDefault();

    if (postModalMode === 'admin') {
      const validation = validateOfficialAnnouncementForm(postForm);
      if (Object.keys(validation).length > 0) {
        showToast({
          type: 'error',
          title: 'Incomplete Announcement',
          message: Object.values(validation)[0],
        });
        return;
      }

      try {
        const payload = {
          title: postForm.title,
          content: postForm.content,
          schedule: postForm.schedule,
          linkUrl: postForm.linkUrl,
          photoUrl: postForm.photoUrl,
          photoAttachments: postForm.photoAttachments,
          videoUrl: postForm.videoUrl,
          videoAttachment: postForm.videoAttachment,
          fileAttachment: postForm.fileAttachment,
          targetAudience: postForm.targetAudience,
          targetBranches: postForm.targetBranches,
          ...(editingPostId ? {} : { isPinned: Boolean(postForm.isPinned) }),
          category: postForm.category,
          tags: postForm.tags,
        };

        if (editingPostId) {
          await feedService.updatePost(editingPostId, payload);
          showToast({
            type: 'success',
            title: 'Announcement Updated',
            message: 'Your official announcement changes are live for the selected audience.',
          });
        } else {
          await feedService.createAnnouncement(payload);
          showToast({
            type: 'success',
            title: 'Announcement Published!',
            message: `Published to ${formatAnnouncementAudienceSummary(
              postForm.targetAudience,
              postForm.targetBranches
            )}.`,
          });
        }

        await refreshBackendFeed();
        setUnsavedUploadedPaths([]);
        setMediaUploadState({ inProgress: false, progress: 0, label: '', error: '' });
        setEditingPostId(null);
        setPostForm(EMPTY_POST_FORM);
        setIsPostModalOpen(false);
      } catch (err) {
        for (const p of unsavedUploadedPaths) {
          void deleteStorageObject('vistara-public', p);
        }
        setUnsavedUploadedPaths([]);
        showToast({
          type: 'error',
          title: 'Action Blocked',
          message: err?.message || 'Unable to save official announcement.',
        });
      }
      return;
    }

    if (!postForm.title.trim() || !postForm.content.trim()) {
      showToast({
        type: 'error',
        title: 'Incomplete Post',
        message: 'Please provide both a title and message content.',
      });
      return;
    }

    try {
      const payload = {
        title: postForm.title,
        category: postForm.tags[0] || postForm.category || 'Alumni Post',
        tags: postForm.tags,
        content: postForm.content,
        linkUrl: postForm.linkUrl,
        schedule: postForm.schedule,
        photoUrl: postForm.photoUrl,
        photoAttachments: postForm.photoAttachments,
        videoUrl: postForm.videoUrl,
        videoAttachment: postForm.videoAttachment,
        fileAttachment: postForm.fileAttachment,
        ...(editingPostId ? {} : { isPinned: Boolean(postForm.isPinned) }),
      };

      if (editingPostId) {
        await feedService.updatePost(editingPostId, payload);
        showToast({
          type: 'success',
          title: 'Post Updated',
          message: 'Your alumni post changes are live on the Campus Feed.',
        });
      } else {
        await feedService.createAlumniPost(payload);
        showToast({
          type: 'success',
          title: 'Post Published!',
          message: 'Your post is now live on the Campus Feed.',
        });
      }

      await refreshBackendFeed();
      setUnsavedUploadedPaths([]);
      setMediaUploadState({ inProgress: false, progress: 0, label: '', error: '' });
      setEditingPostId(null);
      setPostForm(EMPTY_POST_FORM);
      setIsPostModalOpen(false);
    } catch (err) {
      for (const p of unsavedUploadedPaths) {
        void deleteStorageObject('vistara-public', p);
      }
      setUnsavedUploadedPaths([]);
      showToast({
        type: 'error',
        title: 'Action Blocked',
        message: err?.message || 'Unable to save alumni post.',
      });
    }
  };

  const handleOpenCreateCommunityModal = () => {
    const firstCommunity = manageableCommunities[0];
    setEditingCommunityPostId(null);
    setCommunityPostForm({
      ...EMPTY_COMMUNITY_POST_FORM,
      communityId: firstCommunity?.id || '',
      category: firstCommunity?.category || 'Engineering',
    });
    setIsCommunityModalOpen(true);
  };

  const handleOpenEditCommunityModal = (item) => {
    setEditingCommunityPostId(item.originalId);
    setCommunityPostForm({
      communityId: item.communityId || manageableCommunities[0]?.id || '',
      title: item.title || '',
      category: item.primaryTag || '',
      content: item.summary || '',
      schedule: item.schedule || '',
      linkUrl: item.linkUrl || '',
      photoUrl: item.photoUrl || '',
      photoAttachments: Array.isArray(item.photoAttachments)
        ? item.photoAttachments
        : item.photoUrl
          ? [{ url: item.photoUrl, storagePath: null, fileName: 'Post photo' }]
          : [],
      videoUrl: item.videoUrl || '',
      videoAttachment: item.videoAttachment || (item.videoUrl ? { url: item.videoUrl, storagePath: null, fileName: 'Post video' } : null),
      fileAttachment: item.fileAttachment || null,
      isPinned: Boolean(item.isPinned),
    });
    setIsCommunityModalOpen(true);
  };

  const handleSaveCommunityPost = async (e) => {
    e.preventDefault();
    if (
      !communityPostForm.communityId ||
      !communityPostForm.title.trim() ||
      !communityPostForm.content.trim()
    ) {
      showToast({
        type: 'error',
        title: 'Incomplete Community Post',
        message: 'Select a community and provide both a title and post content.',
      });
      return;
    }

    const selectedComm = manageableCommunities.find((c) => c.id === communityPostForm.communityId);
    try {
      const payload = {
        communityId: communityPostForm.communityId,
        communityName: selectedComm?.name || 'Campus Community',
        category: communityPostForm.category || selectedComm?.category || 'Community',
        title: communityPostForm.title,
        content: communityPostForm.content,
        schedule: communityPostForm.schedule,
        linkUrl: communityPostForm.linkUrl,
        photoUrl: communityPostForm.photoUrl,
        photoAttachments: communityPostForm.photoAttachments,
        videoUrl: communityPostForm.videoUrl,
        videoAttachment: communityPostForm.videoAttachment,
        fileAttachment: communityPostForm.fileAttachment,
        ...(editingCommunityPostId ? {} : { isPinned: Boolean(communityPostForm.isPinned) }),
      };

      if (editingCommunityPostId) {
        await feedService.updatePost(editingCommunityPostId, payload);
        showToast({
          type: 'success',
          title: 'Community Post Updated',
          message: `"${communityPostForm.title.trim()}" has been updated for ${
            selectedComm?.name || 'your community'
          }.`,
        });
      } else {
        await feedService.createCommunityPost(payload);
        showToast({
          type: 'success',
          title: 'Community Post Published',
          message: `Published as ${selectedComm?.name || 'Community'} on the shared feed.`,
        });
      }

      await refreshBackendFeed();
      setEditingCommunityPostId(null);
      setCommunityPostForm(EMPTY_COMMUNITY_POST_FORM);
      setIsCommunityModalOpen(false);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Publishing Blocked',
        message: err?.message || 'Unable to publish community post.',
      });
    }
  };

  const handleTogglePin = async (item) => {
    if (pinningPostId === item.originalId) return;
    setPinningPostId(item.originalId);
    try {
      const updated = await feedService.togglePin(item.originalId);
      await refreshBackendFeed();
      showToast({
        type: 'success',
        title: updated.pinned ? 'Post Pinned' : 'Post Unpinned',
        message: updated.pinned
          ? `"${item.title}" is now pinned near the top of the feed.`
          : `"${item.title}" has been unpinned.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Cannot Update Pin',
        message: err?.message || 'You are not authorized to pin this post.',
      });
    } finally {
      setPinningPostId(null);
    }
  };

  const handleConfirmDeletePost = async () => {
    if (!pendingDeletePost) return;
    try {
      await feedService.deletePost(pendingDeletePost.originalId);
      await refreshBackendFeed();
      showToast({
        type: 'info',
        title: 'Post Deleted',
        message: `"${pendingDeletePost.title}" was removed from the feed.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Delete Failed',
        message: err?.message || 'Unable to delete this post.',
      });
    } finally {
      setPendingDeletePost(null);
    }
  };

  const allBranchesSelected = postForm.targetBranches.includes('ALL');

  const feedBody = (
    <>
      <div className="feed-header-wrapper">
        <div className="page-header">
          <span className="feed-live-indicator">
            <span className="live-dot" aria-hidden="true"></span> Live Activity
          </span>
          <h2 id="campus-feed-heading" className="page-title">
            Campus Feed &amp; Official Announcements
          </h2>
          <p className="page-subtitle">
            {isAdminSection
              ? 'View official campus announcements, alumni mentorship posts, and community updates in the shared feed layout.'
              : 'Explore official campus announcements, alumni mentorship posts, and community updates.'}
          </p>
        </div>

        {(isAdmin || isAlumni || manageableCommunities.length > 0) && (
          <div className="feed-actions-group">
            {isAdmin && (
              <button
                type="button"
                className="btn btn-primary btn-sm btn-alumni-post"
                onClick={handleOpenCreateAdminModal}
              >
                + New Announcement
              </button>
            )}
            {isAlumni && (
              <button
                type="button"
                className="btn btn-primary btn-sm btn-alumni-post"
                onClick={handleOpenCreateAlumniModal}
              >
                + New Alumni Post
              </button>
            )}
            {manageableCommunities.length > 0 && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleOpenCreateCommunityModal}
              >
                + Post as Community
              </button>
            )}
          </div>
        )}
      </div>

      {/* Feed Filter Bar: Tabs & Search */}
      <div className="feed-filter-bar">
        <div className="feed-tabs" role="tablist" aria-label="Filter campus feed">
          <button
            type="button"
            role="tab"
            aria-selected={effectiveTab === 'all'}
            className={`feed-tab-btn ${effectiveTab === 'all' ? 'active' : ''}`}
            onClick={() => setActiveTab('all')}
          >
            All Feed <span className="tab-badge">{allFeedItems.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={effectiveTab === 'announcement'}
            className={`feed-tab-btn ${effectiveTab === 'announcement' ? 'active' : ''}`}
            onClick={() => setActiveTab('announcement')}
          >
            📣 Official{' '}
            <span className="tab-badge">
              {allFeedItems.filter((i) => i.feedType === 'announcement').length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={effectiveTab === 'alumni'}
            className={`feed-tab-btn ${effectiveTab === 'alumni' ? 'active' : ''}`}
            onClick={() => setActiveTab('alumni')}
          >
            🎓 Alumni Posts{' '}
            <span className="tab-badge">
              {allFeedItems.filter((i) => i.feedType === 'alumni').length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={effectiveTab === 'communities'}
            className={`feed-tab-btn ${effectiveTab === 'communities' ? 'active' : ''}`}
            onClick={() => setActiveTab('communities')}
          >
            🏛️ Community Posts{' '}
            <span className="tab-badge">
              {allFeedItems.filter((i) => i.feedType === 'community').length}
            </span>
          </button>
        </div>

        <div className="feed-controls-right">
          <div className="feed-tag-select-wrap">
            <label htmlFor="feed-tag-filter" className="sr-only">
              Filter feed by post tag
            </label>
            <select
              id="feed-tag-filter"
              className="form-select feed-tag-select"
              aria-label="Filter alumni posts by tag"
              value={selectedPostTag}
              onChange={(e) => {
                const nextTag = e.target.value;
                setSelectedPostTag(nextTag);
                if (nextTag !== 'All' && effectiveTab !== 'all' && effectiveTab !== 'alumni') {
                  setActiveTab('alumni');
                }
              }}
            >
              <option value="All">All Post Tags</option>
              {availableAlumniTags.map((tag) => (
                <option key={tag} value={tag}>
                  {tag} Only
                </option>
              ))}
            </select>
          </div>

          <div className="feed-search-wrap">
            <label htmlFor="feed-search-input" className="sr-only">
              Search feed
            </label>
            <input
              id="feed-search-input"
              type="search"
              className="form-input feed-search-input"
              placeholder="Filter by keyword, tech, or author..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Feed Cards List */}
      {feedLoading ? (
        <div className="card feed-empty-card" role="status">
          <h3>Loading Campus Feed...</h3>
        </div>
      ) : feedError ? (
        <div className="card feed-empty-card" role="alert">
          <h3>Unable to load the Campus Feed</h3>
          <p className="card-muted">{feedError}</p>
          <button type="button" className="btn btn-outline btn-sm" onClick={refreshBackendFeed}>
            Retry
          </button>
        </div>
      ) : filteredFeed.length === 0 ? (
        <div className="card feed-empty-card">
          <h3>No updates match your filter</h3>
          <p className="card-muted">Try adjusting your search terms or clearing the filter.</p>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setActiveTab('all');
              setSelectedPostTag('All');
              setSearchQuery('');
            }}
          >
            Reset Feed
          </button>
        </div>
      ) : (
        <>
          {(() => {
            const renderFeedCard = (item) => {
              const isCommunityLiked =
                item.feedType === 'community' &&
                Array.isArray(item.likedBy) &&
                item.likedBy.includes(currentUser?.id || 'guest');
              const canPinThis = Boolean(item.rawRecord?.canPin);
              const canEditThis = Boolean(item.rawRecord?.canEdit);
              const canDeleteThis = Boolean(item.rawRecord?.canDelete);

              return (
                <article
                  key={item.id}
                  className={`card feed-card feed-card-${item.feedType} ${
                    item.isPinned ? 'feed-card-pinned' : ''
                  } card-interactive`}
                >
                  {/* Card Top / Author Row */}
                  <div className="feed-card-header">
                    <div className="feed-author-meta">
                      {item.authorAvatar ? (
                        <img
                          src={item.authorAvatar}
                          alt={`${item.author} portrait`}
                          width="40"
                          height="40"
                          loading="lazy"
                          className="feed-author-avatar"
                        />
                      ) : item.feedType === 'community' && item.communityLogo ? (
                        <div className="feed-avatar-pill feed-avatar-community" aria-hidden="true">
                          <span className="feed-community-logo-code">{item.communityLogo}</span>
                        </div>
                      ) : (
                        <div className={`feed-avatar-pill feed-avatar-${item.feedType}`} aria-hidden="true">
                          {item.feedType === 'announcement' && '📣'}
                          {item.feedType === 'project' && '🚀'}
                          {item.feedType === 'community' && '🏛️'}
                          {item.feedType === 'post' && '💬'}
                          {item.feedType === 'alumni' && '🎓'}
                        </div>
                      )}
                      <div className="feed-author-text">
                        <div className="feed-author-name">{item.author}</div>
                        <div className="feed-author-role">{item.authorRole}</div>
                      </div>
                    </div>
                    <div className="feed-header-right">
                      <div className="feed-badge-stack">
                        {item.isPinned && (
                          <span
                            className={`tag feed-pin-pill ${item.pinnedByAdmin ? 'is-admin-pin' : ''}`}
                            title={
                              item.pinnedByAdmin
                                ? 'Pinned by Admin'
                                : item.pinnedBy
                                  ? `Pinned by ${item.pinnedBy}`
                                  : 'Pinned post'
                            }
                          >
                            {item.pinnedByAdmin ? '📌 Pinned by Admin' : '📌 Pinned'}
                          </span>
                        )}
                        <span className={`tag feed-type-tag feed-type-${item.feedType}`}>
                          {item.badgeLabel}
                        </span>
                      </div>
                      <time className="feed-date" dateTime={item.date || undefined}>
                        {formatDateTime(item.date)}
                      </time>
                    </div>
                  </div>

                  {/* Card Content */}
                  <div className="feed-card-body">
                    <h3 className="feed-item-title">
                      {item.targetUrl && item.targetUrl !== '/' ? (
                        <Link to={item.targetUrl}>{item.title}</Link>
                      ) : (
                        <span>{item.title}</span>
                      )}
                    </h3>
                    <p className="feed-item-summary">{item.summary}</p>
                    {item.feedType === 'alumni' && <PostHashtags tags={item.postTags} />}

                    {/* Official Announcement or Community / Alumni Media Attachments */}
                    {(item.feedType === 'announcement' ||
                      item.feedType === 'alumni' ||
                      item.feedType === 'community') &&
                      (item.photoUrls?.length > 0 || item.photoUrl) && (
                        <div className="post-media-photo-wrap" style={{ display: 'grid', gap: '0.5rem', gridTemplateColumns: (item.photoUrls?.length || 1) > 1 ? 'repeat(auto-fit, minmax(180px, 1fr))' : '1fr' }}>
                          {(item.photoUrls?.length > 0 ? item.photoUrls : [item.photoUrl]).map((src, idx) => (
                            <img
                              key={`${item.id}-photo-${idx}`}
                              src={src}
                              alt={`Post attachment ${idx + 1}`}
                              className="post-media-photo"
                              loading="lazy"
                            />
                          ))}
                        </div>
                      )}

                    {(item.feedType === 'announcement' ||
                      item.feedType === 'alumni' ||
                      item.feedType === 'community') &&
                      item.videoUrl && (
                        <div className="post-media-video-wrap">
                          <video
                            src={item.videoUrl}
                            controls
                            className="post-media-video"
                            preload="metadata"
                          />
                        </div>
                      )}

                    {(item.feedType === 'announcement' ||
                      item.feedType === 'alumni' ||
                      item.feedType === 'community') &&
                      item.fileAttachment && (
                        <div className="post-file-attachment-card">
                          <div className="file-info">
                            <span className="file-icon" aria-hidden="true">📄</span>
                            <div>
                              <span className="file-name">{item.fileAttachment.name}</span>
                              {item.fileAttachment.size && (
                                <span className="file-size"> ({item.fileAttachment.size})</span>
                              )}
                            </div>
                          </div>
                          {item.fileAttachment.url && (
                            <a
                              href={item.fileAttachment.url}
                              download={item.fileAttachment.name}
                              className="btn btn-outline btn-sm file-download-btn"
                            >
                              Download File 📥
                            </a>
                          )}
                        </div>
                      )}

                    {/* Project Specific Preview Thumbnail */}
                    {item.feedType === 'project' && item.thumbnail && (
                      <div className="feed-project-preview">
                        <img
                          src={item.thumbnail}
                          alt={`${item.title} preview screenshot`}
                          width="640"
                          height="360"
                          loading="lazy"
                          className="feed-project-thumb"
                        />
                      </div>
                    )}

                    {/* Project Specific Demo Video */}
                    {item.feedType === 'project' && item.videoUrl && (
                      <ProjectVideoPlayer
                        videoUrl={item.videoUrl}
                        title={`${item.title} demo video`}
                        compact
                      />
                    )}

                    {/* Announcement Schedule Banner */}
                    {item.feedType === 'announcement' && item.schedule && (
                      <div className="feed-schedule-badge">
                        <span aria-hidden="true">🗓️</span>
                        <span>{item.schedule}</span>
                      </div>
                    )}

                    {/* Community Schedule Banner */}
                    {item.feedType === 'community' && item.schedule && (
                      <div className="feed-schedule-badge">
                        <span aria-hidden="true">🗓️</span>
                        <span>{item.schedule}</span>
                      </div>
                    )}

                    {/* Alumni Schedule / Session Info */}
                    {item.feedType === 'alumni' && item.schedule && (
                      <div className="feed-schedule-badge feed-schedule-alumni">
                        <span aria-hidden="true">🗓️</span>
                        <span>Session / Timing: {item.schedule}</span>
                      </div>
                    )}

                    {/* Alumni Project Support Badges */}
                    {item.feedType === 'project' && item.alumniSupport?.length > 0 && (
                      <ProjectAlumniSupport
                        project={{
                          id: item.originalId,
                          title: item.title,
                          ownerId: item.ownerId,
                          alumniSupport: item.alumniSupport,
                        }}
                        compact
                        showJoinControls={false}
                      />
                    )}
                  </div>

                  {/* Owner / Authorized Manager / Admin Actions */}
                  {(canPinThis || canEditThis || canDeleteThis) && (
                    <div className="feed-owner-actions">
                      {canPinThis && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={pinningPostId === item.originalId}
                          onClick={() => handleTogglePin(item)}
                        >
                          {pinningPostId === item.originalId
                            ? 'Updating...'
                            : item.isPinned
                              ? 'Unpin Post'
                              : '📌 Pin Post'}
                        </button>
                      )}
                      {canEditThis && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => handleOpenEditPostModal(item)}
                        >
                          Edit
                        </button>
                      )}
                      {canDeleteThis && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => setPendingDeletePost(item)}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  )}

                  {/* Card Footer: Tags & Actions */}
                  <div className="feed-card-footer">
                    <div className="feed-tags-list">
                      <span className="tag feed-primary-tag">
                        {item.feedType === 'project' ? `Domain: ${item.primaryTag}` : item.primaryTag}
                      </span>
                      {item.tags.slice(0, 4).map((tag) => (
                        <span key={tag} className="tag tag-sm">
                          {tag}
                        </span>
                      ))}
                    </div>

                    <div className="feed-card-actions">
                      {item.feedType === 'announcement' && item.linkUrl && (
                        <a
                          href={item.linkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-outline btn-sm"
                        >
                          Resource ↗
                        </a>
                      )}

                      {item.feedType === 'project' && (
                        <>
                          <ProjectLikeButton
                            project={{
                              id: item.originalId,
                              likesCount: item.likesCount,
                              likedBy: item.likedBy,
                            }}
                          />
                          {item.githubUrl && <CopyButton text={item.githubUrl} label="Copy Repo" />}
                          <Link to={item.targetUrl} className="btn btn-outline btn-sm">
                            View Project →
                          </Link>
                        </>
                      )}

                      {item.feedType === 'community' && (
                        <>
                          {!isAdmin && (
                            <button
                              type="button"
                              className={`btn btn-sm ${isCommunityLiked ? 'btn-primary' : 'btn-outline'}`}
                              onClick={() => handleLikeUpdate(item.originalId)}
                              aria-label={`Like update. Currently ${item.likesCount} likes.`}
                            >
                              👍 {item.likesCount}
                            </button>
                          )}
                          {item.linkUrl && (
                            <a
                              href={item.linkUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-outline btn-sm"
                            >
                              Resource ↗
                            </a>
                          )}
                          {!isAlumni && !isAdmin && item.communityId && (
                            <Link
                              to={`/communities/${item.communityId}`}
                              className="btn btn-outline btn-sm"
                            >
                              Community Page →
                            </Link>
                          )}
                        </>
                      )}

                      {item.feedType === 'post' && (
                        <>
                          <button
                            type="button"
                            className={`btn btn-sm ${
                              upvotedQuestions.has(item.originalId) ? 'btn-primary' : 'btn-outline'
                            }`}
                            onClick={() => handleUpvoteQuestion(item.originalId)}
                            aria-label={`Upvote question. Currently ${item.upvotes} upvotes.`}
                          >
                            ▲ {item.upvotes} Upvotes
                          </button>
                          <Link to="/questions" className="btn btn-outline btn-sm">
                            {item.answersCount > 0
                              ? `${item.answersCount} Answers →`
                              : 'Answer Post →'}
                          </Link>
                        </>
                      )}

                      {item.feedType === 'alumni' && (
                        <>
                          {item.linkUrl && (
                            <a
                              href={item.linkUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-outline btn-sm"
                            >
                              Resource ↗
                            </a>
                          )}
                          {!isAdmin && item.targetUrl && (
                            <Link to={item.targetUrl} className="btn btn-outline btn-sm">
                              Alumni Profile →
                            </Link>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {item.feedType === 'alumni' && (
                    <AlumniPostInteractions post={item} onChange={refreshBackendFeed} />
                  )}
                </article>
              );
            };

            return (
              <>
                {pinnedFeedItems.length > 0 && (
                  <section className="feed-pinned-section" aria-labelledby="feed-pinned-heading">
                    <div className="feed-section-header">
                      <h3 id="feed-pinned-heading" className="feed-section-title">
                        📌 Pinned Posts
                      </h3>
                      <span className="feed-section-count">{pinnedFeedItems.length}</span>
                    </div>
                    <div className="feed-grid">{pinnedFeedItems.map(renderFeedCard)}</div>
                  </section>
                )}

                {regularFeedItems.length > 0 && (
                  <div className="feed-grid">{regularFeedItems.map(renderFeedCard)}</div>
                )}
              </>
            );
          })()}
        </>
      )}
    </>
  );

  return (
    <>
      {isAdminSection ? (
        <section
          className="campus-feed-section campus-feed-section--embedded"
          aria-labelledby="campus-feed-heading"
        >
          {feedBody}
        </section>
      ) : (
        <section className="page-section campus-feed-section" aria-labelledby="campus-feed-heading">
          <div className="container">{feedBody}</div>
        </section>
      )}

      {/* Unified Feed Post Modal (Create & Edit for Alumni Posts and Admin Official Announcements) */}
      {isPostModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-feed-post-title"
        >
          <div className="modal-content card">
            <div className="modal-header">
              <h3 id="modal-feed-post-title">
                {postModalMode === 'admin'
                  ? editingPostId
                    ? 'Edit Official Announcement'
                    : 'Publish Official Announcement'
                  : editingPostId
                  ? 'Edit Alumni Post'
                  : 'Publish Alumni Post'}
              </h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => {
                  setIsPostModalOpen(false);
                  setEditingPostId(null);
                }}
                aria-label="Close modal"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handlePublishPost} className="modal-form">
              <div className="form-group">
                <label htmlFor="feed-post-title" className="form-label">
                  Post Title *
                </label>
                <input
                  id="feed-post-title"
                  type="text"
                  className="form-input"
                  required
                  placeholder={
                    postModalMode === 'admin'
                      ? 'e.g. Placement Drive Registration or Exam Schedule'
                      : 'e.g. System Design AMA or Intern Referrals'
                  }
                  value={postForm.title}
                  onChange={(e) => setPostForm({ ...postForm, title: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label htmlFor="feed-post-time" className="form-label">
                  Session / Date (Optional)
                </label>
                <input
                  id="feed-post-time"
                  type="text"
                  className="form-input"
                  placeholder={
                    postModalMode === 'admin'
                      ? 'e.g. Tuesday · 10:00 AM · Main Auditorium'
                      : 'e.g. Saturday · 6:00 PM'
                  }
                  value={postForm.schedule}
                  onChange={(e) => setPostForm({ ...postForm, schedule: e.target.value })}
                />
              </div>

              {postModalMode === 'alumni' && (
                <AlumniPostTagPicker
                  selectedTags={postForm.tags}
                  onChange={(nextTags) => setPostForm((prev) => ({ ...prev, tags: nextTags }))}
                />
              )}

              {postModalMode === 'admin' && (
                <>
                  <div className="form-group">
                    <label htmlFor="feed-post-audience" className="form-label">
                      Target Audience *
                    </label>
                    <select
                      id="feed-post-audience"
                      className="form-select"
                      value={postForm.targetAudience}
                      onChange={(e) =>
                        setPostForm({ ...postForm, targetAudience: e.target.value })
                      }
                    >
                      <option value={ANNOUNCEMENT_AUDIENCES.BOTH}>
                        {ANNOUNCEMENT_AUDIENCE_LABELS.BOTH}
                      </option>
                      <option value={ANNOUNCEMENT_AUDIENCES.STUDENTS}>
                        {ANNOUNCEMENT_AUDIENCE_LABELS.STUDENTS}
                      </option>
                      <option value={ANNOUNCEMENT_AUDIENCES.ALUMNI}>
                        {ANNOUNCEMENT_AUDIENCE_LABELS.ALUMNI}
                      </option>
                    </select>
                  </div>

                  <div className="form-group">
                    <div className="feed-branch-targeting-head">
                      <label className="form-label" style={{ margin: 0 }}>
                        Target Branches ({CAMPUS_BRANCHES.length} Campus Branches) *
                      </label>
                      <label className="feed-branch-all-toggle">
                        <input
                          type="checkbox"
                          checked={allBranchesSelected}
                          onChange={(e) => handleToggleAllBranches(e.target.checked)}
                        />
                        <span>All Branches</span>
                      </label>
                    </div>

                    <div
                      className={`feed-branch-grid ${allBranchesSelected ? 'is-all-selected' : ''}`}
                    >
                      {CAMPUS_BRANCHES.map((branch) => {
                        const isSelected =
                          !allBranchesSelected && postForm.targetBranches.includes(branch.code);
                        return (
                          <label
                            key={branch.code}
                            className={`feed-branch-option ${isSelected ? 'is-selected' : ''}`}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleSpecificBranch(branch.code)}
                            />
                            <span title={branch.name}>
                              <strong>{branch.code}</strong> — {branch.name}
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    <p className="feed-targeting-summary">
                      Visible to:{' '}
                      <strong>
                        {formatAnnouncementAudienceSummary(
                          postForm.targetAudience,
                          postForm.targetBranches
                        )}
                      </strong>
                    </p>
                  </div>
                </>
              )}

              <div className="form-group">
                <label htmlFor="feed-post-link" className="form-label">
                  External URL / Resource Link (Optional)
                </label>
                <input
                  id="feed-post-link"
                  type="url"
                  className="form-input"
                  placeholder="https://..."
                  value={postForm.linkUrl}
                  onChange={(e) => setPostForm({ ...postForm, linkUrl: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label htmlFor="feed-post-content" className="form-label">
                  Post Message Content *
                </label>
                <textarea
                  id="feed-post-content"
                  className="form-textarea"
                  rows={4}
                  required
                  placeholder={
                    postModalMode === 'admin'
                      ? 'Share official notice details, eligibility, schedule, or instructions...'
                      : 'Share details, open roles, advice, or agenda for students...'
                  }
                  value={postForm.content}
                  onChange={(e) => setPostForm({ ...postForm, content: e.target.value })}
                />
              </div>

              {/* Media Attachments: Photos, Videos, Files */}
              <div className="post-attachments-editor">
                <label className="form-label">Attach Media (Photos, Videos, or Files)</label>
                <div className="attachment-button-row">
                  <label className={`btn btn-outline btn-sm attachment-upload-btn ${mediaUploadState.inProgress ? 'is-disabled' : ''}`}>
                    <span>📷 Add Photos</span>
                    <input
                      type="file"
                      multiple
                      accept={STORAGE_LIMITS.FEED_IMAGE.accept}
                      className="sr-only"
                      disabled={mediaUploadState.inProgress}
                      onChange={(e) => {
                        void handleFeedPhotosUpload(e.target.files, setPostForm);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <label className={`btn btn-outline btn-sm attachment-upload-btn ${mediaUploadState.inProgress ? 'is-disabled' : ''}`}>
                    <span>🎥 Add Video</span>
                    <input
                      type="file"
                      accept={STORAGE_LIMITS.VIDEO.accept}
                      className="sr-only"
                      disabled={mediaUploadState.inProgress}
                      onChange={(e) => {
                        void handleFeedVideoUpload(e.target.files?.[0], setPostForm);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <label className="btn btn-outline btn-sm attachment-upload-btn">
                    <span>📎 Attach File / PDF</span>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.zip,.ppt,.pptx,.txt"
                      className="sr-only"
                      onChange={(e) =>
                        readFileAsAttachment(e.target.files?.[0], (att) =>
                          setPostForm((prev) => ({ ...prev, fileAttachment: att }))
                        )
                      }
                    />
                  </label>
                </div>
                <p className="card-muted" style={{ fontSize: '0.78rem', margin: '0.35rem 0 0' }}>
                  Images: {STORAGE_LIMITS.FEED_IMAGE.description} (multiple allowed). Videos: {STORAGE_LIMITS.VIDEO.description} (paste external link for larger videos).
                </p>
                {mediaUploadState.inProgress && (
                  <p className="card-muted" role="status" style={{ fontSize: '0.82rem', margin: '0.35rem 0 0' }}>
                    {mediaUploadState.label} {mediaUploadState.progress}%
                  </p>
                )}
                {mediaUploadState.error && (
                  <span className="field-error" role="alert" style={{ display: 'block', marginTop: '0.35rem' }}>
                    {mediaUploadState.error}
                  </span>
                )}

                {(postForm.photoAttachments?.length > 0 || postForm.photoUrl) && (
                  <div style={{ display: 'grid', gap: '0.5rem', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', marginTop: '0.5rem' }}>
                    {(postForm.photoAttachments?.length > 0
                      ? postForm.photoAttachments
                      : [{ url: postForm.photoUrl, fileName: 'Post photo' }]
                    ).map((photo, idx) => (
                      <div key={`post-photo-prev-${idx}`} className="attachment-preview-card">
                        <div className="preview-top">
                          <span className="preview-tag">📷 {photo.fileName || `Photo ${idx + 1}`}</span>
                          <button
                            type="button"
                            className="btn-icon-clear"
                            onClick={() => handleRemoveFeedPhoto(idx, setPostForm)}
                            aria-label={`Remove attached photo ${idx + 1}`}
                          >
                            &times;
                          </button>
                        </div>
                        <img
                          src={photo.url}
                          alt={`Attachment preview ${idx + 1}`}
                          className="attachment-thumb"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {postForm.videoUrl && (
                  <div className="attachment-preview-card">
                    <div className="preview-top">
                      <span className="preview-tag">🎥 {postForm.videoAttachment?.fileName || 'Video Attached'}</span>
                      <button
                        type="button"
                        className="btn-icon-clear"
                        onClick={() => handleRemoveFeedVideo(setPostForm)}
                        aria-label="Remove attached video"
                      >
                        &times;
                      </button>
                    </div>
                    <video
                      src={postForm.videoUrl}
                      controls
                      className="attachment-video-preview"
                    />
                  </div>
                )}

                {postForm.fileAttachment && (
                  <div className="attachment-preview-card file-preview-card">
                    <div className="preview-top">
                      <div className="file-preview-info">
                        <span className="file-icon" aria-hidden="true">📄</span>
                        <div>
                          <strong>{postForm.fileAttachment.name}</strong>
                          <span className="file-size-pill">
                            {' '}({postForm.fileAttachment.size})
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-icon-clear"
                        onClick={() => setPostForm((p) => ({ ...p, fileAttachment: null }))}
                        aria-label="Remove attached file"
                      >
                        &times;
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {!editingPostId && (
                <label className="feed-pin-checkbox">
                  <input
                    type="checkbox"
                    checked={Boolean(postForm.isPinned)}
                    onChange={(e) => setPostForm({ ...postForm, isPinned: e.target.checked })}
                  />
                  <span>
                    {postModalMode === 'admin'
                      ? 'Pin this official announcement to top of targeted feeds'
                      : 'Pin this alumni post'}
                  </span>
                </label>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    setIsPostModalOpen(false);
                    setEditingPostId(null);
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingPostId ? 'Save Changes' : 'Publish to Campus Feed'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Community Post Modal (Create & Edit under Community Identity) */}
      {isCommunityModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-community-post-title"
        >
          <div className="modal-content card">
            <div className="modal-header">
              <h3 id="modal-community-post-title">
                {editingCommunityPostId ? 'Edit Community Post' : 'Publish Community Post'}
              </h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => {
                  setIsCommunityModalOpen(false);
                  setEditingCommunityPostId(null);
                }}
                aria-label="Close modal"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleSaveCommunityPost} className="modal-form">
              <div className="form-group">
                <label htmlFor="community-post-identity" className="form-label">
                  Publishing Community *
                </label>
                <select
                  id="community-post-identity"
                  className="form-select"
                  value={communityPostForm.communityId}
                  disabled={Boolean(editingCommunityPostId) || manageableCommunities.length === 1}
                  onChange={(e) => {
                    const comm = manageableCommunities.find((c) => c.id === e.target.value);
                    setCommunityPostForm((prev) => ({
                      ...prev,
                      communityId: e.target.value,
                      category: comm?.category || prev.category,
                    }));
                  }}
                >
                  {manageableCommunities.map((comm) => (
                    <option key={comm.id} value={comm.id}>
                      {comm.name} ({comm.category})
                    </option>
                  ))}
                </select>
                <p className="card-muted" style={{ fontSize: '0.82rem', marginTop: '0.25rem' }}>
                  Posts appear on the shared home feed under your approved community identity.
                </p>
              </div>

              <div className="form-group">
                <label htmlFor="community-post-title" className="form-label">
                  Post Title *
                </label>
                <input
                  id="community-post-title"
                  type="text"
                  className="form-input"
                  required
                  placeholder="e.g. Hands-on Kubernetes Lab or Demo Night"
                  value={communityPostForm.title}
                  onChange={(e) =>
                    setCommunityPostForm({ ...communityPostForm, title: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label htmlFor="community-post-schedule" className="form-label">
                  Schedule / Timing (Optional)
                </label>
                <input
                  id="community-post-schedule"
                  type="text"
                  className="form-input"
                  placeholder="e.g. Friday · 5:00 PM"
                  value={communityPostForm.schedule}
                  onChange={(e) =>
                    setCommunityPostForm({ ...communityPostForm, schedule: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label htmlFor="community-post-link" className="form-label">
                  Resource / Registration URL (Optional)
                </label>
                <input
                  id="community-post-link"
                  type="url"
                  className="form-input"
                  placeholder="https://..."
                  value={communityPostForm.linkUrl}
                  onChange={(e) =>
                    setCommunityPostForm({ ...communityPostForm, linkUrl: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label htmlFor="community-post-content" className="form-label">
                  Post Content *
                </label>
                <textarea
                  id="community-post-content"
                  className="form-textarea"
                  rows={4}
                  required
                  placeholder="Share community announcements, workshop details, or updates..."
                  value={communityPostForm.content}
                  onChange={(e) =>
                    setCommunityPostForm({ ...communityPostForm, content: e.target.value })
                  }
                />
              </div>

              <div className="post-attachments-editor">
                <label className="form-label">Attachments (Photos, Video, or File)</label>
                <div className="attachment-button-row">
                  <label className={`btn btn-outline btn-sm attachment-upload-btn ${mediaUploadState.inProgress ? 'is-disabled' : ''}`}>
                    <span>📷 Add Photos</span>
                    <input
                      type="file"
                      multiple
                      accept={STORAGE_LIMITS.FEED_IMAGE.accept}
                      className="sr-only"
                      disabled={mediaUploadState.inProgress}
                      onChange={(e) => {
                        void handleFeedPhotosUpload(e.target.files, setCommunityPostForm);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <label className={`btn btn-outline btn-sm attachment-upload-btn ${mediaUploadState.inProgress ? 'is-disabled' : ''}`}>
                    <span>🎥 Add Video</span>
                    <input
                      type="file"
                      accept={STORAGE_LIMITS.VIDEO.accept}
                      className="sr-only"
                      disabled={mediaUploadState.inProgress}
                      onChange={(e) => {
                        void handleFeedVideoUpload(e.target.files?.[0], setCommunityPostForm);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <label className="btn btn-outline btn-sm attachment-upload-btn">
                    <span>📎 Attach File / PDF</span>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.zip,.ppt,.pptx,.txt"
                      className="sr-only"
                      onChange={(e) =>
                        readFileAsAttachment(e.target.files?.[0], (att) =>
                          setCommunityPostForm((prev) => ({ ...prev, fileAttachment: att }))
                        )
                      }
                    />
                  </label>
                </div>
                {mediaUploadState.inProgress && (
                  <p className="card-muted" role="status" style={{ fontSize: '0.82rem', margin: '0.35rem 0 0' }}>
                    {mediaUploadState.label} {mediaUploadState.progress}%
                  </p>
                )}
                {mediaUploadState.error && (
                  <span className="field-error" role="alert" style={{ display: 'block', marginTop: '0.35rem' }}>
                    {mediaUploadState.error}
                  </span>
                )}

                {(communityPostForm.photoAttachments?.length > 0 || communityPostForm.photoUrl) && (
                  <div style={{ display: 'grid', gap: '0.5rem', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', marginTop: '0.5rem' }}>
                    {(communityPostForm.photoAttachments?.length > 0
                      ? communityPostForm.photoAttachments
                      : [{ url: communityPostForm.photoUrl, fileName: 'Post photo' }]
                    ).map((photo, idx) => (
                      <div key={`comm-photo-prev-${idx}`} className="attachment-preview-card">
                        <div className="preview-top">
                          <span className="preview-tag">📷 {photo.fileName || `Photo ${idx + 1}`}</span>
                          <button
                            type="button"
                            className="btn-icon-clear"
                            onClick={() => handleRemoveFeedPhoto(idx, setCommunityPostForm)}
                            aria-label={`Remove attached photo ${idx + 1}`}
                          >
                            &times;
                          </button>
                        </div>
                        <img
                          src={photo.url}
                          alt={`Attachment preview ${idx + 1}`}
                          className="attachment-thumb"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {communityPostForm.videoUrl && (
                  <div className="attachment-preview-card">
                    <div className="preview-top">
                      <span className="preview-tag">🎥 {communityPostForm.videoAttachment?.fileName || 'Video Attached'}</span>
                      <button
                        type="button"
                        className="btn-icon-clear"
                        onClick={() => handleRemoveFeedVideo(setCommunityPostForm)}
                        aria-label="Remove attached video"
                      >
                        &times;
                      </button>
                    </div>
                    <video
                      src={communityPostForm.videoUrl}
                      controls
                      className="attachment-video-preview"
                    />
                  </div>
                )}

                {communityPostForm.fileAttachment && (
                  <div className="attachment-preview-card file-preview-card">
                    <div className="preview-top">
                      <div className="file-preview-info">
                        <span className="file-icon" aria-hidden="true">📄</span>
                        <div>
                          <strong>{communityPostForm.fileAttachment.name}</strong>
                          <span className="file-size-pill">
                            {' '}({communityPostForm.fileAttachment.size})
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-icon-clear"
                        onClick={() =>
                          setCommunityPostForm((p) => ({ ...p, fileAttachment: null }))
                        }
                        aria-label="Remove attached file"
                      >
                        &times;
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {!editingCommunityPostId && (
                <label className="feed-pin-checkbox">
                  <input
                    type="checkbox"
                    checked={Boolean(communityPostForm.isPinned)}
                    onChange={(e) =>
                      setCommunityPostForm({ ...communityPostForm, isPinned: e.target.checked })
                    }
                  />
                  <span>Pin this community post</span>
                </label>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    setIsCommunityModalOpen(false);
                    setEditingCommunityPostId(null);
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingCommunityPostId ? 'Save Changes' : 'Publish Community Post'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Post Dialog */}
      {pendingDeletePost && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-delete-post-title"
        >
          <div className="modal-content card">
            <div className="modal-header">
              <h3 id="modal-delete-post-title">Delete Post?</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setPendingDeletePost(null)}
                aria-label="Close modal"
              >
                &times;
              </button>
            </div>
            <p className="card-muted">
              Are you sure you want to permanently remove &ldquo;{pendingDeletePost.title}&rdquo;
              from the feed?
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setPendingDeletePost(null)}
              >
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={handleConfirmDeletePost}>
                Delete Post
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
