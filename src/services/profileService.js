import { apiClient } from './apiClient.js';

const VALID_TEAMMATE_VISIBILITIES = ['PUBLIC', 'CONNECTIONS', 'DEPARTMENT'];

export function toBackendTeammateVisibility(value) {
  const upper = String(value || '')
    .trim()
    .toUpperCase();
  return VALID_TEAMMATE_VISIBILITIES.includes(upper) ? upper : 'PUBLIC';
}

export function fromBackendTeammateVisibility(value) {
  const lower = String(value || '')
    .trim()
    .toLowerCase();
  if (lower === 'connections' || lower === 'department' || lower === 'public') {
    return lower;
  }
  return 'public';
}

export function normalizeNullableText(value) {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  return trimmed ? trimmed : null;
}

export function normalizeOptionalUsn(value) {
  const trimmed = normalizeNullableText(value);
  return trimmed ? trimmed.toUpperCase() : null;
}

export function normalizeNullableIsoDate(value) {
  const trimmed = normalizeNullableText(value);
  if (!trimmed) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

export function sanitizeAvatarUrl(url) {
  const trimmed = normalizeNullableText(url);
  if (!trimmed) return null;
  if (/^(data:|blob:)/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function parseNullableInt(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number.parseInt(String(value).trim(), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

export function normalizeStringArray(value) {
  const rawItems = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : [];

  const seen = new Set();
  const result = [];
  for (const item of rawItems) {
    const trimmed = String(item || '').trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }
  return result;
}

export function resolveBranchCode(value, branches = []) {
  const raw = normalizeNullableText(value);
  if (!raw) return '';
  const list = Array.isArray(branches) ? branches : [];
  const lower = raw.toLowerCase();

  const byCode = list.find((b) => String(b?.code || '').trim().toLowerCase() === lower);
  if (byCode?.code) return byCode.code;

  const byName = list.find(
    (b) =>
      String(b?.name || '').trim().toLowerCase() === lower ||
      String(b?.label || '').trim().toLowerCase() === lower
  );
  if (byName?.code) return byName.code;

  return raw;
}

export function resolveTeammateBranchCodes(list, branches = []) {
  const rawList = Array.isArray(list) ? list : [];
  const seen = new Set();
  const codes = [];
  for (const entry of rawList) {
    const code = resolveBranchCode(entry, branches);
    if (!code) continue;
    const key = code.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      codes.push(code);
    }
  }
  return codes;
}

export function mapCertificateFromBackend(cert) {
  if (!cert) return null;
  const credentialUrl = cert.credentialUrl || cert.url || '';
  return {
    id: cert.id,
    title: cert.title || '',
    issuer: cert.issuer || '',
    credentialUrl,
    url: credentialUrl,
    hasFile: Boolean(cert.hasFile),
    fileName: cert.fileName || '',
    mimeType: cert.mimeType || '',
    sizeBytes: cert.sizeBytes ?? null,
    issueDate: cert.issueDate || '',
    createdAt: cert.createdAt || '',
  };
}

export function mapExperienceFromBackend(exp) {
  if (!exp) return null;
  const roleTitle = exp.roleTitle || exp.role || '';
  const durationLabel = exp.durationLabel || exp.duration || '';
  return {
    id: exp.id,
    roleTitle,
    role: roleTitle,
    company: exp.company || '',
    durationLabel,
    duration: durationLabel,
    description: exp.description || '',
    createdAt: exp.createdAt || '',
  };
}

export function buildStudentUpdateRequest(source = {}, branches = []) {
  const visibility = toBackendTeammateVisibility(source.teammateVisibility);
  const teammateBranches =
    visibility === 'DEPARTMENT'
      ? resolveTeammateBranchCodes(source.teammateBranches ?? source.teammateDepartments, branches)
      : [];

  return {
    fullName: normalizeNullableText(source.fullName ?? source.name) || '',
    avatarUrl: sanitizeAvatarUrl(source.avatarUrl ?? source.avatar),
    usn: normalizeOptionalUsn(source.usn),
    branchCode: resolveBranchCode(source.branchCode || source.department, branches),
    academicYear: normalizeNullableText(source.academicYear ?? source.year ?? source.yearOrBatch),
    graduationYear: parseNullableInt(source.graduationYear),
    bio: normalizeNullableText(source.bio),
    skills: normalizeStringArray(source.skills),
    interests: normalizeStringArray(source.interests),
    linkedinUrl: normalizeNullableText(source.linkedinUrl),
    githubUrl: normalizeNullableText(source.githubUrl),
    portfolioUrl: normalizeNullableText(source.portfolioUrl),
    lookingForTeam: Boolean(source.lookingForTeam),
    preferredTrack: normalizeNullableText(source.preferredTrack),
    teammateDeadline: normalizeNullableIsoDate(source.teammateDeadline),
    teammateNote: normalizeNullableText(source.teammateNote),
    teammateVisibility: visibility,
    teammateBranches,
  };
}

export function buildAlumniUpdateRequest(source = {}, branches = []) {
  const rawJobRole =
    source.jobRole !== undefined
      ? source.jobRole
      : source.role && String(source.role).toLowerCase() !== 'alumni'
        ? source.role
        : '';

  return {
    fullName: normalizeNullableText(source.fullName ?? source.name) || '',
    avatarUrl: sanitizeAvatarUrl(source.avatarUrl ?? source.avatar),
    usn: normalizeOptionalUsn(source.usn),
    branchCode: resolveBranchCode(source.branchCode || source.department, branches),
    graduationYear: parseNullableInt(source.graduationYear),
    company: normalizeNullableText(source.company) || '',
    jobRole: normalizeNullableText(rawJobRole) || '',
    location: normalizeNullableText(source.location),
    bio: normalizeNullableText(source.bio),
    skills: normalizeStringArray(source.skills),
    mentorshipTopics: normalizeStringArray(source.mentorshipTopics),
    linkedinUrl: normalizeNullableText(source.linkedinUrl),
    githubUrl: normalizeNullableText(source.githubUrl),
    portfolioUrl: normalizeNullableText(source.portfolioUrl),
  };
}

export function buildCreateCertificateRequest(cert = {}) {
  const payload = {
    title: normalizeNullableText(cert.title) || '',
    issuer: normalizeNullableText(cert.issuer) || '',
    credentialUrl: normalizeNullableText(cert.credentialUrl ?? cert.url),
    issueDate: normalizeNullableIsoDate(cert.issueDate),
  };
  const storagePath = normalizeNullableText(cert.storagePath);
  if (storagePath) {
    payload.storagePath = storagePath;
    payload.fileName = normalizeNullableText(cert.fileName);
    payload.mimeType = normalizeNullableText(cert.mimeType);
    payload.sizeBytes = cert.sizeBytes ?? null;
  }
  return payload;
}

export function buildCreateExperienceRequest(exp = {}) {
  return {
    roleTitle: normalizeNullableText(exp.roleTitle ?? exp.role) || '',
    company: normalizeNullableText(exp.company) || '',
    durationLabel: normalizeNullableText(exp.durationLabel ?? exp.duration),
    description: normalizeNullableText(exp.description),
  };
}

export function mapStudentProfileDetail(dto) {
  if (!dto) return null;
  const id = dto.userId || dto.id;
  return {
    id,
    userId: id,
    role: 'student',
    name: dto.fullName || 'Student',
    email: dto.email || '',
    avatar: dto.avatarUrl || '/images/avatar-5.webp',
    avatarUrl: dto.avatarUrl || '',
    usn: dto.usn || '',
    branchCode: dto.branchCode || '',
    department: dto.branchName || dto.branchCode || '',
    academicYear: dto.academicYear || '',
    year: dto.academicYear || '',
    yearOrBatch: dto.academicYear || '',
    graduationYear: dto.graduationYear ?? null,
    bio: dto.bio || '',
    skills: Array.isArray(dto.skills) ? dto.skills : [],
    interests: Array.isArray(dto.interests) ? dto.interests : [],
    linkedinUrl: dto.linkedinUrl || '',
    githubUrl: dto.githubUrl || '',
    portfolioUrl: dto.portfolioUrl || '',
    resumeUrl: dto.resumeUrl || '',
    resumeName: dto.resumeFileName || '',
    resumeFileName: dto.resumeFileName || '',
    resumeSizeBytes: dto.resumeSizeBytes ?? null,
    hasResume: Boolean(dto.hasResume || dto.resumeFileName),
    allowAlumniResumeAccess: Boolean(dto.allowAlumniResumeAccess),
    lookingForTeam: Boolean(dto.lookingForTeam),
    preferredTrack: dto.preferredTrack || '',
    teammateDeadline: dto.teammateDeadline || '',
    teammateNote: dto.teammateNote || '',
    teammateVisibility: fromBackendTeammateVisibility(dto.teammateVisibility),
    teammateDepartments: Array.isArray(dto.teammateBranches) ? dto.teammateBranches : [],
    verificationStatus: dto.verificationStatus || 'UNVERIFIED',
    certificates: Array.isArray(dto.certificates)
      ? dto.certificates.map(mapCertificateFromBackend).filter(Boolean)
      : [],
    experiences: Array.isArray(dto.experiences)
      ? dto.experiences.map(mapExperienceFromBackend).filter(Boolean)
      : [],
    updatedAt: dto.updatedAt || '',
  };
}

export function mapAlumniProfileDetail(dto) {
  if (!dto) return null;
  const id = dto.userId || dto.id;
  return {
    id,
    userId: id,
    role: 'alumni',
    name: dto.fullName || 'Alumni',
    email: dto.email || '',
    avatar: dto.avatarUrl || '/images/avatar-1.webp',
    avatarUrl: dto.avatarUrl || '',
    usn: dto.usn || '',
    branchCode: dto.branchCode || '',
    department: dto.branchName || dto.branchCode || '',
    graduationYear: dto.graduationYear ?? null,
    yearOrBatch: dto.graduationYear ? `Class of ${dto.graduationYear}` : '',
    company: dto.company || '',
    jobRole: dto.jobRole || '',
    location: dto.location || '',
    bio: dto.bio || '',
    skills: Array.isArray(dto.skills) ? dto.skills : [],
    mentorshipTopics: Array.isArray(dto.mentorshipTopics) ? dto.mentorshipTopics : [],
    linkedinUrl: dto.linkedinUrl || '',
    githubUrl: dto.githubUrl || '',
    portfolioUrl: dto.portfolioUrl || '',
    verificationStatus: dto.verificationStatus || 'PENDING',
    verificationNote: dto.verificationNote || '',
    submittedAt: dto.submittedAt || '',
    updatedAt: dto.updatedAt || '',
  };
}

export async function getBranches() {
  const data = await apiClient.get('/meta/branches', { auth: false });
  return Array.isArray(data) ? data : [];
}

export async function updateStudentProfile(payload) {
  const dto = await apiClient.put('/profiles/student/me', payload);
  return mapStudentProfileDetail(dto);
}

export async function updateAlumniProfile(payload) {
  const dto = await apiClient.put('/profiles/alumni/me', payload);
  return mapAlumniProfileDetail(dto);
}

export async function addStudentCertificate(payload) {
  const dto = await apiClient.post('/profiles/student/me/certificates', payload);
  return mapCertificateFromBackend(dto);
}

export async function deleteStudentCertificate(certId) {
  return apiClient.delete(`/profiles/student/me/certificates/${certId}`);
}

export async function addStudentExperience(payload) {
  const dto = await apiClient.post('/profiles/student/me/experiences', payload);
  return mapExperienceFromBackend(dto);
}

export async function deleteStudentExperience(expId) {
  return apiClient.delete(`/profiles/student/me/experiences/${expId}`);
}

export async function updateStudentResumeSharing(allowAlumniAccess) {
  return apiClient.patch('/profiles/student/me/resume-sharing', {
    allowAlumniAccess: Boolean(allowAlumniAccess),
  });
}

export async function getStudentProfileById(id) {
  const dto = await apiClient.get(`/users/students/${id}`);
  return mapStudentProfileDetail(dto);
}

export async function getAlumniProfileById(id) {
  const dto = await apiClient.get(`/users/alumni/${id}`);
  return mapAlumniProfileDetail(dto);
}
