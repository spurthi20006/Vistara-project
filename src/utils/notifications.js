export const NOTIFICATION_TYPE_META = {
  CONNECTION_REQUEST: {
    label: 'Connection Request',
    filterGroup: 'connections',
    icon: '🤝',
  },
  CONNECTION_ACCEPTED: {
    label: 'Connection Accepted',
    filterGroup: 'connections',
    icon: '✅',
  },
  ENGAGEMENT: {
    label: 'Post & Project Activity',
    filterGroup: 'activity',
    icon: '❤️',
  },
  PROJECT_INTERACTION: {
    label: 'Project Collaboration',
    filterGroup: 'activity',
    icon: '🚀',
  },
  OFFICIAL_ANNOUNCEMENT: {
    label: 'Campus Announcement',
    filterGroup: 'announcements',
    icon: '📢',
  },
  COMMUNITY_MEMBERSHIP_REQUEST: {
    label: 'Join Request',
    filterGroup: 'connections',
    icon: '🙋',
  },
  COMMUNITY_MEMBERSHIP_APPROVED: {
    label: 'Membership Approved',
    filterGroup: 'announcements',
    icon: '✅',
  },
  COMMUNITY_MEMBERSHIP_REJECTED: {
    label: 'Membership Update',
    filterGroup: 'announcements',
    icon: '📣',
  },
  COMMUNITY_REQUEST_APPROVED: {
    label: 'Community Request Approved',
    filterGroup: 'announcements',
    icon: '✅',
  },
  COMMUNITY_REQUEST_REJECTED: {
    label: 'Community Request Update',
    filterGroup: 'announcements',
    icon: '📣',
  },
  HACKATHON_JOIN_REQUEST: {
    label: 'Hackathon Join Request',
    filterGroup: 'events',
    icon: '👥',
  },
  HACKATHON_JOIN_ACCEPTED: {
    label: 'Hackathon Request Accepted',
    filterGroup: 'events',
    icon: '✅',
  },
  HACKATHON_JOIN_REJECTED: {
    label: 'Hackathon Request Update',
    filterGroup: 'events',
    icon: '📣',
  },
  HACKATHON_TEAM_FULL: {
    label: 'Hackathon Team Update',
    filterGroup: 'events',
    icon: '👥',
  },
  HACKATHON_TEAM_CLOSED: {
    label: 'Hackathon Team Update',
    filterGroup: 'events',
    icon: '👥',
  },
  FEED_POST: {
    label: 'Feed Update',
    filterGroup: 'activity',
    icon: '📝',
  },
  COMMUNITY_POST: {
    label: 'Community Post',
    filterGroup: 'announcements',
    icon: '🏛️',
  },
  POST_PINNED: {
    label: 'Pinned Post',
    filterGroup: 'announcements',
    icon: '📌',
  },
};

const INTERNAL_TARGET_PATTERNS = [
  /^\/$/,
  /^\/alumni\/?$/,
  /^\/alumni\/[^/]+$/,
  /^\/students\/?$/,
  /^\/students\/[^/]+$/,
  /^\/communities\/?$/,
  /^\/communities\/[^/]+$/,
  /^\/communities\/[^/]+\/manage$/,
  /^\/projects\/?$/,
  /^\/projects\/[^/]+$/,
  /^\/questions\/?$/,
  /^\/hackathons\/?$/,
  /^\/hackathons\/[^/]+$/,
  /^\/messages\/?$/,
  /^\/notifications\/?$/,
  /^\/profile\/?$/,
];

export function normalizeNotificationType(type) {
  return String(type || '').trim().toUpperCase();
}

export function getNotificationTypeMeta(type) {
  return (
    NOTIFICATION_TYPE_META[normalizeNotificationType(type)] || {
      label: 'Notification',
      filterGroup: 'activity',
      icon: '🔔',
    }
  );
}

export function resolveNotificationTargetUrl(targetUrl, currentUser) {
  const fallback = '/notifications';
  if (typeof targetUrl !== 'string') return fallback;

  const rawTarget = targetUrl.trim();
  if (
    !rawTarget.startsWith('/') ||
    rawTarget.startsWith('//') ||
    rawTarget.includes('\\') ||
    /[\u0000-\u001f]/.test(rawTarget)
  ) {
    return fallback;
  }

  let parsed;
  try {
    parsed = new URL(rawTarget, 'https://vistara.invalid');
  } catch {
    return fallback;
  }
  if (parsed.origin !== 'https://vistara.invalid') return fallback;

  let pathname = parsed.pathname;
  if (pathname === '/home') pathname = '/';
  if (pathname === '/community/dashboard') {
    if (currentUser?.role !== 'community' || !currentUser.communityId) return fallback;
    pathname = `/communities/${encodeURIComponent(currentUser.communityId)}/manage`;
  }

  if (!INTERNAL_TARGET_PATTERNS.some((pattern) => pattern.test(pathname))) {
    return fallback;
  }
  if (pathname.startsWith('/hackathons') && currentUser?.role !== 'student') {
    return fallback;
  }

  return `${pathname}${parsed.search}${parsed.hash}`;
}
