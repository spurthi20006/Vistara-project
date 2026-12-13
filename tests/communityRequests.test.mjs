import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  INITIAL_ALUMNI,
  INITIAL_COMMUNITIES,
  INITIAL_STUDENTS,
} from '../src/data/mockData.js';
import {
  generateSaltHex,
  hashAdminPassword,
  verifyAdminPassword,
} from '../src/utils/adminAuth.js';
import { ACCOUNT_STATUS, buildUnifiedUsersList, paginateUsers } from '../src/utils/userManagement.js';
import {
  COMMUNITY_REQUEST_STATUS,
  canManageCommunity,
  computeCommunityRequestStats,
  filterAndSortCommunityRequests,
  sanitizeCommunityRequest,
  validateCommunityRequestForm,
} from '../src/utils/communityRequests.js';

const ROOT_DIR = process.cwd();

function readSource(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

function createCommunityRequestHarness() {
  let communities = INITIAL_COMMUNITIES.map((c) => ({ ...c }));
  let requests = [];
  const credentialsByReqId = {};
  const notificationsByUser = {};
  const adminActor = {
    id: 'adm-primary',
    name: 'Vistara Chief Admin',
    email: 'admin@vistara.edu.in',
    role: 'admin',
  };
  const studentActor = {
    id: 'stu-kabir-sharma',
    name: 'Kabir Sharma',
    email: 'kabir.sharma@vistara.edu.in',
    role: 'student',
    usn: '1IP22CS042',
    department: 'Computer Science & Engineering',
    year: '4th Year B.E',
  };
  const existingUsers = buildUnifiedUsersList({
    students: INITIAL_STUDENTS,
    alumni: INITIAL_ALUMNI,
    communities,
    adminAccounts: [adminActor],
  });

  const submitRequest = async (formData, actor = studentActor) => {
    const errors = validateCommunityRequestForm(formData, {
      requesterEmail: actor.email,
      existingUsers,
      existingRequests: requests,
    });
    if (Object.keys(errors).length > 0) {
      const err = new Error(Object.values(errors)[0]);
      err.fieldErrors = errors;
      throw err;
    }

    const requestId = `creq-${Date.now()}-${requests.length}`;
    const email = formData.communityEmail.trim().toLowerCase();
    const salt = generateSaltHex(16);
    const hash = await hashAdminPassword(formData.password, salt);

    credentialsByReqId[requestId] = {
      requestId,
      communityId: '',
      email,
      passwordSalt: salt,
      passwordHash: hash,
      active: false,
    };

    const req = {
      id: requestId,
      communityName: formData.communityName.trim(),
      category: formData.category.trim(),
      description: formData.description.trim(),
      purpose: formData.purpose.trim(),
      proposedActivities: formData.proposedActivities.trim(),
      logo: (formData.logo || '').trim(),
      location: (formData.location || 'Main Campus').trim(),
      meetingSchedule: (formData.meetingSchedule || 'Weekly').trim(),
      communityEmail: email,
      requesterUserId: actor.id,
      requesterName: actor.name,
      requesterEmail: actor.email,
      requesterUsn: actor.usn || '',
      requesterDepartment: actor.department || '',
      requesterYear: actor.year || '',
      status: COMMUNITY_REQUEST_STATUS.PENDING,
      submittedAt: '2026-12-12T15:30:00.000Z',
      reviewedAt: '',
      reviewedBy: null,
      rejectionReason: '',
      approvedCommunityId: '',
    };
    requests = [req, ...requests];
    return sanitizeCommunityRequest(req);
  };

  const approveRequest = (requestId, actor = adminActor) => {
    const req = requests.find((r) => r.id === requestId);
    if (!req) throw new Error('Not found');
    if (req.requesterUserId === actor.id || req.requesterEmail === actor.email) {
      throw new Error('Self-approval prohibited.');
    }
    if (req.status !== COMMUNITY_REQUEST_STATUS.PENDING || req.approvedCommunityId) {
      throw new Error('Already processed.');
    }

    const comId = `com-approved-${requests.length}`;
    const newCommunity = {
      id: comId,
      requestId,
      name: req.communityName,
      email: req.communityEmail,
      category: req.category,
      purpose: req.purpose,
      proposedActivities: req.proposedActivities,
      lead: req.requesterName,
      initialManagerId: req.requesterUserId,
      managerIds: [req.requesterUserId],
      managers: [
        {
          userId: req.requesterUserId,
          name: req.requesterName,
          roleLabel: 'Initial Community Manager',
        },
      ],
      accountStatus: ACCOUNT_STATUS.ACTIVE,
    };
    communities = [newCommunity, ...communities];
    credentialsByReqId[requestId] = {
      ...credentialsByReqId[requestId],
      communityId: comId,
      active: true,
    };
    requests = requests.map((r) =>
      r.id === requestId
        ? {
            ...r,
            status: COMMUNITY_REQUEST_STATUS.APPROVED,
            reviewedAt: '2026-12-12T15:35:00.000Z',
            reviewedBy: actor,
            approvedCommunityId: comId,
          }
        : r
    );
    notificationsByUser[req.requesterUserId] = [
      { title: `Approved: ${req.communityName}`, targetUrl: `/communities/${comId}` },
      ...(notificationsByUser[req.requesterUserId] || []),
    ];
    return newCommunity;
  };

  const rejectRequest = (requestId, reason, actor = adminActor) => {
    if (!reason || reason.trim().length < 5) {
      throw new Error('Rejection reason required.');
    }
    const req = requests.find((r) => r.id === requestId);
    if (!req || req.status !== COMMUNITY_REQUEST_STATUS.PENDING) {
      throw new Error('Cannot reject non-pending request.');
    }
    requests = requests.map((r) =>
      r.id === requestId
        ? {
            ...r,
            status: COMMUNITY_REQUEST_STATUS.REJECTED,
            rejectionReason: reason.trim(),
            reviewedAt: '2026-12-12T15:36:00.000Z',
            reviewedBy: actor,
          }
        : r
    );
    notificationsByUser[req.requesterUserId] = [
      { title: `Rejected: ${req.communityName}`, reason: reason.trim() },
      ...(notificationsByUser[req.requesterUserId] || []),
    ];
  };

  const authenticateCommunity = async (email, password) => {
    const normalized = email.trim().toLowerCase();
    const com = communities.find((c) => c.email === normalized && !c.deletedAt);
    if (!com) throw new Error('Community account is not active yet.');
    const cred = Object.values(credentialsByReqId).find((c) => c.communityId === com.id);
    if (!cred?.active) throw new Error('Credential inactive.');
    const ok = await verifyAdminPassword(password, cred.passwordSalt, cred.passwordHash);
    if (!ok) throw new Error('Invalid community credentials.');
    return { id: com.id, name: com.name, email: com.email, role: 'community' };
  };

  return {
    studentActor,
    adminActor,
    getCommunities: () => communities,
    getRequests: () => requests.map(sanitizeCommunityRequest),
    getCredentialsMap: () => credentialsByReqId,
    getNotifications: (uid) => notificationsByUser[uid] || [],
    submitRequest,
    approveRequest,
    rejectRequest,
    authenticateCommunity,
  };
}

test('Validation blocks missing fields, same personal email, weak passwords, and duplicate community emails', async () => {
  const h = createCommunityRequestHarness();

  // Required fields & personal email check
  const invalidErrors = validateCommunityRequestForm(
    {
      communityName: 'AI',
      category: '',
      description: 'short',
      purpose: 'bad',
      proposedActivities: 'none',
      communityEmail: h.studentActor.email,
      password: '123',
      confirmPassword: '456',
    },
    {
      requesterEmail: h.studentActor.email,
      existingUsers: buildUnifiedUsersList({ students: INITIAL_STUDENTS }),
      existingRequests: [],
    }
  );
  assert.ok(invalidErrors.communityName);
  assert.ok(invalidErrors.category);
  assert.ok(invalidErrors.description);
  assert.ok(invalidErrors.purpose);
  assert.ok(invalidErrors.proposedActivities);
  assert.ok(/separate from your personal/i.test(invalidErrors.communityEmail));
  assert.ok(invalidErrors.password);
  assert.ok(invalidErrors.confirmPassword);

  // Submit valid proposal
  await h.submitRequest({
    communityName: 'Cybersecurity & CTF Guild',
    category: 'Technical',
    description: 'Student-led campus security club focusing on defensive engineering and CTFs.',
    purpose: 'Build practical application security awareness among campus developers.',
    proposedActivities: 'Weekly CTF labs, threat-modeling clinics, and secure coding reviews.',
    communityEmail: 'cyber.guild@vistara.edu.in',
    password: 'StrongComPass#2026',
    confirmPassword: 'StrongComPass#2026',
  });

  // Duplicate email across active requests is rejected
  const dupReqErrors = validateCommunityRequestForm(
    {
      communityName: 'Cyber Club Two',
      category: 'Technical',
      description: 'Another cybersecurity group with duplicate email address.',
      purpose: 'Hands-on security engineering workshops across campus labs.',
      proposedActivities: 'Monthly security capture-the-flag scrimmages and talks.',
      communityEmail: 'CYBER.GUILD@vistara.edu.in',
      password: 'StrongComPass#2026',
      confirmPassword: 'StrongComPass#2026',
    },
    {
      requesterEmail: h.studentActor.email,
      existingUsers: [],
      existingRequests: h.getRequests(),
    }
  );
  assert.ok(/already PENDING/i.test(dupReqErrors.communityEmail));
});

test('Full request lifecycle: no exposed secrets, single creation on approval, manager permissions, dedicated login, and rejection flow', async () => {
  const h = createCommunityRequestHarness();

  const submitted1 = await h.submitRequest({
    communityName: 'Campus Cybersecurity Guild',
    category: 'Technical',
    description: 'Security engineering & Capture The Flag student society at Vistara.',
    purpose: 'Promote secure software design and ethical hacking education on campus.',
    proposedActivities: 'Weekly security clinics, Web/API hardening demos, annual hackathon CTF.',
    communityEmail: 'cyber.guild@vistara.edu.in',
    password: 'CyberGuild!2026',
    confirmPassword: 'CyberGuild!2026',
  });

  // 1. Auto-saved requester profile & credential privacy
  assert.equal(submitted1.requesterUserId, h.studentActor.id);
  assert.equal(submitted1.requesterUsn, '1IP22CS042');
  assert.equal(submitted1.status, COMMUNITY_REQUEST_STATUS.PENDING);
  assert.equal('password' in submitted1, false);
  assert.equal('passwordHash' in submitted1, false);
  assert.equal('passwordSalt' in submitted1, false);

  // Pending community cannot log in yet
  await assert.rejects(
    () => h.authenticateCommunity('cyber.guild@vistara.edu.in', 'CyberGuild!2026'),
    /not active yet/i
  );

  // 2. Self-approval blocked
  assert.throws(() => h.approveRequest(submitted1.id, h.studentActor), /Self-approval/);

  // 3. Approve once -> creates community, assigns Initial Community Manager, notifies requester, activates credentials
  const createdCommunity = h.approveRequest(submitted1.id);
  assert.equal(createdCommunity.email, 'cyber.guild@vistara.edu.in');
  assert.equal(createdCommunity.initialManagerId, h.studentActor.id);
  assert.ok(createdCommunity.managerIds.includes(h.studentActor.id));
  assert.equal(createdCommunity.managers[0].roleLabel, 'Initial Community Manager');

  // Student retains student role & gains manager permission exclusively for this approved community
  assert.equal(canManageCommunity(createdCommunity, h.studentActor), true);
  assert.equal(
    canManageCommunity(createdCommunity, { id: 'stu-meera-iyer', role: 'student' }),
    false
  );
  assert.equal(canManageCommunity(INITIAL_COMMUNITIES[1], h.studentActor), false);

  // Dedicated community login works ONLY with matching hashed credentials
  await assert.rejects(
    () => h.authenticateCommunity('cyber.guild@vistara.edu.in', 'WrongPassword99'),
    /Invalid community credentials/i
  );
  const comSession = await h.authenticateCommunity('cyber.guild@vistara.edu.in', 'CyberGuild!2026');
  assert.equal(comSession.role, 'community');
  assert.equal(comSession.id, createdCommunity.id);
  assert.equal(canManageCommunity(createdCommunity, comSession), true);

  // Duplicate approval blocked (community created strictly once)
  const countBefore = h.getCommunities().length;
  assert.throws(() => h.approveRequest(submitted1.id), /Already processed/i);
  assert.equal(h.getCommunities().length, countBefore);

  // 4. Reject flow requires reason, does NOT create community, notifies requester
  const submitted2 = await h.submitRequest({
    communityName: 'Campus Athletics Club',
    category: 'Sports',
    description: 'Track, badminton, and inter-hostel tournament organizing committee.',
    purpose: 'Coordinate campus fitness meetups and seasonal sports leagues.',
    proposedActivities: 'Weekend 5K runs, hostel cricket league, badminton ladders.',
    communityEmail: 'athletics@vistara.edu.in',
    password: 'SportsClub!2026',
    confirmPassword: 'SportsClub!2026',
  });
  assert.throws(() => h.rejectRequest(submitted2.id, 'no'), /reason required/i);
  h.rejectRequest(submitted2.id, 'Duplicate with Sports Council charter');
  assert.equal(
    h.getCommunities().some((c) => c.email === 'athletics@vistara.edu.in'),
    false
  );

  // Stats & Filters & Pagination
  const allReqs = h.getRequests();
  assert.deepEqual(computeCommunityRequestStats(allReqs), {
    total: 2,
    pending: 0,
    approved: 1,
    rejected: 1,
  });
  const rejectedOnly = filterAndSortCommunityRequests(allReqs, {
    statusFilter: COMMUNITY_REQUEST_STATUS.REJECTED,
  });
  assert.equal(rejectedOnly.length, 1);
  assert.equal(rejectedOnly[0].rejectionReason, 'Duplicate with Sports Council charter');
  assert.equal(paginateUsers(allReqs, 1, 8).items.length, 2);

  // Notifications delivered to requester for both approve & reject
  assert.equal(h.getNotifications(h.studentActor.id).length, 2);
});

test('Scope check: CommunityRequestsPanel mounted cleanly while student directories and removed admin tabs remain protected', () => {
  const adminDash = readSource('src/pages/AdminDashboardPage.jsx');
  const communitiesPage = readSource('src/pages/CommunitiesPage.jsx');
  const detailPage = readSource('src/pages/CommunityDetailPage.jsx');
  const reqModal = readSource('src/components/community/CommunityRequestModal.jsx');
  const adminReqDetail = readSource('src/components/admin/CommunityRequestDetailModal.jsx');

  assert.ok(adminDash.includes('<CommunityRequestsPanel />'));
  assert.equal(/key:\s*'communities'/.test(adminDash), false);
  assert.equal(/key:\s*'hackathons'/.test(adminDash), false);

  assert.ok(communitiesPage.includes('+ Request New Community'));
  assert.ok(detailPage.includes('Manage Community'));
  assert.equal(/label.*Owner/i.test(detailPage), false);

  // Admin modal must never reference passwordHash or passwordSalt
  assert.equal(/passwordHash|passwordSalt/i.test(adminReqDetail), false);
  assert.ok(reqModal.includes('PBKDF2-SHA256'));
});
