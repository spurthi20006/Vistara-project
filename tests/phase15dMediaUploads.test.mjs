import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { STORAGE_LIMITS, validateClientFile } from '../src/services/storageService.js';
import { mapPostResponseToUi } from '../src/services/feedService.js';
import { buildProjectPayload, mapProjectResponse } from '../src/services/projectService.js';

const ROOT_DIR = process.cwd();

test('Phase 15D: validateClientFile enforces feed and project image/video formats and size caps', () => {
  assert.equal(validateClientFile({ name: 'a.gif', type: 'image/gif', size: 1024 }, 'FEED_IMAGE'), '');
  assert.notEqual(
    validateClientFile({ name: 'huge.png', type: 'image/png', size: STORAGE_LIMITS.FEED_IMAGE.maxBytes + 1 }, 'FEED_IMAGE'),
    ''
  );

  assert.equal(validateClientFile({ name: 'demo.mp4', type: 'video/mp4', size: 2048 }, 'VIDEO'), '');
  const oversizedVideoErr = validateClientFile(
    { name: 'demo.mp4', type: 'video/mp4', size: STORAGE_LIMITS.VIDEO.maxBytes + 1 },
    'VIDEO'
  );
  assert.match(oversizedVideoErr, /external link/i);

  assert.equal(validateClientFile({ name: 'thumb.webp', type: 'image/webp', size: 1024 }, 'PROJECT_THUMBNAIL'), '');
  assert.notEqual(
    validateClientFile({ name: 'thumb.gif', type: 'image/gif', size: 1024 }, 'PROJECT_THUMBNAIL'),
    ''
  );
  assert.equal(validateClientFile({ name: 'shot.png', type: 'image/png', size: 4096 }, 'PROJECT_SCREENSHOT'), '');
});

test('Phase 15D: feedService and projectService support multi-image, video, and legacy Base64 compatibility', () => {
  const uiPost = mapPostResponseToUi({
    id: 'p-1',
    postType: 'ALUMNI_POST',
    authorUserId: 'u-1',
    title: 'Multi Photo Post',
    content: 'Check these out',
    attachments: [
      { attachmentType: 'PHOTO', fileName: '1.png', url: 'https://cdn.example/1.png', storagePath: 'feed-images/u-1/1.png' },
      { attachmentType: 'PHOTO', fileName: '2.png', url: 'https://cdn.example/2.png', storagePath: 'feed-images/u-1/2.png' },
      { attachmentType: 'VIDEO', fileName: 'demo.mp4', url: 'https://cdn.example/demo.mp4', storagePath: 'videos/u-1/demo.mp4' },
    ],
  });
  assert.deepEqual(uiPost.photoUrls, ['https://cdn.example/1.png', 'https://cdn.example/2.png']);
  assert.equal(uiPost.photoAttachments.length, 2);
  assert.equal(uiPost.videoUrl, 'https://cdn.example/demo.mp4');

  const legacyBase64Post = mapPostResponseToUi({
    id: 'p-2',
    postType: 'ALUMNI_POST',
    authorUserId: 'u-1',
    title: 'Legacy Post',
    content: 'Old base64',
    attachments: [{ attachmentType: 'PHOTO', fileName: 'old.png', url: 'data:image/png;base64,AAA=' }],
  });
  assert.equal(legacyBase64Post.photoUrl, 'data:image/png;base64,AAA=');

  const payload = buildProjectPayload({
    title: 'Vistara',
    domain: 'EdTech',
    summary: 'Campus collaboration platform.',
    description: 'Full description with over 20 characters.',
    techStack: 'React, Spring Boot',
    githubUrl: 'https://github.com/vistara/app',
    deploymentUrl: 'https://vistara.example.com',
    thumbnail: 'https://cdn.example/thumb.png',
    thumbnailStoragePath: 'project-thumbnails/u-1/t.png',
    videoUrl: 'https://cdn.example/v.mp4',
    videoStoragePath: 'videos/u-1/v.mp4',
    screenshots: [
      { storagePath: 'project-screenshots/u-1/s1.png', url: 'https://cdn.example/s1.png', fileName: 's1.png' },
    ],
  });
  assert.equal(payload.thumbnailStoragePath, 'project-thumbnails/u-1/t.png');
  assert.equal(payload.videoStoragePath, 'videos/u-1/v.mp4');
  assert.equal(payload.screenshots.length, 1);

  const mappedProject = mapProjectResponse({
    id: 'proj-1',
    ownerId: 'u-1',
    title: 'Vistara',
    screenshots: [{ id: 's-1', url: 'https://cdn.example/s1.png', fileName: 's1.png', displayOrder: 0 }],
  });
  assert.equal(mappedProject.screenshots.length, 1);
  assert.equal(mappedProject.screenshots[0].url, 'https://cdn.example/s1.png');
});

test('Phase 15D: CampusFeed, MyProfilePage, and ProjectsPage use Storage uploads and orphan cleanup', () => {
  const campusFeed = fs.readFileSync(path.join(ROOT_DIR, 'src/components/CampusFeed.jsx'), 'utf8');
  const myProfile = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/MyProfilePage.jsx'), 'utf8');
  const projectsPage = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/ProjectsPage.jsx'), 'utf8');
  const projectDetail = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/ProjectDetailPage.jsx'), 'utf8');

  assert.equal(campusFeed.includes("uploadStorageFile('FEED_IMAGE'"), true);
  assert.equal(campusFeed.includes("uploadStorageFile('VIDEO'"), true);
  assert.equal(campusFeed.includes('deleteStorageObject'), true);
  assert.equal(myProfile.includes("uploadStorageFile('FEED_IMAGE'"), true);
  assert.equal(myProfile.includes("uploadStorageFile('VIDEO'"), true);
  assert.equal(projectsPage.includes("uploadStorageFile('PROJECT_THUMBNAIL'"), true);
  assert.equal(projectsPage.includes("uploadStorageFile('PROJECT_SCREENSHOT'"), true);
  assert.equal(projectsPage.includes("uploadStorageFile('VIDEO'"), true);
  assert.equal(projectsPage.includes('deleteStorageObject'), true);
  assert.equal(projectDetail.includes('project.screenshots'), true);
});
