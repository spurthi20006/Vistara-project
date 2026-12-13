import { CAMPUS_BRANCHES, matchesBranch } from '../data/mockData.js';
import { canManageCommunity } from './communityRequests.js';

export const OFFICIAL_ANNOUNCEMENTS_STORAGE_KEY = 'vistara-official-announcements-v1';
export const COMMUNITY_UPDATES_STORAGE_KEY = 'vistara-community-updates-v1';

export const FEED_POST_TYPES = {
  ADMIN_ANNOUNCEMENT: 'ADMIN_ANNOUNCEMENT',
  ALUMNI_POST: 'ALUMNI_POST',
  COMMUNITY_POST: 'COMMUNITY_POST',
};

export const ANNOUNCEMENT_AUDIENCES = {
  STUDENTS: 'STUDENTS',
  ALUMNI: 'ALUMNI',
  BOTH: 'BOTH',
};

export const ANNOUNCEMENT_AUDIENCE_LABELS = {
  STUDENTS: 'Students Only',
  ALUMNI: 'Alumni Only',
  BOTH: 'Both Students & Alumni',
};

export const INITIAL_OFFICIAL_ANNOUNCEMENTS = [
  {
    id: 'oann-campus-convocation-2026',
    postType: FEED_POST_TYPES.ADMIN_ANNOUNCEMENT,
    authorId: 'adm-vistara-main',
    authorName: 'Vistara Administration',
    authorRole: 'Official Administration',
    title: 'Annual Industry-Academia Summit & Project Showcase Registration',
    content:
      'All final-year engineering cohorts and verified alumni mentors are invited to participate in the Winter 2026 Industry-Academia Summit at the Main Auditorium. Project teams should confirm showcase slots by December 18.',
    photoUrl: '',
    videoUrl: '',
    linkUrl: '',
    schedule: 'December 18 · Main Auditorium',
    fileAttachment: null,
    targetAudience: ANNOUNCEMENT_AUDIENCES.BOTH,
    targetBranches: ['ALL'],
    isPinned: true,
    pinnedBy: 'Vistara Administration',
    pinnedAt: '2026-12-03T09:00:00.000Z',
    status: 'PUBLISHED',
    createdAt: '2026-12-03',
    createdTimestamp: '2026-12-03T09:00:00.000Z',
    updatedAt: '2026-12-03',
  },
  {
    id: 'oann-cse-aiml-placement-brief',
    postType: FEED_POST_TYPES.ADMIN_ANNOUNCEMENT,
    authorId: 'adm-vistara-main',
    authorName: 'Vistara Administration',
    authorRole: 'Official Administration',
    title: 'Placement Cell Mock Technical Panel Schedule (CS&E & AIML)',
    content:
      'Mandatory mock technical interview panels with alumni engineers will run next Tuesday in Block B Seminar Halls for CS&E and AIML pre-final and final year students.',
    photoUrl: '',
    videoUrl: '',
    linkUrl: '',
    schedule: 'Next Tuesday · 10:00 AM · Block B Seminar Halls',
    fileAttachment: null,
    targetAudience: ANNOUNCEMENT_AUDIENCES.STUDENTS,
    targetBranches: ['CS&E', 'AIML'],
    isPinned: false,
    pinnedBy: '',
    pinnedAt: '',
    status: 'PUBLISHED',
    createdAt: '2026-12-02',
    createdTimestamp: '2026-12-02T11:30:00.000Z',
    updatedAt: '2026-12-02',
  },
];

export function normalizeTargetAudience(audience) {
  const upper = String(audience || '').trim().toUpperCase();
  if (upper === ANNOUNCEMENT_AUDIENCES.STUDENTS) return ANNOUNCEMENT_AUDIENCES.STUDENTS;
  if (upper === ANNOUNCEMENT_AUDIENCES.ALUMNI) return ANNOUNCEMENT_AUDIENCES.ALUMNI;
  return ANNOUNCEMENT_AUDIENCES.BOTH;
}

export function normalizeTargetBranches(branches) {
  if (!Array.isArray(branches) || branches.length === 0) return ['ALL'];
  const cleaned = Array.from(
    new Set(branches.map((b) => String(b || '').trim()).filter(Boolean))
  );
  if (cleaned.length === 0 || cleaned.some((b) => b.toUpperCase() === 'ALL')) {
    return ['ALL'];
  }
  return cleaned;
}

export function formatAnnouncementAudienceSummary(targetAudience, targetBranches) {
  const audienceLabel =
    ANNOUNCEMENT_AUDIENCE_LABELS[normalizeTargetAudience(targetAudience)] ||
    'Both Students & Alumni';
  const normalizedBranches = normalizeTargetBranches(targetBranches);
  const branchLabel = normalizedBranches.includes('ALL')
    ? 'All Branches'
    : normalizedBranches.join(', ');
  return `${audienceLabel} · ${branchLabel}`;
}

function getBranchLabelByCode(code) {
  const found = CAMPUS_BRANCHES.find((b) => b.code === code);
  return found ? found.code : code;
}

export function formatBranchTargets(targetBranches) {
  const normalized = normalizeTargetBranches(targetBranches);
  if (normalized.includes('ALL')) return ['All Branches'];
  return normalized.map(getBranchLabelByCode);
}

/**
 * Checks if a user's department matches at least one target branch code.
 * Guards against empty departments matching via substring checks.
 */
export function matchesAnyTargetBranch(personDepartment, targetBranches) {
  const normalized = normalizeTargetBranches(targetBranches);
  if (normalized.includes('ALL')) return true;
  const dept = String(personDepartment || '').trim();
  if (!dept) return false;

  const deptUpper = dept.toUpperCase();
  return normalized.some((branchCode) => {
    if (matchesBranch(dept, branchCode)) return true;
    // Also support shorthand codes like CSE / ECE / ISE / CSD if present
    const strippedCode = branchCode.replace(/&/g, '').toUpperCase();
    return deptUpper === strippedCode || deptUpper.includes(strippedCode);
  });
}

/**
 * Enforces role-based and branch-based audience visibility for an official announcement.
 * Works identically for pinned and unpinned announcements.
 */
export function canUserViewAnnouncement(announcement, viewer) {
  if (!announcement) return false;
  if (announcement.status && announcement.status !== 'PUBLISHED') {
    return viewer?.role === 'admin';
  }
  if (viewer?.role === 'admin') return true;

  const audience = normalizeTargetAudience(announcement.targetAudience);
  const branches = normalizeTargetBranches(announcement.targetBranches);
  const role = String(viewer?.role || '').trim().toLowerCase();

  if (role === 'student') {
    if (audience !== ANNOUNCEMENT_AUDIENCES.STUDENTS && audience !== ANNOUNCEMENT_AUDIENCES.BOTH) {
      return false;
    }
    return matchesAnyTargetBranch(viewer?.department, branches);
  }

  if (role === 'alumni') {
    if (audience !== ANNOUNCEMENT_AUDIENCES.ALUMNI && audience !== ANNOUNCEMENT_AUDIENCES.BOTH) {
      return false;
    }
    return matchesAnyTargetBranch(viewer?.department, branches);
  }

  // Community accounts and unauthenticated/other viewers only see general BOTH + ALL campus notices
  if (audience !== ANNOUNCEMENT_AUDIENCES.BOTH) return false;
  return branches.includes('ALL');
}

/**
 * Filters official announcements at the data-provider level so non-targeted
 * records are withheld from unauthorized viewers before reaching UI state.
 */
export function getVisibleOfficialAnnouncementsForUser(announcements = [], viewer) {
  if (!Array.isArray(announcements)) return [];
  return announcements.filter((ann) => canUserViewAnnouncement(ann, viewer));
}

/**
 * Resolves exact user IDs that should receive a notification when an Admin announcement is published.
 * Suspended or soft-deleted accounts are excluded.
 */
export function resolveAnnouncementNotificationRecipients({
  targetAudience,
  targetBranches,
  students = [],
  alumni = [],
}) {
  const audience = normalizeTargetAudience(targetAudience);
  const branches = normalizeTargetBranches(targetBranches);
  const recipients = [];

  if (audience === ANNOUNCEMENT_AUDIENCES.STUDENTS || audience === ANNOUNCEMENT_AUDIENCES.BOTH) {
    (students || []).forEach((stu) => {
      if (!stu || stu.deletedAt || stu.accountStatus === 'SUSPENDED') return;
      if (matchesAnyTargetBranch(stu.department, branches)) {
        recipients.push(stu.id);
      }
    });
  }

  if (audience === ANNOUNCEMENT_AUDIENCES.ALUMNI || audience === ANNOUNCEMENT_AUDIENCES.BOTH) {
    (alumni || []).forEach((alm) => {
      if (!alm || alm.deletedAt || alm.accountStatus === 'SUSPENDED') return;
      if (matchesAnyTargetBranch(alm.department, branches)) {
        recipients.push(alm.id);
      }
    });
  }

  return Array.from(new Set(recipients));
}

export function isApprovedActiveCommunity(community) {
  if (!community || typeof community !== 'object') return false;
  if (community.deletedAt) return false;
  if (community.accountStatus === 'SUSPENDED') return false;
  return true;
}

export function canUserPublishCommunityPost(community, user) {
  if (!isApprovedActiveCommunity(community)) return false;
  if (!user || user.accountStatus === 'SUSPENDED' || user.deletedAt) return false;
  return canManageCommunity(community, user);
}

/**
 * Permission checks for shared feed items (Admin announcements, Alumni posts, Community posts).
 */
export function canUserEditPost(post, user, communities = []) {
  if (!post || !user || user.accountStatus === 'SUSPENDED' || user.deletedAt) return false;
  const postType = post.postType || inferPostType(post);

  if (postType === FEED_POST_TYPES.ADMIN_ANNOUNCEMENT) {
    return user.role === 'admin';
  }
  if (postType === FEED_POST_TYPES.ALUMNI_POST) {
    return user.role === 'alumni' && Boolean(post.authorId) && post.authorId === user.id;
  }
  if (postType === FEED_POST_TYPES.COMMUNITY_POST) {
    const community = (communities || []).find((c) => c.id === post.communityId);
    return canUserPublishCommunityPost(community, user);
  }
  return false;
}

export function canUserDeletePost(post, user, communities = []) {
  if (!post || !user || user.accountStatus === 'SUSPENDED' || user.deletedAt) return false;
  if (user.role === 'admin') return true;
  return canUserEditPost(post, user, communities);
}

export function canUserPinPost(post, user, communities = []) {
  if (!post || !user || user.accountStatus === 'SUSPENDED' || user.deletedAt) return false;
  const postType = post.postType || inferPostType(post);

  if (user.role === 'admin') {
    return (
      postType === FEED_POST_TYPES.ADMIN_ANNOUNCEMENT ||
      postType === FEED_POST_TYPES.ALUMNI_POST ||
      postType === FEED_POST_TYPES.COMMUNITY_POST
    );
  }
  if (postType === FEED_POST_TYPES.ALUMNI_POST) {
    return user.role === 'alumni' && Boolean(post.authorId) && post.authorId === user.id;
  }
  if (postType === FEED_POST_TYPES.COMMUNITY_POST) {
    const community = (communities || []).find((c) => c.id === post.communityId);
    return canUserPublishCommunityPost(community, user);
  }
  return false;
}

export function inferPostType(post) {
  if (!post) return '';
  if (post.postType) return post.postType;
  if (post.feedType === 'announcement' || post.targetAudience) return FEED_POST_TYPES.ADMIN_ANNOUNCEMENT;
  if (post.feedType === 'community' || post.communityId) return FEED_POST_TYPES.COMMUNITY_POST;
  if (post.feedType === 'alumni' || post.tags || post.authorId?.startsWith('alm-')) {
    return FEED_POST_TYPES.ALUMNI_POST;
  }
  return '';
}

function getSortPriority(item) {
  const postType = inferPostType(item);
  if (item?.isPinned && postType === FEED_POST_TYPES.ADMIN_ANNOUNCEMENT) return 0;
  if (
    item?.isPinned &&
    (postType === FEED_POST_TYPES.ALUMNI_POST || postType === FEED_POST_TYPES.COMMUNITY_POST)
  ) {
    return 1;
  }
  return 2;
}

function getSortableTimeValue(raw) {
  if (!raw) return 0;
  const str = String(raw).trim();
  const parsed = Date.parse(str);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * Organizes feed items strictly in required order:
 * 1. Pinned Official Announcements (most recently pinned first)
 * 2. Other pinned posts: Alumni & Community posts (most recently pinned first)
 * 3. Regular unpinned posts in reverse chronological order
 */
export function sortSharedFeedItems(items = []) {
  return [...items].sort((a, b) => {
    const groupA = getSortPriority(a);
    const groupB = getSortPriority(b);
    if (groupA !== groupB) return groupA - groupB;

    if (groupA < 2) {
      const pinDiff =
        getSortableTimeValue(b.pinnedAt || b.createdTimestamp || b.date || b.createdAt) -
        getSortableTimeValue(a.pinnedAt || a.createdTimestamp || a.date || a.createdAt);
      if (pinDiff !== 0) return pinDiff;
    }

    const timeDiff =
      getSortableTimeValue(b.createdTimestamp || b.date || b.createdAt) -
      getSortableTimeValue(a.createdTimestamp || a.date || a.createdAt);
    if (timeDiff !== 0) return timeDiff;

    return String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || ''));
  });
}

export function validateOfficialAnnouncementForm(input = {}) {
  const errors = {};
  const title = String(input.title || '').trim();
  const content = String(input.content || '').trim();
  const audience = normalizeTargetAudience(input.targetAudience);
  const branches = normalizeTargetBranches(input.targetBranches);

  if (title.length < 3) {
    errors.title = 'Enter an announcement title (at least 3 characters).';
  }
  if (content.length < 10) {
    errors.content = 'Enter announcement content (at least 10 characters).';
  }
  if (!Object.values(ANNOUNCEMENT_AUDIENCES).includes(audience)) {
    errors.targetAudience = 'Select a valid target audience.';
  }
  if (branches.length === 0) {
    errors.targetBranches = 'Select All Branches or at least one specific branch.';
  }

  return errors;
}
