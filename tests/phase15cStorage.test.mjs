import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { STORAGE_LIMITS, validateClientFile } from '../src/services/storageService.js';
import {
  buildCreateCertificateRequest,
  mapCertificateFromBackend,
  mapStudentProfileDetail,
} from '../src/services/profileService.js';

const ROOT_DIR = process.cwd();

test('validateClientFile enforces Phase 15C MIME types and size limits', () => {
  assert.equal(validateClientFile({ name: 'a.png', type: 'image/png', size: 1024 }, 'AVATAR'), '');
  assert.notEqual(validateClientFile({ name: 'a.svg', type: 'image/svg+xml', size: 1024 }, 'AVATAR'), '');
  assert.notEqual(
    validateClientFile({ name: 'huge.png', type: 'image/png', size: STORAGE_LIMITS.AVATAR.maxBytes + 1 }, 'AVATAR'),
    ''
  );

  assert.equal(validateClientFile({ name: 'cv.pdf', type: 'application/pdf', size: 2048 }, 'RESUME'), '');
  assert.notEqual(validateClientFile({ name: 'cv.docx', type: 'application/msword', size: 2048 }, 'RESUME'), '');
  assert.notEqual(
    validateClientFile({ name: 'cv.pdf', type: 'application/pdf', size: STORAGE_LIMITS.RESUME.maxBytes + 1 }, 'RESUME'),
    ''
  );

  assert.equal(validateClientFile({ name: 'cert.pdf', type: 'application/pdf', size: 4096 }, 'CERTIFICATE'), '');
  assert.equal(validateClientFile({ name: 'cert.webp', type: 'image/webp', size: 4096 }, 'CERTIFICATE'), '');
  assert.notEqual(validateClientFile({ name: 'evil.exe', type: 'application/x-msdownload', size: 100 }, 'CERTIFICATE'), '');
});

test('profileService mappers preserve certificate storage metadata and external URLs without exposing storagePath', () => {
  const certDto = mapCertificateFromBackend({
    id: 'cert-1',
    title: 'AWS Cloud',
    issuer: 'AWS',
    credentialUrl: 'https://aws.amazon.com/verify/1',
    hasFile: true,
    fileName: 'aws.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 12345,
  });
  assert.equal(certDto.hasFile, true);
  assert.equal(certDto.fileName, 'aws.pdf');
  assert.equal(certDto.credentialUrl, 'https://aws.amazon.com/verify/1');
  assert.equal('storagePath' in certDto, false);

  const req = buildCreateCertificateRequest({
    title: 'AWS Cloud',
    issuer: 'AWS',
    credentialUrl: 'https://aws.amazon.com/verify/1',
    storagePath: 'certificates/user-1/abc.pdf',
    fileName: 'aws.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 12345,
  });
  assert.equal(req.storagePath, 'certificates/user-1/abc.pdf');
  assert.equal(req.fileName, 'aws.pdf');

  const profile = mapStudentProfileDetail({
    userId: 'user-1',
    fullName: 'Asha',
    branchCode: 'CS&E',
    resumeFileName: 'asha.pdf',
    resumeSizeBytes: 50000,
    hasResume: true,
  });
  assert.equal(profile.hasResume, true);
  assert.equal(profile.resumeFileName, 'asha.pdf');
  assert.equal(profile.resumeSizeBytes, 50000);
});

test('MyProfilePage and ProfessionalLinksSection use backend storage endpoints and preserve preset avatars', () => {
  const profilePage = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/MyProfilePage.jsx'), 'utf8');
  const linksSection = fs.readFileSync(path.join(ROOT_DIR, 'src/components/ProfessionalLinksSection.jsx'), 'utf8');
  const storageService = fs.readFileSync(path.join(ROOT_DIR, 'src/services/storageService.js'), 'utf8');

  assert.equal(/supabase\.storage/.test(profilePage + linksSection + storageService), false);
  assert.equal(profilePage.includes('uploadProfileAvatar'), true);
  assert.equal(profilePage.includes('Choose Preset Avatar'), true);
  assert.equal(profilePage.includes('getCertificateDownloadUrl'), true);
  assert.equal(linksSection.includes('uploadStudentResume'), true);
  assert.equal(linksSection.includes('deleteStudentResume'), true);
  assert.equal(linksSection.includes('getStudentResumeDownloadUrl'), true);
});

test('Phase 15C.1: resume sharing preference maps cleanly and UI restricts setting to Student owner', () => {
  const defaultProfile = mapStudentProfileDetail({
    userId: 'user-1',
    fullName: 'Asha',
    branchCode: 'CS&E',
  });
  assert.equal(defaultProfile.allowAlumniResumeAccess, false);

  const sharedProfile = mapStudentProfileDetail({
    userId: 'user-1',
    fullName: 'Asha',
    branchCode: 'CS&E',
    allowAlumniResumeAccess: true,
  });
  assert.equal(sharedProfile.allowAlumniResumeAccess, true);

  const profileServiceSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/services/profileService.js'), 'utf8');
  const linksSection = fs.readFileSync(path.join(ROOT_DIR, 'src/components/ProfessionalLinksSection.jsx'), 'utf8');
  const profilePage = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/MyProfilePage.jsx'), 'utf8');
  const detailPage = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/ProfileDetailPage.jsx'), 'utf8');

  assert.equal(profileServiceSrc.includes("apiClient.patch('/profiles/student/me/resume-sharing'"), true);
  assert.equal(linksSection.includes('Allow verified Alumni to view and download my resume'), true);
  assert.equal(linksSection.includes("isOwner && currentUser?.role === 'student'"), true);
  assert.equal(linksSection.includes("normalizeAlumniVerificationStatus(currentUser) === 'APPROVED'"), true);
  assert.equal(profilePage.includes('Allow verified Alumni to view and download my resume'), true);
  assert.equal(detailPage.includes("showResume={kind === 'student'}"), true);
});
