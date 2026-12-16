import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildProjectPayload,
  fromBackendSupportRole,
  mapProjectResponse,
  toBackendSupportRole,
} from '../src/services/projectService.js';

const ROOT_DIR = process.cwd();

function readSource(relativePath) {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8');
}

test('project response mapper preserves backend ownership, likes, team, and Alumni support fields', () => {
  const ui = mapProjectResponse({
    id: 'project-1',
    ownerId: 'student-1',
    ownerName: 'Kabir Sharma',
    ownerRole: 'STUDENT',
    title: 'Campus Pulse',
    domain: 'Campus Utility',
    thumbnailUrl: 'https://example.test/project.png',
    videoUrl: 'https://example.test/project.mp4',
    summary: 'A campus project summary',
    description: 'A detailed campus project description.',
    techStack: ['React', 'PostgreSQL'],
    teamMembers: ['Kabir Sharma', 'Meera Iyer'],
    githubUrl: 'https://github.com/vistara/campus-pulse',
    deploymentUrl: 'https://campuspulse.example.test',
    likesCount: 7,
    likedByViewer: true,
    owner: true,
    alumniSupports: [{
      id: 'support-1',
      alumniUserId: 'alumni-1',
      name: 'Aarav Mehta',
      supportRole: 'MENTORED_BY',
      roleLabel: 'Mentored by',
      company: 'Razorpay',
      jobRole: 'Senior Backend Engineer',
      joinedAt: '2026-12-01T10:00:00Z',
    }],
  }, 'student-1');

  assert.equal(ui.ownerId, 'student-1');
  assert.equal(ui.ownerRole, 'student');
  assert.equal(ui.thumbnail, 'https://example.test/project.png');
  assert.deepEqual(ui.team, ['Kabir Sharma', 'Meera Iyer']);
  assert.equal(ui.likesCount, 7);
  assert.deepEqual(ui.likedBy, ['student-1']);
  assert.equal(ui.owner, true);
  assert.equal(ui.alumniSupport[0].roleType, 'Mentored by');
  assert.equal(ui.alumniSupport[0].company, 'Razorpay');
});

test('project payload matches backend DTO and normalizes support roles', () => {
  assert.equal(toBackendSupportRole('Mentored by'), 'MENTORED_BY');
  assert.equal(toBackendSupportRole('Guided by'), 'GUIDED_BY');
  assert.equal(toBackendSupportRole('Funded by'), 'FUNDED_BY');
  assert.equal(fromBackendSupportRole('GUIDED_BY'), 'Guided by');

  const payload = buildProjectPayload({
    title: 'Campus Pulse',
    domain: 'Campus Utility',
    summary: 'Live campus room and event discovery.',
    description: 'A detailed description of the campus project and its outcomes.',
    techStack: 'React, PostgreSQL,  Node.js ',
    githubUrl: 'https://github.com/vistara/campus-pulse',
    deploymentUrl: 'https://campuspulse.example.test',
    thumbnail: '',
    videoUrl: '',
    alumniSupport: [{
      id: 'alumni-1',
      name: 'Aarav Mehta',
      roleType: 'Mentored by',
    }],
  }, [{ id: 'alumni-1', name: 'Aarav Mehta' }]);

  assert.deepEqual(payload.techStack, ['React', 'PostgreSQL', 'Node.js']);
  assert.equal(payload.thumbnailUrl, null);
  assert.equal(payload.videoUrl, null);
  assert.deepEqual(payload.alumniSupports, [{
    alumniUserId: 'alumni-1',
    alumniName: 'Aarav Mehta',
    supportRole: 'MENTORED_BY',
  }]);
});

test('Project-specific persistence no longer uses localStorage and UI uses backend mutation methods', () => {
  const context = readSource('src/context/AppDataContext.jsx');
  const projectsPage = readSource('src/pages/ProjectsPage.jsx');
  const detailPage = readSource('src/pages/ProjectDetailPage.jsx');

  assert.equal(context.includes("INITIAL_PROJECTS"), false);
  assert.equal(context.includes("vistara-projects-v1"), true);
  assert.equal(context.includes('createProjectApi'), true);
  assert.equal(context.includes('updateProjectApi'), true);
  assert.equal(context.includes('deleteProjectApi'), true);
  assert.equal(context.includes('toggleProjectLikeApi'), true);
  assert.equal(projectsPage.includes('projectLoading'), true);
  assert.equal(projectsPage.includes('projectError'), true);
  assert.equal(detailPage.includes('fetchProjectById'), true);
});
