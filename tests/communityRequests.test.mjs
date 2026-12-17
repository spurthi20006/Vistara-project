import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCommunityRequestPayload,
  mapCommunityDashboard,
  mapCommunityDetail,
  mapCommunityRequest,
  mapCommunitySummary,
} from '../src/services/communityService.js';
import {
  COMMUNITY_REQUEST_STATUS,
  validateCommunityRequestForm,
} from '../src/utils/communityRequests.js';

const ROOT_DIR = process.cwd();

function readSource(relativePath) {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8');
}

test('community request payload uses the backend DTO and never includes legacy department/password fields', () => {
  const payload = buildCommunityRequestPayload(
    {
      communityName: 'Campus AI Guild',
      category: 'Technical',
      description: 'A student group exploring practical applications of artificial intelligence.',
      purpose: 'Build applied AI knowledge across campus.',
      proposedActivities: 'Host lectures, peer workshops, and collaborative projects.',
      logo: 'https://example.test/ai.png',
      location: 'Main Campus',
      meetingSchedule: 'Weekly',
      communityEmail: 'ai.guild@example.test',
      password: 'StrongCommunityPassword',
      confirmPassword: 'StrongCommunityPassword',
    },
    { branchCode: 'CSE' }
  );

  assert.equal(payload.branchCode, 'CSE');
  assert.equal(payload.communityPassword, 'StrongCommunityPassword');
  assert.equal(payload.logoUrl, 'https://example.test/ai.png');
  assert.equal('department' in payload, false);
  assert.equal('password' in payload, false);
  assert.equal('confirmPassword' in payload, false);
});

test('community request validation matches backend lengths and rejects Base64 logo data', () => {
  const baseForm = {
    communityName: 'AI',
    category: 'Technical',
    description: 'A practical AI community for campus students.',
    purpose: 'Build applied AI knowledge.',
    proposedActivities: 'Hold workshops and guest lectures.',
    logo: '',
    communityEmail: 'ai.guild@example.test',
    password: 'StrongCommunityPassword',
    confirmPassword: 'StrongCommunityPassword',
  };

  assert.deepEqual(validateCommunityRequestForm(baseForm), {});
  assert.ok(
    validateCommunityRequestForm({
      ...baseForm,
      description: 'Too short',
      purpose: 'Too short',
      proposedActivities: 'Too short',
      logo: 'data:image/png;base64,abc',
      password: 'short',
    }).description
  );
  assert.ok(
    validateCommunityRequestForm({
      ...baseForm,
      description: 'A'.repeat(2001),
      proposedActivities: 'A'.repeat(2001),
    }).description
  );
});

test('community list and detail DTO adapters preserve membership state and backend detail fields', () => {
  const summary = mapCommunitySummary({
    id: 'community-1',
    name: 'Campus AI Guild',
    category: 'Technical',
    branchCode: 'CSE',
    logoUrl: 'https://example.test/ai.png',
    description: 'A practical AI community for campus students.',
    leadName: 'Community Account',
    membersCount: 12,
    myMembershipStatus: 'PENDING',
  });
  assert.equal(summary.membershipStatus, 'PENDING');
  assert.equal(summary.joined, false);
  assert.equal(summary.branchCode, 'CSE');
  assert.equal(mapCommunitySummary({ myMembershipStatus: 'APPROVED' }).joined, true);

  const detail = mapCommunityDetail({
    community: {
      id: 'community-1',
      name: 'Campus AI Guild',
      myMembershipStatus: 'APPROVED',
    },
    purpose: 'Build applied AI knowledge.',
    proposedActivities: 'Host lectures and workshops.',
    upcomingEvents: [
      { id: 'event-1', title: 'AI Workshop', eventDate: '2026-07-12', eventTime: '17:00', status: 'UPCOMING' },
    ],
    announcements: [{ id: 'ann-1', title: 'Room update', status: 'PUBLISHED' }],
    discussions: [{ id: 'disc-1', subject: 'Workshop topic', discussionType: 'QUERY', status: 'IN_REVIEW' }],
  });
  assert.equal(detail.purpose, 'Build applied AI knowledge.');
  assert.equal(detail.upcomingEvents[0].date, '2026-07-12');
  assert.equal(detail.announcements[0].status, 'Published');
  assert.equal(detail.discussions[0].status, 'In Review');
});

test('community dashboard DTO adapter maps all backend sections and enum labels for existing UI', () => {
  const dashboard = mapCommunityDashboard({
    community: { id: 'community-1', name: 'Campus AI Guild', myMembershipStatus: 'OWNER' },
    members: [
      {
        id: 'member-1',
        studentUserId: 'student-1',
        memberName: 'Asha Rao',
        memberEmail: 'asha@example.test',
        memberRole: 'Member',
        memberStatus: 'ACTIVE',
        applicationStatus: 'APPROVED',
      },
    ],
    joinRequests: [
      {
        id: 'request-1',
        memberName: 'Ravi Das',
        memberEmail: 'ravi@example.test',
        applicationStatus: 'PENDING',
        applicationMessage: 'I would like to join.',
      },
    ],
    announcements: [{ id: 'ann-1', status: 'SCHEDULED', title: 'Workshop', content: 'Details' }],
    events: [{
      id: 'event-1',
      eventDate: '2026-07-12',
      status: 'UPCOMING',
      registrations: [{ id: 'reg-1', attendanceStatus: 'CHECKED_IN', memberName: 'Asha Rao' }],
    }],
    tasks: [{ id: 'task-1', priority: 'HIGH', status: 'IN_PROGRESS', assigneeName: 'Asha Rao' }],
    discussions: [{ id: 'disc-1', discussionType: 'SUGGESTION', status: 'IN_REVIEW' }],
    resources: [{ id: 'resource-1', externalUrl: 'https://example.test/guide.pdf' }],
    meetings: [{ id: 'meeting-1', meetingDate: '2026-07-10', status: 'SCHEDULED' }],
    activityLog: [{ id: 'activity-1', actorName: 'Campus AI Guild', createdAt: '2026-07-01T10:00:00Z' }],
  });

  assert.equal(dashboard.members[0].studentId, 'student-1');
  assert.equal(dashboard.members[0].status, 'Active');
  assert.equal(dashboard.joinRequests[0].message, 'I would like to join.');
  assert.equal(dashboard.announcements[0].status, 'Scheduled');
  assert.equal(dashboard.events[0].registrations[0].status, 'Checked In');
  assert.equal(dashboard.tasks[0].status, 'In Progress');
  assert.equal(dashboard.discussions[0].type, 'Suggestion');
  assert.equal(dashboard.resources[0].url, 'https://example.test/guide.pdf');
  assert.equal(dashboard.meetings[0].date, '2026-07-10');
  assert.equal(dashboard.activityLog[0].actor, 'Campus AI Guild');
});

test('community request adapters use actual response fields and do not expose credentials', () => {
  const request = mapCommunityRequest(
    {
      id: 'request-1',
      communityName: 'Campus AI Guild',
      status: 'APPROVED',
      requesterBranchCode: 'CSE',
      reviewedBy: 'admin-1',
      communityPassword: 'must-not-appear',
    },
    { id: 'student-1', name: 'Asha Rao', email: 'asha@example.test', branchCode: 'CSE' }
  );

  assert.equal(request.status, COMMUNITY_REQUEST_STATUS.APPROVED);
  assert.equal(request.requesterUserId, 'student-1');
  assert.equal(request.requesterDepartment, 'CSE');
  assert.equal(request.reviewedBy.name, 'admin-1');
  assert.equal('communityPassword' in request, false);
});

test('Community features use backend services and avoid seeded dashboard and Base64 upload paths', () => {
  const communitiesPage = readSource('src/pages/CommunitiesPage.jsx');
  const dashboardHook = readSource('src/hooks/useCommunityDashboard.js');
  const dashboard = readSource('src/components/community/CommunityDashboard.jsx');
  const service = readSource('src/services/communityService.js');
  const communityUploads = [
    readSource('src/components/community/AnnouncementsAndDiscussions.jsx'),
    readSource('src/components/community/EventsResourcesMeetings.jsx'),
    readSource('src/components/community/CommunityRequestModal.jsx'),
  ].join('\n');
  const appData = readSource('src/context/AppDataContext.jsx');

  assert.ok(communitiesPage.includes('listCommunities'));
  assert.ok(communitiesPage.includes('getMyCommunityRequests'));
  assert.ok(communitiesPage.includes('branchCode'));
  assert.ok(dashboardHook.includes('getCommunityDashboard'));
  assert.ok(service.includes("apiClient.get('/community-requests/mine')"));
  assert.ok(service.includes("apiClient.get('/admin/community-requests'"));
  assert.ok(service.includes("DASHBOARD_BASE}/events/${eventId}/registrations/${registrationId}"));
  assert.ok(service.includes("apiClient.post(`${DASHBOARD_BASE}/resources`"));
  assert.ok(service.includes("apiClient.get(COMMUNITY_BASE, { params })"));
  assert.equal(dashboardHook.includes('useLocalStorage'), false);
  assert.equal(dashboardHook.includes('communityDashboardSeed'), false);
  assert.ok(dashboard.includes("currentUser?.role !== 'community'"));
  assert.equal(/FileReader|readAsDataURL/.test(communityUploads), false);
  assert.ok(appData.includes("removeItem('vistara-community-requests-v1')"));
  assert.ok(appData.includes("removeItem('vistara-community-credentials-v1')"));
});

test('Admin Community Requests table wrapper enables horizontal scrolling so Actions stay accessible', () => {
  const css = readSource('src/components/admin/UserManagementPanel.css');
  const panel = readSource('src/components/admin/CommunityRequestsPanel.jsx');

  const wrapMatch = css.match(/\.um-table-wrap\s*\{([^}]*)\}/);
  assert.ok(wrapMatch, '.um-table-wrap rule must exist');
  assert.match(wrapMatch[1], /overflow-x:\s*auto/);
  assert.match(wrapMatch[1], /-webkit-overflow-scrolling:\s*touch/);

  assert.ok(panel.includes('className="um-table-wrap"'));
  assert.ok(panel.includes('>Actions</th>'));
  assert.ok(panel.includes('View Details'));
  assert.ok(panel.includes('Approve'));
  assert.ok(panel.includes('Reject'));
});
