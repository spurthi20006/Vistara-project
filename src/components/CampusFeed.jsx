import { useState, useMemo, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CopyButton } from './CopyButton';
import { AlumniPostInteractions } from './AlumniPostInteractions';
import { AlumniPostTagPicker, PostHashtags } from './AlumniPostTagPicker';
import { ProjectLikeButton } from './ProjectLikeButton';
import { ProjectVideoPlayer } from './ProjectVideoPlayer';
import { ProjectAlumniSupport } from './ProjectAlumniSupport';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import { ALUMNI_POST_TAGS, CAMPUS_BRANCHES } from '../data/mockData';
import {
  FEED_POST_TYPES,
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_AUDIENCE_LABELS,
  normalizeTargetAudience,
  normalizeTargetBranches,
  canUserViewAnnouncement,
  canUserPublishCommunityPost,
  canUserEditPost,
  canUserDeletePost,
  canUserPinPost,
  isApprovedActiveCommunity,
  formatAnnouncementAudienceSummary,
  formatBranchTargets,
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
  videoUrl: '',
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
    alumni,
    communities,
    projects,
    questions,
    officialAnnouncements,
    communityUpdates,
    alumniPosts,
    addAlumniPost,
    updateAlumniPost,
    deleteAlumniPost,
    addCommunityUpdate,
    updateCommunityUpdate,
    deleteCommunityUpdate,
    adminCreateOfficialAnnouncement,
    adminUpdateOfficialAnnouncement,
    adminDeleteOfficialAnnouncement,
    togglePinFeedPost,
    likeCommunityUpdate,
    upvoteQuestion,
    currentUser,
  } = useAppData();
  const { showToast } = useToast();

  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('all');
  const [selectedPostTag, setSelectedPostTag] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [upvotedQuestions, setUpvotedQuestions] = useState(new Set());

  const isAdmin = currentUser?.role === 'admin';
  const isAlumni = currentUser?.role === 'alumni';
  const effectiveTab = activeTab;

  // Shared Post Modal State (Alumni Posts & Admin Official Announcements)
  const [isPostModalOpen, setIsPostModalOpen] = useState(false);
  const [postModalMode, setPostModalMode] = useState('alumni'); // 'alumni' | 'admin'
  const [editingPostId, setEditingPostId] = useState(null);
  const [postForm, setPostForm] = useState(EMPTY_POST_FORM);

  // Community Post Modal State (create & edit)
  const manageableCommunities = useMemo(
    () => (communities || []).filter((c) => canUserPublishCommunityPost(c, currentUser)),
    [communities, currentUser]
  );
  const [isCommunityModalOpen, setIsCommunityModalOpen] = useState(false);
  const [editingCommunityPostId, setEditingCommunityPostId] = useState(null);
  const [communityPostForm, setCommunityPostForm] = useState(EMPTY_COMMUNITY_POST_FORM);

  // In-app delete confirmation modal
  const [pendingDeletePost, setPendingDeletePost] = useState(null);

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

  // Aggregate and normalize shared feed items
  const allFeedItems = useMemo(() => {
    const communityMap = new Map((communities || []).map((c) => [c.id, c]));

    const officialItems = (officialAnnouncements || [])
      .filter((ann) => canUserViewAnnouncement(ann, currentUser))
      .map((ann) => ({
        id: `feed-oann-${ann.id}`,
        originalId: ann.id,
        postType: FEED_POST_TYPES.ADMIN_ANNOUNCEMENT,
        feedType: 'announcement',
        badgeLabel: 'Official Announcement',
        author: ann.authorName || 'Vistara Administration',
        authorRole: `${ann.authorRole || 'Campus Administration'} · ${formatAnnouncementAudienceSummary(
          ann.targetAudience,
          ann.targetBranches
        )}`,
        authorAvatar: '',
        title: ann.title,
        summary: ann.content,
        date: ann.createdAt || '2026-12-01',
        createdTimestamp: ann.createdTimestamp || ann.createdAt || '2026-12-01',
        primaryTag: 'Official',
        tags: formatBranchTargets(ann.targetBranches),
        schedule: ann.schedule || '',
        linkUrl: ann.linkUrl || '',
        photoUrl: ann.photoUrl || '',
        videoUrl: ann.videoUrl || '',
        fileAttachment: ann.fileAttachment || null,
        targetAudience: ann.targetAudience,
        targetBranches: ann.targetBranches,
        isPinned: Boolean(ann.isPinned),
        pinnedBy: ann.pinnedBy || '',
        pinnedAt: ann.pinnedAt || '',
        rawRecord: { ...ann, postType: FEED_POST_TYPES.ADMIN_ANNOUNCEMENT },
        targetUrl: isAdmin ? '' : '/',
      }));

    const communityItems = (communityUpdates || [])
      .filter((cupd) => {
        const comm = communityMap.get(cupd.communityId);
        // If community exists, verify it is active/approved; hide posts from suspended/deleted communities
        return comm ? isApprovedActiveCommunity(comm) : true;
      })
      .map((cupd) => {
        const comm = communityMap.get(cupd.communityId);
        const communityTitle = comm?.name || cupd.communityName || 'Campus Community';
        const communityCategory = comm?.category || cupd.category || 'Campus';
        return {
          id: `feed-comm-${cupd.id}`,
          originalId: cupd.id,
          postType: FEED_POST_TYPES.COMMUNITY_POST,
          communityId: cupd.communityId,
          feedType: 'community',
          badgeLabel: 'Community Post',
          // Display community identity as primary author, never personal profile of manager
          author: communityTitle,
          authorRole: `${communityCategory} Community`,
          communityLogo: comm?.logo || cupd.communityLogo || '🏛️',
          title: cupd.title,
          summary: cupd.content,
          date: cupd.createdAt || '2026-11-20',
          createdTimestamp: cupd.createdTimestamp || cupd.createdAt || '2026-11-20',
          primaryTag: communityCategory,
          tags: [communityTitle],
          schedule: cupd.schedule || '',
          linkUrl: cupd.linkUrl || '',
          photoUrl: cupd.photoUrl || '',
          videoUrl: cupd.videoUrl || '',
          fileAttachment: cupd.fileAttachment || null,
          likesCount: Number(cupd.likesCount || 0),
          likedBy: Array.isArray(cupd.likedBy) ? cupd.likedBy : [],
          commentsCount: Number(cupd.commentsCount || 0),
          isPinned: Boolean(cupd.isPinned),
          pinnedBy: cupd.pinnedBy || '',
          pinnedAt: cupd.pinnedAt || '',
          rawRecord: { ...cupd, postType: FEED_POST_TYPES.COMMUNITY_POST },
          targetUrl: isAlumni || isAdmin ? '' : `/communities/${cupd.communityId}`,
        };
      });

    const alumniItems = (alumniPosts || []).map((apost) => {
      const explicitTags = Array.isArray(apost.tags) ? apost.tags : [];
      const cat = apost.category || 'Mentorship';
      const authorRecord = (alumni || []).find((a) => a.id === apost.authorId);
      return {
        id: `feed-alumni-${apost.id}`,
        originalId: apost.id,
        postType: FEED_POST_TYPES.ALUMNI_POST,
        authorId: apost.authorId,
        authorAvatar: apost.authorAvatar || authorRecord?.avatar || '',
        feedType: 'alumni',
        badgeLabel: 'Alumni Post',
        author: apost.author,
        authorRole: apost.authorRole,
        title: apost.title,
        summary: apost.content,
        date: apost.createdAt || '2026-11-28',
        createdTimestamp: apost.createdTimestamp || apost.createdAt || '2026-11-28',
        primaryTag: cat,
        postTags: explicitTags,
        tags: cat.toLowerCase() === 'alumni' ? [] : ['Alumni'],
        linkUrl: apost.linkUrl,
        schedule: apost.schedule,
        photoUrl: apost.photoUrl,
        videoUrl: apost.videoUrl,
        fileAttachment: apost.fileAttachment,
        likesCount: apost.likesCount || 0,
        likedBy: Array.isArray(apost.likedBy) ? apost.likedBy : [],
        commentsCount: Array.isArray(apost.comments)
          ? apost.comments.length
          : apost.commentsCount || 0,
        comments: Array.isArray(apost.comments) ? apost.comments : [],
        isPinned: Boolean(apost.isPinned),
        pinnedBy: apost.pinnedBy || '',
        pinnedAt: apost.pinnedAt || '',
        rawRecord: { ...apost, postType: FEED_POST_TYPES.ALUMNI_POST },
        targetUrl: isAdmin ? '' : `/alumni/${apost.authorId}`,
      };
    });

    const projectItems = isAdminSection
      ? []
      : (projects || []).map((proj) => ({
          id: `feed-proj-${proj.id}`,
          originalId: proj.id,
          feedType: 'project',
          badgeLabel: 'New Project',
          author: Array.isArray(proj.team) ? proj.team.join(', ') : 'Student Team',
          authorRole: 'Student Creator',
          title: proj.title,
          summary: proj.summary,
          date: proj.updatedAt || '2026-11-15',
          createdTimestamp: proj.updatedAt || '2026-11-15',
          primaryTag: proj.domain,
          tags: proj.techStack || [],
          thumbnail: proj.thumbnail,
          videoUrl: proj.videoUrl || '',
          githubUrl: proj.githubUrl,
          deploymentUrl: proj.deploymentUrl,
          ownerId: proj.ownerId,
          likesCount: Number(proj.likesCount || 0),
          likedBy: Array.isArray(proj.likedBy) ? proj.likedBy : [],
          alumniSupport: Array.isArray(proj.alumniSupport) ? proj.alumniSupport : [],
          isPinned: false,
          targetUrl: `/projects/${proj.id}`,
        }));

    const questionItems = isAdminSection
      ? []
      : (questions || []).map((q) => ({
          id: `feed-q-${q.id}`,
          originalId: q.id,
          feedType: 'post',
          badgeLabel: 'Campus Q&A Post',
          author: q.author,
          authorRole: q.authorRole,
          title: q.title,
          summary: q.body,
          date: q.createdAt || '2026-11-10',
          createdTimestamp: q.createdAt || '2026-11-10',
          primaryTag: q.tag,
          tags: ['Discussion', q.tag],
          upvotes: q.upvotes,
          answersCount: q.answers ? q.answers.length : 0,
          isPinned: false,
          targetUrl: '/questions',
        }));

    return sortSharedFeedItems([
      ...officialItems,
      ...alumniItems,
      ...communityItems,
      ...projectItems,
      ...questionItems,
    ]);
  }, [
    officialAnnouncements,
    projects,
    communityUpdates,
    communities,
    alumniPosts,
    alumni,
    questions,
    currentUser,
    isAlumni,
    isAdmin,
    isAdminSection,
  ]);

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
    (alumniPosts || []).forEach((post) => {
      if (Array.isArray(post.tags)) {
        post.tags.forEach(pushTag);
      }
      if (post.category) pushTag(post.category);
    });
    return collected;
  }, [alumniPosts]);

  // Filtered by active tab, tag dropdown, and search query (preserves sort order!)
  const filteredFeed = useMemo(() => {
    let items = allFeedItems;

    if (effectiveTab === 'announcement') {
      items = items.filter((item) => item.feedType === 'announcement');
    } else if (effectiveTab === 'alumni') {
      items = items.filter((item) => item.feedType === 'alumni');
    } else if (effectiveTab === 'projects') {
      items = items.filter((item) => item.feedType === 'project');
    } else if (effectiveTab === 'communities') {
      items = items.filter((item) => item.feedType === 'community');
    } else if (effectiveTab === 'posts') {
      items = items.filter((item) => item.feedType === 'post');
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

  const handleLikeUpdate = (updateId) => {
    likeCommunityUpdate(updateId);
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
      videoUrl: item.videoUrl || '',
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
      return {
        ...prev,
        targetBranches: next.length === 0 ? ['ALL'] : next,
      };
    });
  };

  const handlePublishPost = (e) => {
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
          videoUrl: postForm.videoUrl,
          fileAttachment: postForm.fileAttachment,
          targetAudience: postForm.targetAudience,
          targetBranches: postForm.targetBranches,
          isPinned: Boolean(postForm.isPinned),
        };

        if (editingPostId) {
          adminUpdateOfficialAnnouncement(editingPostId, payload);
          showToast({
            type: 'success',
            title: 'Announcement Updated',
            message: 'Your official announcement changes are live for the selected audience.',
          });
        } else {
          adminCreateOfficialAnnouncement(payload);
          showToast({
            type: 'success',
            title: 'Announcement Published!',
            message: `Published to ${formatAnnouncementAudienceSummary(
              postForm.targetAudience,
              postForm.targetBranches
            )}.`,
          });
        }

        setEditingPostId(null);
        setPostForm(EMPTY_POST_FORM);
        setIsPostModalOpen(false);
      } catch (err) {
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
        videoUrl: postForm.videoUrl,
        fileAttachment: postForm.fileAttachment,
        isPinned: Boolean(postForm.isPinned),
      };

      if (editingPostId) {
        updateAlumniPost(editingPostId, payload);
        showToast({
          type: 'success',
          title: 'Post Updated',
          message: 'Your alumni post changes are live on the Campus Feed.',
        });
      } else {
        addAlumniPost(payload);
        showToast({
          type: 'success',
          title: 'Post Published!',
          message: 'Your post is now live on the Campus Feed.',
        });
      }

      setEditingPostId(null);
      setPostForm(EMPTY_POST_FORM);
      setIsPostModalOpen(false);
    } catch (err) {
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
      fileAttachment: item.fileAttachment || null,
      isPinned: Boolean(item.isPinned),
    });
    setIsCommunityModalOpen(true);
  };

  const handleSaveCommunityPost = (e) => {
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
        fileAttachment: communityPostForm.fileAttachment,
        isPinned: Boolean(communityPostForm.isPinned),
      };

      if (editingCommunityPostId) {
        updateCommunityUpdate(editingCommunityPostId, payload);
        showToast({
          type: 'success',
          title: 'Community Post Updated',
          message: `"${communityPostForm.title.trim()}" has been updated for ${
            selectedComm?.name || 'your community'
          }.`,
        });
      } else {
        addCommunityUpdate(payload);
        showToast({
          type: 'success',
          title: 'Community Post Published',
          message: `Published as ${selectedComm?.name || 'Community'} on the shared feed.`,
        });
      }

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

  const handleTogglePin = (item) => {
    try {
      const updated = togglePinFeedPost({ postType: item.postType, postId: item.originalId });
      showToast({
        type: 'success',
        title: updated.isPinned ? 'Post Pinned' : 'Post Unpinned',
        message: updated.isPinned
          ? `"${item.title}" is now pinned near the top of the feed.`
          : `"${item.title}" has been unpinned.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Cannot Update Pin',
        message: err?.message || 'You are not authorized to pin this post.',
      });
    }
  };

  const handleConfirmDeletePost = () => {
    if (!pendingDeletePost) return;
    try {
      if (pendingDeletePost.postType === FEED_POST_TYPES.ADMIN_ANNOUNCEMENT) {
        adminDeleteOfficialAnnouncement(pendingDeletePost.originalId);
      } else if (pendingDeletePost.postType === FEED_POST_TYPES.ALUMNI_POST) {
        deleteAlumniPost(pendingDeletePost.originalId);
      } else if (pendingDeletePost.postType === FEED_POST_TYPES.COMMUNITY_POST) {
        deleteCommunityUpdate(pendingDeletePost.originalId);
      }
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
              : 'Explore official campus announcements, alumni mentorship posts, community updates, student projects, and active Q&A discussions.'}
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
          {!isAdminSection && (
            <>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === 'projects'}
                className={`feed-tab-btn ${effectiveTab === 'projects' ? 'active' : ''}`}
                onClick={() => setActiveTab('projects')}
              >
                🚀 Projects{' '}
                <span className="tab-badge">
                  {allFeedItems.filter((i) => i.feedType === 'project').length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === 'posts'}
                className={`feed-tab-btn ${effectiveTab === 'posts' ? 'active' : ''}`}
                onClick={() => setActiveTab('posts')}
              >
                💬 Q&amp;A{' '}
                <span className="tab-badge">
                  {allFeedItems.filter((i) => i.feedType === 'post').length}
                </span>
              </button>
            </>
          )}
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
      {filteredFeed.length === 0 ? (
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
        <div className="feed-grid">
          {filteredFeed.map((item) => {
            const isCommunityLiked =
              item.feedType === 'community' &&
              Array.isArray(item.likedBy) &&
              item.likedBy.includes(currentUser?.id || 'guest');
            const canPinThis =
              item.rawRecord && canUserPinPost(item.rawRecord, currentUser, communities);
            const canEditThis =
              item.rawRecord && canUserEditPost(item.rawRecord, currentUser, communities);
            const canDeleteThis =
              item.rawRecord && canUserDeletePost(item.rawRecord, currentUser, communities);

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
                          className="tag feed-pin-pill"
                          title={item.pinnedBy ? `Pinned by ${item.pinnedBy}` : 'Pinned post'}
                        >
                          📌 Pinned
                        </span>
                      )}
                      <span className={`tag feed-type-tag feed-type-${item.feedType}`}>
                        {item.badgeLabel}
                      </span>
                    </div>
                    <time className="feed-date" dateTime={item.date}>
                      {item.date}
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
                    item.photoUrl && (
                      <div className="post-media-photo-wrap">
                        <img
                          src={item.photoUrl}
                          alt="Post attachment"
                          className="post-media-photo"
                          loading="lazy"
                        />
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
                        onClick={() => handleTogglePin(item)}
                      >
                        {item.isPinned ? 'Unpin Post' : '📌 Pin Post'}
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
                        <button
                          type="button"
                          className={`btn btn-sm ${isCommunityLiked ? 'btn-primary' : 'btn-outline'}`}
                          onClick={() => handleLikeUpdate(item.originalId)}
                          aria-label={`Like update. Currently ${item.likesCount} likes.`}
                        >
                          👍 {item.likesCount}
                        </button>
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

                {item.feedType === 'alumni' && <AlumniPostInteractions post={item} />}
              </article>
            );
          })}
        </div>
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
                  <label className="btn btn-outline btn-sm attachment-upload-btn">
                    <span>📷 Add Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) =>
                        readFileAsDataUrl(e.target.files?.[0], (url) =>
                          setPostForm((prev) => ({ ...prev, photoUrl: url }))
                        )
                      }
                    />
                  </label>
                  <label className="btn btn-outline btn-sm attachment-upload-btn">
                    <span>🎥 Add Video</span>
                    <input
                      type="file"
                      accept="video/*"
                      className="sr-only"
                      onChange={(e) =>
                        readFileAsDataUrl(e.target.files?.[0], (url) =>
                          setPostForm((prev) => ({ ...prev, videoUrl: url }))
                        )
                      }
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

                {postForm.photoUrl && (
                  <div className="attachment-preview-card">
                    <div className="preview-top">
                      <span className="preview-tag">📷 Photo Attached</span>
                      <button
                        type="button"
                        className="btn-icon-clear"
                        onClick={() => setPostForm((p) => ({ ...p, photoUrl: '' }))}
                        aria-label="Remove attached photo"
                      >
                        &times;
                      </button>
                    </div>
                    <img
                      src={postForm.photoUrl}
                      alt="Attachment preview"
                      className="attachment-thumb"
                    />
                  </div>
                )}

                {postForm.videoUrl && (
                  <div className="attachment-preview-card">
                    <div className="preview-top">
                      <span className="preview-tag">🎥 Video Attached</span>
                      <button
                        type="button"
                        className="btn-icon-clear"
                        onClick={() => setPostForm((p) => ({ ...p, videoUrl: '' }))}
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
                <label className="form-label">Attachments (Photo or File)</label>
                <div className="attachment-button-row">
                  <label className="btn btn-outline btn-sm attachment-upload-btn">
                    <span>📷 Add Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) =>
                        readFileAsDataUrl(e.target.files?.[0], (url) =>
                          setCommunityPostForm((prev) => ({ ...prev, photoUrl: url }))
                        )
                      }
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

                {communityPostForm.photoUrl && (
                  <div className="attachment-preview-card">
                    <div className="preview-top">
                      <span className="preview-tag">📷 Photo Attached</span>
                      <button
                        type="button"
                        className="btn-icon-clear"
                        onClick={() => setCommunityPostForm((p) => ({ ...p, photoUrl: '' }))}
                        aria-label="Remove attached photo"
                      >
                        &times;
                      </button>
                    </div>
                    <img
                      src={communityPostForm.photoUrl}
                      alt="Attachment preview"
                      className="attachment-thumb"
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
