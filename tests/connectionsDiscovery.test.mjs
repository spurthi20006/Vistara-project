import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  applyConnectionResponse,
  canManageConnections,
  createConnectionService,
  removeConnectionFromOverview,
} from '../src/services/connectionService.js';
import {
  canDiscoverUsers,
  createUserDiscoveryService,
} from '../src/services/userDiscoveryService.js';
import { mapStudentProfileDetail } from '../src/services/profileService.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSource = (relativePath) =>
  fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8');

const studentResponse = {
  userId: 'student-1',
  fullName: 'A Student',
  avatarUrl: '/avatar.png',
  usn: 'USN-1',
  branchCode: 'CSE',
  branchName: 'Computer Science',
  academicYear: '3rd Year B.E',
  graduationYear: 2027,
  bio: 'Backend developer',
  skills: ['Java'],
  lookingForTeam: true,
  verificationStatus: 'VERIFIED',
};

const alumniResponse = {
  userId: 'alumni-1',
  fullName: 'An Alumni',
  avatarUrl: '/alumni.png',
  branchCode: 'ECE',
  branchName: 'Electronics',
  graduationYear: 2022,
  company: 'Example Inc.',
  jobRole: 'Engineer',
  location: 'Bengaluru',
  skills: ['Kotlin'],
  mentorshipTopics: ['Career planning'],
  verificationStatus: 'APPROVED',
};

test('Student discovery sends supported filters and does not expose the unscoped teammate flag', async () => {
  const calls = [];
  const service = createUserDiscoveryService({
    async get(endpoint, options) {
      calls.push({ endpoint, options });
      return {
        content: [studentResponse],
        number: 1,
        size: 12,
        totalElements: 25,
        totalPages: 3,
        first: false,
        last: false,
      };
    },
  });

  const page = await service.listStudents('STUDENT', {
    search: 'Java',
    branchCode: 'CSE',
    academicYear: '3rd Year B.E',
    skill: 'Java',
    verificationStatus: 'VERIFIED',
    lookingForTeam: true,
    page: 1,
    size: 12,
  });

  assert.deepEqual(calls, [{
    endpoint: '/users/students',
    options: {
      params: {
        search: 'Java',
        branchCode: 'CSE',
        academicYear: '3rd Year B.E',
        skill: 'Java',
        verificationStatus: 'VERIFIED',
        page: 1,
        size: 12,
        excludeSelf: true,
      },
    },
  }]);
  assert.equal(page.page, 1);
  assert.equal(page.totalPages, 3);
  assert.equal(page.content[0].id, 'student-1');
  assert.equal(page.content[0].department, 'Computer Science');
  assert.equal(page.content[0].verificationStatus, 'VERIFIED');
  assert.equal('lookingForTeam' in page.content[0], false);
});

test('Alumni discovery sends its supported filters and maps actual summary fields', async () => {
  const calls = [];
  const service = createUserDiscoveryService({
    async get(endpoint, options) {
      calls.push({ endpoint, options });
      return {
        content: [alumniResponse],
        number: 0,
        size: 12,
        totalElements: 1,
        totalPages: 1,
        first: true,
        last: true,
      };
    },
  });

  const page = await service.listAlumni('ALUMNI', {
    search: 'Engineer',
    branchCode: 'ECE',
    graduationYear: '2022',
    skill: 'Kotlin',
    verificationStatus: 'APPROVED',
    page: 0,
    size: 12,
  });

  assert.deepEqual(calls[0], {
    endpoint: '/users/alumni',
    options: {
      params: {
        search: 'Engineer',
        branchCode: 'ECE',
        graduationYear: '2022',
        skill: 'Kotlin',
        verificationStatus: 'APPROVED',
        page: 0,
        size: 12,
        excludeSelf: true,
      },
    },
  });
  assert.equal(page.content[0].role, 'Engineer');
  assert.equal(page.content[0].company, 'Example Inc.');
  assert.deepEqual(page.content[0].mentorshipTopics, ['Career planning']);
});

test('only Student and Alumni roles may call discovery and connection APIs', async () => {
  assert.equal(canDiscoverUsers('STUDENT'), true);
  assert.equal(canDiscoverUsers('alumni'), true);
  assert.equal(canDiscoverUsers('COMMUNITY'), false);
  assert.equal(canManageConnections('STUDENT'), true);
  assert.equal(canManageConnections('ALUMNI'), true);
  assert.equal(canManageConnections('COMMUNITY'), false);
  assert.equal(canManageConnections('ADMIN'), false);

  let calls = 0;
  const discovery = createUserDiscoveryService({
    async get() {
      calls += 1;
    },
  });
  const connections = createConnectionService({
    async get() {
      calls += 1;
    },
  });

  await assert.rejects(() => discovery.listStudents('COMMUNITY'), /Only Student and Alumni/);
  await assert.rejects(() => discovery.listAlumni('ADMIN'), /Only Student and Alumni/);
  await assert.rejects(() => connections.list('COMMUNITY'), /Only Student and Alumni/);
  await assert.rejects(() => connections.getStatus('ADMIN', 'user-1'), /Only Student and Alumni/);
  assert.equal(calls, 0);
});

test('connection lifecycle uses the verified request, accept, status and delete contracts', async () => {
  const calls = [];
  let status = 'INCOMING';
  const peer = {
    userId: 'peer-1',
    fullName: 'Peer One',
    role: 'STUDENT',
    avatarUrl: '/peer.png',
    branchCode: 'CSE',
    branchName: 'Computer Science',
    subtitle: '3rd Year B.E',
    targetUrl: '/students/peer-1',
  };
  const service = createConnectionService({
    async get(endpoint) {
      calls.push({ method: 'GET', endpoint });
      if (endpoint === '/connections') {
        return {
          connected: [],
          incoming: [{ connectionId: 'connection-1', status: 'PENDING', viewerState: 'INCOMING', peer }],
          outgoing: [],
          peerStatusMap: { 'peer-1': 'INCOMING' },
          connectedCount: 0,
          incomingCount: 1,
          outgoingCount: 0,
        };
      }
      return { targetUserId: 'peer-1', connectionId: 'connection-1', viewerState: status };
    },
    async post(endpoint) {
      calls.push({ method: 'POST', endpoint });
      return {
        connectionId: 'connection-1',
        status: 'CONNECTED',
        viewerState: 'CONNECTED',
        requesterUserId: 'peer-1',
        recipientUserId: 'viewer-1',
        peer,
      };
    },
    async delete(endpoint) {
      calls.push({ method: 'DELETE', endpoint });
    },
  });

  const overview = await service.list('STUDENT');
  assert.equal(overview.incoming[0].peer.userId, 'peer-1');
  assert.equal(overview.peerStatusMap['peer-1'], 'INCOMING');
  assert.equal((await service.getStatus('ALUMNI', 'peer-1')).viewerState, 'INCOMING');
  status = 'NONE';
  assert.equal((await service.getStatus('STUDENT', 'peer-1')).viewerState, 'NONE');
  const accepted = await service.acceptRequest('STUDENT', 'peer-1');
  assert.equal(accepted.viewerState, 'CONNECTED');
  await service.sendRequest('ALUMNI', 'peer-2');
  await service.remove('STUDENT', 'peer-1');
  assert.deepEqual(calls, [
    { method: 'GET', endpoint: '/connections' },
    { method: 'GET', endpoint: '/connections/with/peer-1' },
    { method: 'GET', endpoint: '/connections/with/peer-1' },
    { method: 'POST', endpoint: '/connections/with/peer-1/accept' },
    { method: 'POST', endpoint: '/connections/requests/peer-2' },
    { method: 'DELETE', endpoint: '/connections/with/peer-1' },
  ]);
});

test('connection state transitions only update local state after server responses', () => {
  const initial = {
    connected: [],
    incoming: [],
    outgoing: [],
    peerStatusMap: {},
    connectedCount: 0,
    incomingCount: 0,
    outgoingCount: 0,
  };
  const request = {
    id: 'connection-1',
    viewerState: 'PENDING',
    peer: { userId: 'peer-1' },
  };
  const pending = applyConnectionResponse(initial, request);
  assert.equal(pending.peerStatusMap['peer-1'], 'PENDING');
  assert.equal(pending.outgoing.length, 1);

  const connected = applyConnectionResponse(pending, {
    ...request,
    viewerState: 'CONNECTED',
  });
  assert.equal(connected.outgoing.length, 0);
  assert.equal(connected.connected.length, 1);
  assert.equal(connected.peerStatusMap['peer-1'], 'CONNECTED');

  const removed = removeConnectionFromOverview(connected, 'peer-1');
  assert.equal(removed.connected.length, 0);
  assert.equal(removed.peerStatusMap['peer-1'], undefined);
});

test('discovery and connection services preserve backend authorization errors', async () => {
  for (const status of [401, 403]) {
    const failingClient = {
      async get() {
        throw Object.assign(new Error(`HTTP ${status}`), { status });
      },
    };
    const discovery = createUserDiscoveryService(failingClient);
    const connections = createConnectionService(failingClient);
    await assert.rejects(
      () => discovery.listStudents('STUDENT'),
      (error) => error.status === status
    );
    await assert.rejects(
      () => connections.list('ALUMNI'),
      (error) => error.status === status
    );
  }
});

test('student detail mapping honors backend-redacted teammate fields', () => {
  const profile = mapStudentProfileDetail({
    userId: 'student-1',
    fullName: 'A Student',
    lookingForTeam: false,
    teammateVisibility: 'CONNECTIONS',
    preferredTrack: null,
    teammateDeadline: null,
    teammateNote: null,
    teammateBranches: [],
  });

  assert.equal(profile.lookingForTeam, false);
  assert.equal(profile.preferredTrack, '');
  assert.equal(profile.teammateDeadline, '');
  assert.equal(profile.teammateNote, '');
  assert.deepEqual(profile.teammateDepartments, []);
});

test('directory UI uses backend discovery rather than local seeded profiles', () => {
  const studentsPage = readSource('src/pages/StudentsPage.jsx');
  const alumniPage = readSource('src/pages/AlumniPage.jsx');
  const siteSearch = readSource('src/components/SiteSearch.jsx');
  const appData = readSource('src/context/AppDataContext.jsx');
  const connectionContext = readSource('src/context/ConnectionContext.jsx');
  const teamMatcher = readSource('src/components/HackathonTeamMatcher.jsx');

  assert.match(studentsPage, /userDiscoveryService\.listStudents/);
  assert.match(alumniPage, /userDiscoveryService\.listAlumni/);
  assert.match(siteSearch, /userDiscoveryService\.listStudents/);
  assert.match(siteSearch, /userDiscoveryService\.listAlumni/);
  assert.doesNotMatch(studentsPage, /INITIAL_STUDENTS|useLocalStorage/);
  assert.doesNotMatch(studentsPage, /lookingForTeam/);
  assert.doesNotMatch(alumniPage, /INITIAL_ALUMNI|useLocalStorage/);
  assert.doesNotMatch(appData, /vistara-peers-by-user|INITIAL_PEERS_BY_USER/);
  assert.match(connectionContext, /removeItem\('vistara-peers-by-user'\)/);
  assert.match(teamMatcher, /export function HackathonTeamMatcher/);
});

test('directory routes remain behind the existing authenticated route guard', () => {
  const app = readSource('src/App.jsx');
  assert.match(app, /path="\/students" element=\{<ProtectedRoute><StudentsPage \/><\/ProtectedRoute>\}/);
  assert.match(app, /path="\/alumni" element=\{<ProtectedRoute><AlumniPage \/><\/ProtectedRoute>\}/);
});
