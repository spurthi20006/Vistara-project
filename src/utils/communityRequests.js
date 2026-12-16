import { isValidEmail } from './userManagement.js';

export const COMMUNITY_REQUEST_STATUS = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
};

export const COMMUNITY_CATEGORIES = [
  'Technical',
  'Engineering',
  'Research',
  'Design',
  'Cultural',
  'Sports',
  'Software',
  'Hardware',
  'Social & Outreach',
  'Campus Club',
];

export function normalizeCommunityRequestStatus(record) {
  const raw = String(record?.status || '').trim().toUpperCase();
  if (raw === COMMUNITY_REQUEST_STATUS.APPROVED) return COMMUNITY_REQUEST_STATUS.APPROVED;
  if (raw === COMMUNITY_REQUEST_STATUS.REJECTED) return COMMUNITY_REQUEST_STATUS.REJECTED;
  return COMMUNITY_REQUEST_STATUS.PENDING;
}

/**
 * Strips any accidental credential properties so requests exposed to React UI
 * or admin views can never leak passwords, salts, or hashes.
 */
export function sanitizeCommunityRequest(request) {
  if (!request) return null;
  const {
    password: _pw,
    confirmPassword: _cpw,
    passwordSalt: _salt,
    passwordHash: _hash,
    ...safeRest
  } = request;
  return {
    ...safeRest,
    status: normalizeCommunityRequestStatus(request),
  };
}

export function canManageCommunity(community, user) {
  if (!community || !user || community.deletedAt) return false;
  if (user.accountStatus === 'SUSPENDED') return false;

  if (user.role === 'community') {
    return (
      community.id === user.id ||
      (Boolean(user.communityId) && community.id === user.communityId) ||
      (Boolean(community.email) &&
        Boolean(user.email) &&
        community.email.trim().toLowerCase() === user.email.trim().toLowerCase())
    );
  }

  if (user.role === 'student') {
    if (Array.isArray(community.managerIds) && community.managerIds.includes(user.id)) {
      return true;
    }
    if (
      Array.isArray(community.managers) &&
      community.managers.some((m) => m?.userId === user.id)
    ) {
      return true;
    }
    if (community.initialManagerId && community.initialManagerId === user.id) {
      return true;
    }
  }

  return false;
}

export function computeCommunityRequestStats(requests = []) {
  let pending = 0;
  let approved = 0;
  let rejected = 0;

  for (const req of requests || []) {
    if (!req) continue;
    const status = normalizeCommunityRequestStatus(req);
    if (status === COMMUNITY_REQUEST_STATUS.APPROVED) approved += 1;
    else if (status === COMMUNITY_REQUEST_STATUS.REJECTED) rejected += 1;
    else pending += 1;
  }

  return {
    total: pending + approved + rejected,
    pending,
    approved,
    rejected,
  };
}

export function filterAndSortCommunityRequests(
  requests = [],
  { searchTerm = '', statusFilter = 'ALL', sortBy = 'newest' } = {}
) {
  const q = String(searchTerm || '').trim().toLowerCase();

  const filtered = (requests || [])
    .map(sanitizeCommunityRequest)
    .filter((req) => {
      if (!req) return false;
      if (statusFilter && statusFilter !== 'ALL' && req.status !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = [
          req.communityName,
          req.requesterName,
          req.requesterUsn,
          req.requesterDepartment,
          req.category,
          req.communityEmail,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

  return [...filtered].sort((a, b) => {
    if (sortBy === 'oldest') {
      const cmp = String(a.submittedAt || '').localeCompare(String(b.submittedAt || ''));
      return cmp !== 0 ? cmp : a.communityName.localeCompare(b.communityName);
    }
    if (sortBy === 'name-asc') {
      return a.communityName.localeCompare(b.communityName, undefined, { sensitivity: 'base' });
    }
    if (sortBy === 'name-desc') {
      return b.communityName.localeCompare(a.communityName, undefined, { sensitivity: 'base' });
    }
    const cmp = String(b.submittedAt || '').localeCompare(String(a.submittedAt || ''));
    return cmp !== 0 ? cmp : a.communityName.localeCompare(b.communityName);
  });
}

export function validateCommunityRequestForm(
  formData,
  {
    requesterEmail = '',
  } = {}
) {
  const errors = {};

  const name = String(formData?.communityName || '').trim();
  if (name.length < 2 || name.length > 150) {
    errors.communityName = 'Community name must be between 2 and 150 characters.';
  }

  const category = String(formData?.category || '').trim();
  if (!category || category.length > 80) {
    errors.category = 'Select a community category of no more than 80 characters.';
  }

  const description = String(formData?.description || '').trim();
  if (description.length < 20 || description.length > 2000) {
    errors.description = 'Description must be between 20 and 2000 characters.';
  }

  const purpose = String(formData?.purpose || '').trim();
  if (purpose.length < 10 || purpose.length > 2000) {
    errors.purpose = 'Purpose must be between 10 and 2000 characters.';
  }

  const proposedActivities = String(formData?.proposedActivities || '').trim();
  if (proposedActivities.length < 10 || proposedActivities.length > 2000) {
    errors.proposedActivities = 'Proposed activities must be between 10 and 2000 characters.';
  }

  const logoUrl = String(formData?.logo || '').trim();
  if (logoUrl && !/^(https?:\/\/|\/images\/)/i.test(logoUrl)) {
    errors.logo = 'Enter a valid image URL (https://...) or leave blank to use an auto-monogram.';
  }

  const communityEmail = String(formData?.communityEmail || '').trim().toLowerCase();
  const normalizedRequesterEmail = String(requesterEmail || '').trim().toLowerCase();

  if (!communityEmail || !isValidEmail(communityEmail)) {
    errors.communityEmail = 'Enter a valid dedicated email address for the community account.';
  } else if (normalizedRequesterEmail && communityEmail === normalizedRequesterEmail) {
    errors.communityEmail =
      'Community email must be separate from your personal Vistara student email.';
  }

  const password = String(formData?.password || '');
  const confirmPassword = String(formData?.confirmPassword || '');

  if (password.length < 8 || password.length > 128) {
    errors.password = 'Community password must be between 8 and 128 characters.';
  }
  if (confirmPassword !== password) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  return errors;
}
