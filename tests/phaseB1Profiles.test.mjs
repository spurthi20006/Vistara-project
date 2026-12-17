import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  toBackendTeammateVisibility,
  fromBackendTeammateVisibility,
  sanitizeAvatarUrl,
  normalizeOptionalUsn,
  normalizeNullableIsoDate,
  resolveBranchCode,
  resolveTeammateBranchCodes,
  buildStudentUpdateRequest,
  buildAlumniUpdateRequest,
  buildCreateCertificateRequest,
  buildCreateExperienceRequest,
  mapStudentProfileDetail,
  mapAlumniProfileDetail,
  getBranches,
} from '../src/services/profileService.js';
import { mapCurrentUserFromBackend } from '../src/utils/userSessionMapper.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function readSource(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

const SAMPLE_BRANCHES = [
  { code: 'CS&E', name: 'Computer Science & Engineering', label: 'CS&E — Computer Science & Engineering' },
  { code: 'IS&E', name: 'Information Science & Engineering', label: 'IS&E — Information Science & Engineering' },
  { code: 'E&CE', name: 'Electronics & Communication Engineering', label: 'E&CE — Electronics & Communication Engineering' },
];

test('Phase B1 enum, avatar, USN, ISO date, and branch code normalizers work correctly', () => {
  assert.equal(toBackendTeammateVisibility('public'), 'PUBLIC');
  assert.equal(toBackendTeammateVisibility('connections'), 'CONNECTIONS');
  assert.equal(toBackendTeammateVisibility('DEPARTMENT'), 'DEPARTMENT');
  assert.equal(toBackendTeammateVisibility('unknown'), 'PUBLIC');

  assert.equal(fromBackendTeammateVisibility('PUBLIC'), 'public');
  assert.equal(fromBackendTeammateVisibility('CONNECTIONS'), 'connections');
  assert.equal(fromBackendTeammateVisibility('DEPARTMENT'), 'department');
  assert.equal(fromBackendTeammateVisibility(null), 'public');

  assert.equal(sanitizeAvatarUrl('data:image/png;base64,AAA'), null);
  assert.equal(sanitizeAvatarUrl('blob:http://localhost/123'), null);
  assert.equal(sanitizeAvatarUrl('  '), null);
  assert.equal(
    sanitizeAvatarUrl('https://images.unsplash.com/photo-1.jpg'),
    'https://images.unsplash.com/photo-1.jpg'
  );
  assert.equal(sanitizeAvatarUrl('/images/avatar-5.webp'), '/images/avatar-5.webp');

  assert.equal(normalizeOptionalUsn('  1ip22cs042 '), '1IP22CS042');
  assert.equal(normalizeOptionalUsn('   '), null);
  assert.equal(normalizeOptionalUsn(null), null);

  assert.equal(normalizeNullableIsoDate('2026-10-15'), '2026-10-15');
  assert.equal(normalizeNullableIsoDate('October 2026'), null);
  assert.equal(normalizeNullableIsoDate(''), null);

  assert.equal(resolveBranchCode('Computer Science & Engineering', SAMPLE_BRANCHES), 'CS&E');
  assert.equal(resolveBranchCode('IS&E', SAMPLE_BRANCHES), 'IS&E');
  assert.deepEqual(
    resolveTeammateBranchCodes(['Computer Science & Engineering', 'IS&E', 'cs&e'], SAMPLE_BRANCHES),
    ['CS&E', 'IS&E']
  );
});

test('buildStudentUpdateRequest produces exact complete UpdateStudentProfileRequest DTO shape', () => {
  const payload = buildStudentUpdateRequest(
    {
      name: '  Kabir Sharma ',
      avatar: 'data:image/png;base64,fake',
      usn: ' 1ip22cs042 ',
      department: 'Computer Science & Engineering',
      yearOrBatch: '3rd Year B.E',
      graduationYear: '2027',
      bio: ' Backend systems builder ',
      skills: ['Java', 'java', 'Spring Boot', ''],
      interests: ['Distributed Systems', 'AI'],
      linkedinUrl: 'https://www.linkedin.com/in/kabir',
      githubUrl: '',
      portfolioUrl: 'https://kabir.dev',
      lookingForTeam: true,
      preferredTrack: 'HealthTech',
      teammateDeadline: '2026-12-31',
      teammateNote: 'Need React teammate',
      teammateVisibility: 'department',
      teammateDepartments: ['CS&E', 'Information Science & Engineering'],
    },
    SAMPLE_BRANCHES
  );

  assert.deepEqual(payload, {
    fullName: 'Kabir Sharma',
    avatarUrl: null,
    usn: '1IP22CS042',
    branchCode: 'CS&E',
    academicYear: '3rd Year B.E',
    graduationYear: 2027,
    bio: 'Backend systems builder',
    skills: ['Java', 'Spring Boot'],
    interests: ['Distributed Systems', 'AI'],
    linkedinUrl: 'https://www.linkedin.com/in/kabir',
    githubUrl: null,
    portfolioUrl: 'https://kabir.dev',
    lookingForTeam: true,
    preferredTrack: 'HealthTech',
    teammateDeadline: '2026-12-31',
    teammateNote: 'Need React teammate',
    teammateVisibility: 'DEPARTMENT',
    teammateBranches: ['CS&E', 'IS&E'],
  });
});

test('buildAlumniUpdateRequest preserves jobRole without falling back to "alumni" role literal', () => {
  const payload = buildAlumniUpdateRequest(
    {
      name: 'Aarav Mehta',
      role: 'alumni',
      avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d',
      usn: '',
      branchCode: 'CS&E',
      graduationYear: 2020,
      company: 'Razorpay',
      jobRole: 'Senior Backend Engineer',
      location: 'Bengaluru',
      bio: 'Mentoring systems engineers.',
      skills: ['Go', 'Kafka'],
      mentorshipTopics: ['System Design', 'Backend Internships'],
      linkedinUrl: 'https://www.linkedin.com/in/aarav',
      githubUrl: 'https://github.com/aarav',
      portfolioUrl: '',
    },
    SAMPLE_BRANCHES
  );

  assert.equal(payload.jobRole, 'Senior Backend Engineer');
  assert.equal(payload.usn, null);
  assert.equal(payload.graduationYear, 2020);
  assert.equal(payload.portfolioUrl, null);
  assert.deepEqual(payload.mentorshipTopics, ['System Design', 'Backend Internships']);

  const blankJobRolePayload = buildAlumniUpdateRequest({
    name: 'Test Alumni',
    role: 'alumni',
    company: 'Acme',
    branchCode: 'CS&E',
    graduationYear: '2019',
  });
  assert.equal(blankJobRolePayload.jobRole, '');
});

test('buildCreateCertificateRequest, buildCreateExperienceRequest, and detail mappers match backend DTOs', () => {
  assert.deepEqual(
    buildCreateCertificateRequest({
      title: ' AWS Solutions Architect ',
      issuer: ' AWS ',
      url: 'https://aws.amazon.com/verify/123',
      issueDate: '2026-08-01',
    }),
    {
      title: 'AWS Solutions Architect',
      issuer: 'AWS',
      credentialUrl: 'https://aws.amazon.com/verify/123',
      issueDate: '2026-08-01',
    }
  );

  assert.deepEqual(
    buildCreateExperienceRequest({
      role: ' Backend Intern ',
      company: ' Vistara Labs ',
      duration: 'Summer 2026',
      description: 'Built REST APIs',
    }),
    {
      roleTitle: 'Backend Intern',
      company: 'Vistara Labs',
      durationLabel: 'Summer 2026',
      description: 'Built REST APIs',
    }
  );

  const mappedStudent = mapStudentProfileDetail({
    userId: '11111111-1111-1111-1111-111111111111',
    fullName: 'Priya Nair',
    email: 'priya@example.com',
    avatarUrl: null,
    usn: null,
    branchCode: 'CS&E',
    branchName: 'Computer Science & Engineering',
    academicYear: '3rd Year B.E',
    graduationYear: 2027,
    bio: null,
    skills: ['React'],
    interests: ['UI'],
    lookingForTeam: false,
    preferredTrack: null,
    teammateDeadline: null,
    teammateNote: null,
    teammateVisibility: 'CONNECTIONS',
    teammateBranches: [],
    verificationStatus: 'VERIFIED',
    certificates: [
      {
        id: 'cert-1',
        title: 'Cloud Foundations',
        issuer: 'AWS',
        credentialUrl: 'https://example.com/c1',
        issueDate: '2026-01-10',
      },
    ],
    experiences: [
      {
        id: 'exp-1',
        roleTitle: 'SWE Intern',
        company: 'Acme',
        durationLabel: '2025',
        description: null,
      },
    ],
  });

  assert.equal(mappedStudent.id, '11111111-1111-1111-1111-111111111111');
  assert.equal(mappedStudent.lookingForTeam, false);
  assert.equal(mappedStudent.teammateVisibility, 'connections');
  assert.equal(mappedStudent.certificates[0].url, 'https://example.com/c1');
  assert.equal(mappedStudent.experiences[0].role, 'SWE Intern');
  assert.equal(mappedStudent.experiences[0].duration, '2025');

  const mappedAlumni = mapAlumniProfileDetail({
    userId: '22222222-2222-2222-2222-222222222222',
    fullName: 'Rohan Rao',
    branchCode: 'IS&E',
    branchName: 'Information Science & Engineering',
    graduationYear: 2018,
    company: 'Flipkart',
    jobRole: 'Staff Engineer',
    location: 'Bengaluru',
    skills: ['Java'],
    mentorshipTopics: ['Careers'],
    verificationStatus: 'APPROVED',
  });
  assert.equal(mappedAlumni.jobRole, 'Staff Engineer');
  assert.equal(mappedAlumni.yearOrBatch, 'Class of 2018');
  assert.equal(mappedAlumni.verificationStatus, 'APPROVED');

  const mappedSessionUser = mapCurrentUserFromBackend({
    id: '11111111-1111-1111-1111-111111111111',
    supabaseUserId: 'supa-1',
    fullName: 'Priya Nair',
    email: 'priya@example.com',
    role: 'STUDENT',
    accountStatus: 'ACTIVE',
    studentProfile: {
      branchCode: 'CS&E',
      branchName: 'Computer Science & Engineering',
      academicYear: '3rd Year B.E',
      teammateVisibility: 'DEPARTMENT',
      teammateBranches: ['CS&E'],
      certificates: [{ id: 'c1', title: 'Cert', issuer: 'AWS', credentialUrl: 'https://x.com' }],
      experiences: [{ id: 'e1', roleTitle: 'Intern', company: 'Co', durationLabel: '3 mos' }],
    },
  });
  assert.equal(mappedSessionUser.certificates[0].url, 'https://x.com');
  assert.equal(mappedSessionUser.experiences[0].role, 'Intern');
  assert.equal(mappedSessionUser.experiences[0].duration, '3 mos');
  assert.equal(mappedSessionUser.teammateVisibility, 'department');
  assert.deepEqual(mappedSessionUser.teammateDepartments, ['CS&E']);
});

test('getBranches fetches /api/v1/meta/branches without requiring authentication', async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedAuth = 'unset';
  try {
    globalThis.fetch = async (url, init) => {
      capturedUrl = String(url);
      capturedAuth = init?.headers?.Authorization;
      return new Response(JSON.stringify(SAMPLE_BRANCHES), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const branches = await getBranches();
    assert.ok(capturedUrl.endsWith('/api/v1/meta/branches'));
    assert.equal(capturedAuth, undefined);
    assert.equal(branches.length, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('B1 source integration checks: no mock/DataURL persistence and real APIs wired across profile UI', () => {
  const appDataSrc = readSource('src/context/AppDataContext.jsx');
  const myProfileSrc = readSource('src/pages/MyProfilePage.jsx');
  const detailSrc = readSource('src/pages/ProfileDetailPage.jsx');
  const linksSrc = readSource('src/components/ProfessionalLinksSection.jsx');
  const visibilitySrc = readSource('src/components/VisibilitySelector.jsx');

  assert.ok(appDataSrc.includes('updateStudentProfileApi('));
  assert.ok(appDataSrc.includes('updateAlumniProfileApi('));
  assert.ok(appDataSrc.includes('hydrateUserFromBackend(null)'));
  assert.ok(!appDataSrc.includes('buildStudentUpdateRequest') === false);

  // Ensure Phase 15C wired real backend-mediated uploads (no fake DataURLs)
  assert.ok(!myProfileSrc.includes('handleAvatarFileUpload'));
  assert.ok(!myProfileSrc.includes('handleEditResumeFile'));
  assert.ok(myProfileSrc.includes('uploadProfileAvatar'));
  assert.ok(myProfileSrc.includes('uploadStudentResume'));
  assert.ok(linksSrc.includes('uploadStudentResume'));
  assert.ok(!linksSrc.includes('dataUrlToBlobUrl') || !linksSrc.includes('runResumeUpload('));

  // Ensure ProfileDetailPage uses backend profile service and drops mock canViewScopedPost
  assert.ok(detailSrc.includes('getStudentProfileById'));
  assert.ok(detailSrc.includes('getAlumniProfileById'));
  assert.ok(!detailSrc.includes('canViewScopedPost'));
  assert.ok(detailSrc.includes('Profile not found'));

  // VisibilitySelector supports valueKey="code" and branches list
  assert.ok(visibilitySrc.includes('valueKey'));
  assert.ok(visibilitySrc.includes('branches'));
});

test('ProfileDetailPage renders Academic/Profile grid, empty states, Student projects, formatted timestamps, and protects USN', () => {
  const detailSrc = readSource('src/pages/ProfileDetailPage.jsx');
  const cssSrc = readSource('src/pages/ProfileDetailPage.css');

  assert.ok(detailSrc.includes('profile-meta-grid'));
  assert.ok(detailSrc.includes("const canSeeUsn = Boolean(isOwnProfile || currentUser?.role === 'admin')"));
  assert.ok(detailSrc.includes('No bio added yet.'));
  assert.ok(detailSrc.includes('No skills listed yet.'));
  assert.ok(detailSrc.includes('No certificates added yet.'));
  assert.ok(detailSrc.includes('No experience or internships added yet.'));
  assert.ok(detailSrc.includes('No projects published yet.'));
  assert.ok(detailSrc.includes('No mentorship topics listed yet.'));
  assert.ok(detailSrc.includes('No research or project interests listed yet.'));
  assert.ok(detailSrc.includes('No announcements or guidance posts published yet.'));
  assert.ok(detailSrc.includes('formatDateTime(post.createdAt)'));
  assert.ok(detailSrc.includes('to={`/projects/${project.id}`}'));
  assert.ok(detailSrc.includes("showResume={kind === 'student'}"));
  assert.ok(cssSrc.includes('.profile-meta-grid'));
  assert.ok(cssSrc.includes('.profile-projects-grid'));
});
