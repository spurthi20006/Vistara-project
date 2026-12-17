import { apiClient } from './apiClient.js';

const COMMUNITY_BASE = '/communities';
const DASHBOARD_BASE = '/community';

function toTitleCase(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function normalizeMembershipStatus(value) {
  const status = String(value || 'NONE').trim().toUpperCase();
  return ['PENDING', 'APPROVED', 'REJECTED', 'OWNER'].includes(status) ? status : 'NONE';
}

function externalHttpUrl(value) {
  const url = String(value || '').trim();
  return /^https?:\/\//i.test(url) ? url : '';
}

function mapRegistration(registration = {}) {
  return {
    id: registration.id,
    studentId: registration.studentUserId || '',
    memberName: registration.memberName || '',
    email: registration.memberEmail || '',
    status: toTitleCase(registration.attendanceStatus || 'REGISTERED'),
    createdAt: registration.createdAt || '',
  };
}

function mapEvent(event = {}) {
  return {
    id: event.id,
    title: event.title || '',
    date: event.eventDate || event.date || '',
    time: event.eventTime || event.time || '',
    venue: event.venue || '',
    location: event.venue || '',
    capacity: Number(event.capacity) || 0,
    description: event.description || '',
    status: toTitleCase(event.status || 'UPCOMING'),
    registrations: Array.isArray(event.registrations)
      ? event.registrations.map(mapRegistration)
      : [],
  };
}

function mapAnnouncement(announcement = {}) {
  return {
    id: announcement.id,
    title: announcement.title || '',
    content: announcement.content || '',
    audience: announcement.audience || 'All Members',
    status: toTitleCase(announcement.status || 'PUBLISHED'),
    scheduledFor: announcement.scheduledFor || '',
    pinned: Boolean(announcement.pinned),
    views: Number(announcement.viewsCount) || 0,
    createdAt: announcement.createdAt || '',
    feedPostId: announcement.feedPostId || null,
  };
}

function mapDiscussion(discussion = {}) {
  return {
    id: discussion.id,
    author: discussion.authorName || '',
    authorRole: discussion.authorRoleLabel || '',
    type: toTitleCase(discussion.discussionType || 'QUERY'),
    subject: discussion.subject || '',
    message: discussion.message || '',
    status: toTitleCase(discussion.status || 'OPEN'),
    reply: discussion.reply || '',
    createdAt: discussion.createdAt || '',
  };
}

export function mapCommunitySummary(summary = {}) {
  const membershipStatus = normalizeMembershipStatus(summary.myMembershipStatus);
  return {
    id: summary.id,
    name: summary.name || '',
    category: summary.category || '',
    branchCode: summary.branchCode || '',
    logo: externalHttpUrl(summary.logoUrl) || (String(summary.logoUrl || '').startsWith('/images/') ? summary.logoUrl : ''),
    logoStoragePath: summary.logoStoragePath || '',
    avatar: externalHttpUrl(summary.logoUrl) || (String(summary.logoUrl || '').startsWith('/images/') ? summary.logoUrl : ''),
    banner: externalHttpUrl(summary.bannerUrl) || (String(summary.bannerUrl || '').startsWith('/images/') ? summary.bannerUrl : ''),
    bannerStoragePath: summary.bannerStoragePath || '',
    description: summary.description || '',
    bio: summary.description || '',
    lead: summary.leadName || '',
    location: summary.location || '',
    meetingSchedule: summary.meetingSchedule || '',
    tags: Array.isArray(summary.tags) ? summary.tags : [],
    membersCount: Number(summary.membersCount) || 0,
    membershipStatus,
    joined: membershipStatus === 'APPROVED' || membershipStatus === 'OWNER',
    createdAt: summary.createdAt || '',
  };
}

export function mapCommunityDetail(detail = {}) {
  const community = mapCommunitySummary(detail.community || {});
  return {
    ...community,
    purpose: detail.purpose || '',
    proposedActivities: detail.proposedActivities || '',
    upcomingEvents: Array.isArray(detail.upcomingEvents)
      ? detail.upcomingEvents.map(mapEvent)
      : [],
    announcements: Array.isArray(detail.announcements)
      ? detail.announcements.map(mapAnnouncement)
      : [],
    discussions: Array.isArray(detail.discussions)
      ? detail.discussions.map(mapDiscussion)
      : [],
  };
}

export function mapCommunityRequest(request = {}, requester = {}) {
  const {
    password: _password,
    communityPassword: _communityPassword,
    passwordHash: _passwordHash,
    passwordSalt: _passwordSalt,
    ...safeRequest
  } = request;
  return {
    ...safeRequest,
    id: request.id,
    status: String(request.status || 'PENDING').toUpperCase(),
    logo: externalHttpUrl(request.logoUrl) || (String(request.logoUrl || '').startsWith('/images/') ? request.logoUrl : ''),
    requesterUserId: request.requesterUserId || requester.id || '',
    requesterName: request.requesterName || requester.name || '',
    requesterEmail: request.requesterEmail || requester.email || '',
    requesterUsn: request.requesterUsn || requester.usn || '',
    requesterDepartment:
      request.requesterBranchCode || request.branchCode || requester.branchCode || '',
    requesterYear: '',
    reviewedBy: request.reviewedBy
      ? { name: String(request.reviewedBy) }
      : null,
  };
}

export function mapCommunityDashboard(response = {}) {
  const members = Array.isArray(response.members) ? response.members : [];
  const joinRequests = Array.isArray(response.joinRequests) ? response.joinRequests : [];

  return {
    community: mapCommunitySummary(response.community || {}),
    stats: response.stats || {},
    members: members.map((member) => ({
      id: member.id,
      studentId: member.studentUserId || '',
      name: member.memberName || '',
      email: member.memberEmail || '',
      department: member.department || '',
      year: member.academicYear || '',
      role: member.memberRole || 'Member',
      responsibility: member.responsibility || '',
      status: toTitleCase(member.memberStatus || 'ACTIVE'),
      joinedAt: member.joinedAt || '',
      engagementScore: Number(member.engagementScore) || 0,
    })),
    joinRequests: joinRequests.map((member) => ({
      id: member.id,
      studentId: member.studentUserId || '',
      name: member.memberName || '',
      email: member.memberEmail || '',
      department: member.department || '',
      year: member.academicYear || '',
      role: member.memberRole || 'Member',
      responsibility: member.responsibility || '',
      message: member.applicationMessage || '',
      status: toTitleCase(member.applicationStatus || 'PENDING'),
      requestedAt: member.requestedAt || '',
    })),
    announcements: Array.isArray(response.announcements)
      ? response.announcements.map(mapAnnouncement)
      : [],
    events: Array.isArray(response.events) ? response.events.map(mapEvent) : [],
    tasks: Array.isArray(response.tasks)
      ? response.tasks.map((task) => ({
          id: task.id,
          title: task.title || '',
          assignee: task.assigneeName || '',
          assigneeUserId: task.assigneeUserId || '',
          priority: toTitleCase(task.priority || 'MEDIUM'),
          deadline: task.deadline || '',
          status: toTitleCase(task.status || 'PENDING'),
          notes: task.notes || '',
        }))
      : [],
    discussions: Array.isArray(response.discussions)
      ? response.discussions.map(mapDiscussion)
      : [],
    resources: Array.isArray(response.resources)
      ? response.resources.map((resource) => ({
          id: resource.id,
          title: resource.title || '',
          category: resource.category || 'Document',
          fileName: resource.fileName || 'External Link',
          fileSize: resource.fileSizeLabel || 'External Link',
          url: externalHttpUrl(resource.externalUrl),
          uploadedBy: resource.uploadedByName || '',
          uploadedAt: resource.uploadedAt || '',
          description: resource.description || '',
        }))
      : [],
    meetings: Array.isArray(response.meetings)
      ? response.meetings.map((meeting) => ({
          id: meeting.id,
          title: meeting.title || '',
          date: meeting.meetingDate || '',
          time: meeting.meetingTime || '',
          location: meeting.location || '',
          status: toTitleCase(meeting.status || 'SCHEDULED'),
          attendeesCount: Number(meeting.attendeesCount) || 0,
          agenda: Array.isArray(meeting.agenda) ? meeting.agenda : [],
          minutes: meeting.minutes || '',
          decisions: Array.isArray(meeting.decisions) ? meeting.decisions : [],
        }))
      : [],
    activityLog: Array.isArray(response.activityLog)
      ? response.activityLog.map((entry) => ({
          id: entry.id,
          category: entry.category || '',
          action: entry.action || '',
          detail: entry.detail || '',
          actor: entry.actorName || '',
          actorId: entry.actorUserId || '',
          timestamp: entry.createdAt || '',
        }))
      : [],
  };
}

export function buildCommunityRequestPayload(formData, currentUser = {}) {
  const logoUrl = String(formData.logo || '').trim();
  return {
    communityName: String(formData.communityName || '').trim(),
    category: String(formData.category || '').trim(),
    branchCode: String(formData.branchCode || currentUser.branchCode || '').trim() || null,
    description: String(formData.description || '').trim(),
    purpose: String(formData.purpose || '').trim(),
    proposedActivities: String(formData.proposedActivities || '').trim(),
    logoUrl:
      externalHttpUrl(logoUrl) || (logoUrl.startsWith('/images/') ? logoUrl : null),
    location: String(formData.location || '').trim() || null,
    meetingSchedule: String(formData.meetingSchedule || '').trim() || null,
    communityEmail: String(formData.communityEmail || '').trim(),
    communityPassword: String(formData.password || ''),
  };
}

export async function listCommunities(params = {}) {
  const page = await apiClient.get(COMMUNITY_BASE, { params });
  return {
    ...page,
    content: Array.isArray(page?.content) ? page.content.map(mapCommunitySummary) : [],
  };
}

export async function getCommunityDetails(id) {
  const detail = await apiClient.get(`${COMMUNITY_BASE}/${id}`);
  return detail ? mapCommunityDetail(detail) : null;
}

export function applyToJoinCommunity(id, message = '') {
  return apiClient.post(`${COMMUNITY_BASE}/${id}/memberships`, message ? { message } : {});
}

export function cancelOrLeaveCommunity(id) {
  return apiClient.delete(`${COMMUNITY_BASE}/${id}/memberships/me`);
}

export async function createCommunityRequest(formData, currentUser) {
  const payload = buildCommunityRequestPayload(formData, currentUser);
  return mapCommunityRequest(await apiClient.post('/community-requests', payload), currentUser);
}

export async function getMyCommunityRequests(currentUser) {
  const requests = await apiClient.get('/community-requests/mine');
  return Array.isArray(requests)
    ? requests.map((request) => mapCommunityRequest(request, currentUser))
    : [];
}

export async function listAdminCommunityRequests(params = {}) {
  const response = await apiClient.get('/admin/community-requests', { params });
  return {
    ...response,
    content: Array.isArray(response?.content)
      ? response.content.map((request) => mapCommunityRequest(request))
      : [],
  };
}

export async function getAdminCommunityRequest(id) {
  const request = await apiClient.get(`/admin/community-requests/${id}`);
  return mapCommunityRequest(request);
}

export async function approveCommunityRequest(id) {
  return mapCommunityRequest(await apiClient.post(`/admin/community-requests/${id}/approve`));
}

export async function rejectCommunityRequest(id, reason) {
  return mapCommunityRequest(
    await apiClient.post(`/admin/community-requests/${id}/reject`, { reason })
  );
}

export async function getCommunityDashboard() {
  return mapCommunityDashboard(await apiClient.get(`${DASHBOARD_BASE}/dashboard`));
}

export async function updateCommunityProfile(payload) {
  return mapCommunitySummary(await apiClient.put(`${DASHBOARD_BASE}/profile`, payload));
}

export function approveMembershipRequest(id, memberRole) {
  return apiClient.patch(`${DASHBOARD_BASE}/memberships/requests/${id}/approve`, { memberRole });
}

export function rejectMembershipRequest(id) {
  return apiClient.patch(`${DASHBOARD_BASE}/memberships/requests/${id}/reject`);
}

export function addCommunityMember(payload) {
  return apiClient.post(`${DASHBOARD_BASE}/members`, payload);
}

export function updateCommunityMember(id, payload) {
  return apiClient.put(`${DASHBOARD_BASE}/members/${id}`, payload);
}

export function removeCommunityMember(id) {
  return apiClient.delete(`${DASHBOARD_BASE}/members/${id}`);
}

export function saveCommunityAnnouncement(id, payload) {
  return id
    ? apiClient.put(`${DASHBOARD_BASE}/internal-announcements/${id}`, payload)
    : apiClient.post(`${DASHBOARD_BASE}/internal-announcements`, payload);
}

export function deleteCommunityAnnouncement(id) {
  return apiClient.delete(`${DASHBOARD_BASE}/internal-announcements/${id}`);
}

export function saveCommunityEvent(id, payload) {
  return id
    ? apiClient.put(`${DASHBOARD_BASE}/events/${id}`, payload)
    : apiClient.post(`${DASHBOARD_BASE}/events`, payload);
}

export function deleteCommunityEvent(id) {
  return apiClient.delete(`${DASHBOARD_BASE}/events/${id}`);
}

export function addCommunityEventRegistration(eventId, payload) {
  return apiClient.post(`${DASHBOARD_BASE}/events/${eventId}/registrations`, payload);
}

export function updateCommunityEventRegistration(eventId, registrationId, payload) {
  return apiClient.patch(
    `${DASHBOARD_BASE}/events/${eventId}/registrations/${registrationId}`,
    payload
  );
}

export function saveCommunityTask(id, payload) {
  return id
    ? apiClient.put(`${DASHBOARD_BASE}/tasks/${id}`, payload)
    : apiClient.post(`${DASHBOARD_BASE}/tasks`, payload);
}

export function updateCommunityTaskStatus(id, status) {
  return apiClient.patch(`${DASHBOARD_BASE}/tasks/${id}/status`, { status });
}

export function deleteCommunityTask(id) {
  return apiClient.delete(`${DASHBOARD_BASE}/tasks/${id}`);
}

export function createCommunityDiscussion(payload) {
  return apiClient.post(`${DASHBOARD_BASE}/discussions`, payload);
}

export function updateCommunityDiscussion(id, payload) {
  return apiClient.patch(`${DASHBOARD_BASE}/discussions/${id}`, payload);
}

export function addCommunityResource(payload) {
  return apiClient.post(`${DASHBOARD_BASE}/resources`, payload);
}

export function deleteCommunityResource(id) {
  return apiClient.delete(`${DASHBOARD_BASE}/resources/${id}`);
}

export function saveCommunityMeeting(id, payload) {
  return id
    ? apiClient.put(`${DASHBOARD_BASE}/meetings/${id}`, payload)
    : apiClient.post(`${DASHBOARD_BASE}/meetings`, payload);
}

export function deleteCommunityMeeting(id) {
  return apiClient.delete(`${DASHBOARD_BASE}/meetings/${id}`);
}
