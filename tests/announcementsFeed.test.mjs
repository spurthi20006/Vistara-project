import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  FEED_POST_TYPES,
  ANNOUNCEMENT_AUDIENCES,
  canUserViewAnnouncement,
  getVisibleOfficialAnnouncementsForUser,
  resolveAnnouncementNotificationRecipients,
  canUserPublishCommunityPost,
  canUserEditPost,
  canUserDeletePost,
  canUserPinPost,
  sortSharedFeedItems,
  validateOfficialAnnouncementForm,
} from '../src/utils/announcementsFeed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readSource(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

const sampleCommunities = [
  {
    id: 'com-systems-guild',
    name: 'Systems & Cloud Guild',
    category: 'Engineering',
    managerIds: ['stu-kabir-sharma'],
    accountStatus: 'ACTIVE',
    deletedAt: null,
  },
  {
    id: 'com-suspended',
    name: 'Suspended Guild',
    category: 'Research',
    managerIds: ['stu-ananya-rao'],
    accountStatus: 'SUSPENDED',
    deletedAt: null,
  },
];

const alumniAarav = {
  id: 'alm-aarav-mehta',
  name: 'Aarav Mehta',
  role: 'alumni',
  department: 'Computer Science & Engineering',
  accountStatus: 'ACTIVE',
};

const alumniPriya = {
  id: 'alm-priya-nair',
  name: 'Priya Nair',
  role: 'alumni',
  department: 'Electronics & Communication Engineering',
  accountStatus: 'ACTIVE',
};

const studentKabir = {
  id: 'stu-kabir-sharma',
  name: 'Kabir Sharma',
  role: 'student',
  department: 'Computer Science & Engineering',
  accountStatus: 'ACTIVE',
};

const studentEce = {
  id: 'stu-zoya-khan',
  name: 'Zoya Khan',
  role: 'student',
  department: 'Electronics & Communication Engineering',
  accountStatus: 'ACTIVE',
};

const communitySystems = {
  id: 'com-systems-guild',
  name: 'Systems & Cloud Guild',
  role: 'community',
  accountStatus: 'ACTIVE',
};

const adminUser = {
  id: 'adm-main',
  name: 'Vistara Admin',
  role: 'admin',
  accountStatus: 'ACTIVE',
};

test('1 & 2. Alumni can edit, delete, and pin ONLY their own alumni posts', () => {
  const aaravPost = {
    id: 'apost-1',
    postType: FEED_POST_TYPES.ALUMNI_POST,
    authorId: 'alm-aarav-mehta',
    author: 'Aarav Mehta',
    title: 'Backend AMA',
    content: 'System design workshop details.',
  };

  assert.equal(canUserEditPost(aaravPost, alumniAarav, sampleCommunities), true);
  assert.equal(canUserDeletePost(aaravPost, alumniAarav, sampleCommunities), true);
  assert.equal(canUserPinPost(aaravPost, alumniAarav, sampleCommunities), true);

  // Another alumnus cannot edit, delete, or pin Aarav's post
  assert.equal(canUserEditPost(aaravPost, alumniPriya, sampleCommunities), false);
  assert.equal(canUserDeletePost(aaravPost, alumniPriya, sampleCommunities), false);
  assert.equal(canUserPinPost(aaravPost, alumniPriya, sampleCommunities), false);

  // Student cannot edit, delete, or pin alumni post
  assert.equal(canUserEditPost(aaravPost, studentKabir, sampleCommunities), false);
  assert.equal(canUserDeletePost(aaravPost, studentKabir, sampleCommunities), false);
  assert.equal(canUserPinPost(aaravPost, studentKabir, sampleCommunities), false);
});

test('3, 4 & 5. Approved communities & authorized managers publish under community identity; suspended/unauthorized blocked', () => {
  const guildPost = {
    id: 'cupd-1',
    postType: FEED_POST_TYPES.COMMUNITY_POST,
    communityId: 'com-systems-guild',
    communityName: 'Systems & Cloud Guild',
    author: 'Systems & Cloud Guild',
    title: 'k3s Lab',
    content: 'Bring laptops to Lab 3.',
  };

  // Dedicated community account & assigned student manager (Kabir) can publish, edit, delete, pin
  assert.equal(canUserPublishCommunityPost(sampleCommunities[0], communitySystems), true);
  assert.equal(canUserPublishCommunityPost(sampleCommunities[0], studentKabir), true);
  assert.equal(canUserEditPost(guildPost, communitySystems, sampleCommunities), true);
  assert.equal(canUserEditPost(guildPost, studentKabir, sampleCommunities), true);
  assert.equal(canUserPinPost(guildPost, studentKabir, sampleCommunities), true);
  assert.equal(canUserDeletePost(guildPost, studentKabir, sampleCommunities), true);

  // Unrelated student & alumni cannot manage this community's posts
  assert.equal(canUserPublishCommunityPost(sampleCommunities[0], studentEce), false);
  assert.equal(canUserEditPost(guildPost, studentEce, sampleCommunities), false);
  assert.equal(canUserPinPost(guildPost, alumniAarav, sampleCommunities), false);

  // Suspended/unapproved communities cannot publish even by their listed manager
  const suspendedManager = { id: 'stu-ananya-rao', role: 'student', accountStatus: 'ACTIVE' };
  assert.equal(canUserPublishCommunityPost(sampleCommunities[1], suspendedManager), false);
  assert.equal(canUserPublishCommunityPost(null, studentKabir), false);
});

test('6, 7, 8 & 9. Official announcements validate audience/branches and enforce visibility & notification targeting', () => {
  const invalidErrors = validateOfficialAnnouncementForm({
    title: 'Hi',
    content: 'Too short',
    targetAudience: ANNOUNCEMENT_AUDIENCES.STUDENTS,
    targetBranches: [],
  });
  assert.ok(invalidErrors.title);
  assert.ok(invalidErrors.content);

  const studentCseOnlyPinned = {
    id: 'oann-1',
    postType: FEED_POST_TYPES.ADMIN_ANNOUNCEMENT,
    title: 'CS&E Placement Briefing',
    content: 'Report to Block B Seminar Hall at 10 AM.',
    targetAudience: ANNOUNCEMENT_AUDIENCES.STUDENTS,
    targetBranches: ['CS&E', 'AIML'],
    isPinned: true,
    status: 'PUBLISHED',
  };

  // Visible to CS&E student even when pinned, hidden from EC&E student and all alumni
  assert.equal(canUserViewAnnouncement(studentCseOnlyPinned, studentKabir), true);
  assert.equal(canUserViewAnnouncement(studentCseOnlyPinned, studentEce), false);
  assert.equal(canUserViewAnnouncement(studentCseOnlyPinned, alumniAarav), false);
  assert.equal(canUserViewAnnouncement(studentCseOnlyPinned, adminUser), true);

  // Alumni-only announcement across ALL branches hidden from students
  const alumniAllBranches = {
    id: 'oann-2',
    postType: FEED_POST_TYPES.ADMIN_ANNOUNCEMENT,
    title: 'Alumni Mentorship Gala',
    content: 'Annual mentorship roundtable schedule.',
    targetAudience: ANNOUNCEMENT_AUDIENCES.ALUMNI,
    targetBranches: ['ALL'],
    isPinned: true,
    status: 'PUBLISHED',
  };
  assert.equal(canUserViewAnnouncement(alumniAllBranches, alumniAarav), true);
  assert.equal(canUserViewAnnouncement(alumniAllBranches, alumniPriya), true);
  assert.equal(canUserViewAnnouncement(alumniAllBranches, studentKabir), false);

  // Both Students & Alumni limited to EC&E only
  const eceBoth = {
    id: 'oann-3',
    postType: FEED_POST_TYPES.ADMIN_ANNOUNCEMENT,
    title: 'VLSI Lab Inauguration',
    content: 'Department celebration and demo showcase.',
    targetAudience: ANNOUNCEMENT_AUDIENCES.BOTH,
    targetBranches: ['EC&E'],
    isPinned: false,
    status: 'PUBLISHED',
  };
  assert.equal(canUserViewAnnouncement(eceBoth, studentEce), true);
  assert.equal(canUserViewAnnouncement(eceBoth, alumniPriya), true);
  assert.equal(canUserViewAnnouncement(eceBoth, studentKabir), false);
  assert.equal(canUserViewAnnouncement(eceBoth, alumniAarav), false);

  // Empty department must not leak branch-targeted notice
  assert.equal(
    canUserViewAnnouncement(eceBoth, { id: 'stu-empty', role: 'student', department: '' }),
    false
  );

  // Notification recipients strictly honor audience + branch + exclude suspended users
  const notifTargets = resolveAnnouncementNotificationRecipients({
    targetAudience: ANNOUNCEMENT_AUDIENCES.STUDENTS,
    targetBranches: ['CS&E'],
    students: [
      studentKabir,
      studentEce,
      { id: 'stu-susp', role: 'student', department: 'Computer Science & Engineering', accountStatus: 'SUSPENDED' },
    ],
    alumni: [alumniAarav, alumniPriya],
  });
  assert.deepEqual(notifTargets, ['stu-kabir-sharma']);
});

test('10, 11 & 12. Admin can pin all 3 post types and feed orders Pinned Official -> Other Pinned (most recent first) -> Regular reverse chronological', () => {
  const officialPinnedOlder = {
    id: 'oann-old',
    postType: FEED_POST_TYPES.ADMIN_ANNOUNCEMENT,
    isPinned: true,
    pinnedAt: '2026-12-01T08:00:00.000Z',
    createdAt: '2026-12-01',
    createdTimestamp: '2026-12-01T08:00:00.000Z',
  };
  const officialPinnedNewer = {
    id: 'oann-new',
    postType: FEED_POST_TYPES.ADMIN_ANNOUNCEMENT,
    isPinned: true,
    pinnedAt: '2026-12-04T09:00:00.000Z',
    createdAt: '2026-12-02',
    createdTimestamp: '2026-12-02T09:00:00.000Z',
  };
  const alumniPinnedOlder = {
    id: 'apost-pin-1',
    postType: FEED_POST_TYPES.ALUMNI_POST,
    authorId: 'alm-aarav-mehta',
    isPinned: true,
    pinnedAt: '2026-12-03T10:00:00.000Z',
    createdAt: '2026-11-20',
    createdTimestamp: '2026-11-20T10:00:00.000Z',
  };
  const communityPinnedNewer = {
    id: 'cupd-pin-2',
    postType: FEED_POST_TYPES.COMMUNITY_POST,
    communityId: 'com-systems-guild',
    isPinned: true,
    pinnedAt: '2026-12-05T12:00:00.000Z',
    createdAt: '2026-11-25',
    createdTimestamp: '2026-11-25T12:00:00.000Z',
  };
  const regularNewest = {
    id: 'apost-reg-new',
    postType: FEED_POST_TYPES.ALUMNI_POST,
    isPinned: false,
    createdAt: '2026-12-06',
    createdTimestamp: '2026-12-06T12:00:00.000Z',
  };
  const regularOlder = {
    id: 'oann-reg-old',
    postType: FEED_POST_TYPES.ADMIN_ANNOUNCEMENT,
    isPinned: false,
    createdAt: '2026-11-18',
    createdTimestamp: '2026-11-18T12:00:00.000Z',
  };

  // Admin authorized to pin/unpin all 3 post types
  assert.equal(canUserPinPost(officialPinnedOlder, adminUser, sampleCommunities), true);
  assert.equal(canUserPinPost(alumniPinnedOlder, adminUser, sampleCommunities), true);
  assert.equal(canUserPinPost(communityPinnedNewer, adminUser, sampleCommunities), true);

  const sorted = sortSharedFeedItems([
    regularOlder,
    alumniPinnedOlder,
    officialPinnedOlder,
    regularNewest,
    communityPinnedNewer,
    officialPinnedNewer,
  ]);

  assert.deepEqual(
    sorted.map((item) => item.id),
    [
      'oann-new',      // 1a. Most recently pinned official announcement
      'oann-old',      // 1b. Older pinned official announcement
      'cupd-pin-2',    // 2a. Most recently pinned community/alumni post
      'apost-pin-1',   // 2b. Older pinned alumni/community post
      'apost-reg-new', // 3a. Regular newest
      'oann-reg-old',  // 3b. Regular oldest
    ]
  );
});

test('13. Data-provider visibility filter restricts pinned & unpinned official announcements by role and branch', () => {
  const announcements = [
    {
      id: 'oann-cse-stu',
      postType: FEED_POST_TYPES.ADMIN_ANNOUNCEMENT,
      targetAudience: ANNOUNCEMENT_AUDIENCES.STUDENTS,
      targetBranches: ['CS&E'],
      isPinned: true,
      status: 'PUBLISHED',
    },
    {
      id: 'oann-all-alumni',
      postType: FEED_POST_TYPES.ADMIN_ANNOUNCEMENT,
      targetAudience: ANNOUNCEMENT_AUDIENCES.ALUMNI,
      targetBranches: ['ALL'],
      isPinned: true,
      status: 'PUBLISHED',
    },
    {
      id: 'oann-both-ece-cse',
      postType: FEED_POST_TYPES.ADMIN_ANNOUNCEMENT,
      targetAudience: ANNOUNCEMENT_AUDIENCES.BOTH,
      targetBranches: ['EC&E', 'CS&E'],
      isPinned: false,
      status: 'PUBLISHED',
    },
  ];

  assert.deepEqual(
    getVisibleOfficialAnnouncementsForUser(announcements, studentKabir).map((a) => a.id),
    ['oann-cse-stu', 'oann-both-ece-cse']
  );
  assert.deepEqual(
    getVisibleOfficialAnnouncementsForUser(announcements, studentEce).map((a) => a.id),
    ['oann-both-ece-cse']
  );
  assert.deepEqual(
    getVisibleOfficialAnnouncementsForUser(announcements, alumniAarav).map((a) => a.id),
    ['oann-all-alumni', 'oann-both-ece-cse']
  );
  assert.deepEqual(
    getVisibleOfficialAnnouncementsForUser(announcements, alumniPriya).map((a) => a.id),
    ['oann-all-alumni', 'oann-both-ece-cse']
  );
  assert.deepEqual(
    getVisibleOfficialAnnouncementsForUser(announcements, adminUser).map((a) => a.id),
    ['oann-cse-stu', 'oann-all-alumni', 'oann-both-ece-cse']
  );
});

test('14. Source integration checks: shared CampusFeed reused by HomePage & Admin Announcements, no duplicate feed/modals', () => {
  const appCtx = readSource('src/context/AppDataContext.jsx');
  const homePage = readSource('src/pages/HomePage.jsx');
  const campusFeed = readSource('src/components/CampusFeed.jsx');
  const adminDash = readSource('src/pages/AdminDashboardPage.jsx');
  const feedPanel = readSource('src/components/admin/AnnouncementsFeedPanel.jsx');
  const commDash = readSource('src/components/community/CommunityDashboard.jsx');

  // Students blocked from publishing regular alumni posts
  assert.ok(appCtx.includes("actor.role !== 'alumni'"));

  // AppDataContext enforces visibility filtering before exposing officialAnnouncements
  assert.ok(appCtx.includes('getVisibleOfficialAnnouncementsForUser(officialAnnouncements, currentUser)'));

  // Shared CampusFeed component reused by BOTH HomePage and Admin AnnouncementsFeedPanel
  assert.ok(homePage.includes('<CampusFeed />'));
  assert.ok(feedPanel.includes('<CampusFeed isAdminSection />'));
  assert.equal(feedPanel.includes('um-kpi-grid'), false);
  assert.equal(feedPanel.includes('um-table'), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'src/components/admin/AnnouncementFormModal.jsx')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'src/components/admin/FeedPostDetailModal.jsx')), false);

  // Shared CampusFeed renders backend posts and uses the shared post modal
  assert.ok(campusFeed.includes("isAnnouncement ? 'Official Announcement'"));
  assert.ok(campusFeed.includes("post.communityName || 'Campus Community'"));
  assert.ok(campusFeed.includes('sortSharedFeedItems'));
  assert.ok(campusFeed.includes('feedService.getFeed'));
  assert.ok(campusFeed.includes('feedService.createAnnouncement'));
  assert.ok(campusFeed.includes('feedService.updatePost'));
  assert.ok(campusFeed.includes('feedService.deletePost'));
  assert.ok(campusFeed.includes('ANNOUNCEMENT_AUDIENCES.STUDENTS'));
  assert.ok(campusFeed.includes('ANNOUNCEMENT_AUDIENCES.ALUMNI'));
  assert.ok(campusFeed.includes('ANNOUNCEMENT_AUDIENCES.BOTH'));
  assert.ok(campusFeed.includes('handleToggleAllBranches'));
  assert.ok(campusFeed.includes('handleToggleSpecificBranch'));

  // Admin pinning comment/behavior preserves original author identity
  assert.ok(appCtx.includes('Preserve original authorId, author, authorRole, authorAvatar completely intact'));
  assert.ok(appCtx.includes('Preserve original communityId, communityName, author identity completely intact'));

  // AdminDashboardPage mounts AnnouncementsFeedPanel under 'Announcements & Home Feed'
  assert.ok(adminDash.includes("label: 'Announcements & Home Feed'"));
  assert.ok(adminDash.includes('<AnnouncementsFeedPanel />'));

  // No browser alert() calls in CampusFeed or AnnouncementsFeedPanel
  assert.equal(/\balert\s*\(/i.test(campusFeed), false);
  assert.equal(/\balert\s*\(/i.test(feedPanel), false);

  // Community dashboard enforces canUserPublishCommunityPost
  assert.ok(commDash.includes('canUserPublishCommunityPost'));
});

test('15. Dedicated feed service covers feed retrieval and mutations', () => {
  const feedService = readSource('src/services/feedService.js');

  assert.ok(feedService.includes("apiClient.get('/posts'"));
  assert.ok(feedService.includes("apiClient.post('/posts/announcements'"));
  assert.ok(feedService.includes("apiClient.post('/posts/alumni'"));
  assert.ok(feedService.includes("apiClient.post('/posts/community'"));
  assert.ok(feedService.includes('apiClient.put(`/posts/${postId}`'));
  assert.ok(feedService.includes('apiClient.delete(`/posts/${postId}`'));
  assert.ok(feedService.includes('apiClient.patch(`/posts/${postId}/pin`'));
  assert.ok(feedService.includes('apiClient.post(`/posts/${postId}/like`'));
  assert.ok(feedService.includes('apiClient.post(`/posts/${postId}/comments`,'));
  assert.ok(feedService.includes('apiClient.delete(`/posts/${postId}/comments/${commentId}`'));
});

test('Main Campus Feed aggregates only backend posts and keeps Projects and Q&A separate', () => {
  const campusFeed = readSource('src/components/CampusFeed.jsx');
  const appContext = readSource('src/context/AppDataContext.jsx');
  const projectsPage = readSource('src/pages/ProjectsPage.jsx');
  const questionsPage = readSource('src/pages/QuestionsPage.jsx');
  const aggregationStart = campusFeed.indexOf('const allFeedItems = useMemo(() => {');
  const aggregationEnd = campusFeed.indexOf('const availableAlumniTags', aggregationStart);
  const aggregation = campusFeed.slice(aggregationStart, aggregationEnd);

  assert.ok(aggregationStart >= 0);
  assert.ok(aggregationEnd > aggregationStart);
  assert.match(campusFeed, /feedService\.getFeed\(\{ page: 0, size: 100 \}\)/);
  assert.match(aggregation, /const backendItems = \(backendPosts \|\| \[\]\)\.map/);
  assert.match(aggregation, /return sortSharedFeedItems\(backendItems\);/);
  assert.doesNotMatch(aggregation, /\b(projects|questions)\b/);

  assert.doesNotMatch(appContext, /useLocalStorage\('vistara-projects-v1', INITIAL_PROJECTS\)/);
  assert.match(appContext, /createProjectApi/);
  assert.doesNotMatch(appContext, /useState\(INITIAL_QUESTIONS\)/);
  assert.match(projectsPage, /addProject/);
  assert.match(questionsPage, /addQuestion/);
});

test('17. Admin pinning badge, distinct Pinned Posts section, edit-modal pin removal, and no empty Projects/Q&A tabs', () => {
  const campusFeed = readSource('src/components/CampusFeed.jsx');
  const feedService = readSource('src/services/feedService.js');
  const adminService = readSource('src/services/adminService.js');

  // feedService maps pinnedByAdmin cleanly
  assert.ok(feedService.includes('pinnedByAdmin: Boolean(post.pinnedByAdmin)'));

  // CampusFeed renders visible "📌 Pinned by Admin" for Admin-pinned posts and "📌 Pinned" otherwise
  assert.ok(campusFeed.includes('pinnedByAdmin: Boolean(post.pinnedByAdmin)'));
  assert.ok(campusFeed.includes("item.pinnedByAdmin ? '📌 Pinned by Admin' : '📌 Pinned'"));

  // Distinct Pinned Posts section rendered only when pinnedFeedItems.length > 0, above regularFeedItems
  assert.ok(campusFeed.includes('const pinnedFeedItems = useMemo('));
  assert.ok(campusFeed.includes('const regularFeedItems = useMemo('));
  assert.ok(campusFeed.includes('pinnedFeedItems.length > 0'));
  assert.ok(campusFeed.includes('📌 Pinned Posts'));
  assert.ok(
    campusFeed.indexOf('pinnedFeedItems.map(renderFeedCard)') <
      campusFeed.indexOf('regularFeedItems.map(renderFeedCard)')
  );

  // Edit modals do not render or submit the ignored isPinned field when editing
  assert.ok(campusFeed.includes('...(editingPostId ? {} : { isPinned: Boolean(postForm.isPinned) })'));
  assert.ok(
    campusFeed.includes('...(editingCommunityPostId ? {} : { isPinned: Boolean(communityPostForm.isPinned) })')
  );
  assert.ok(campusFeed.includes('{!editingPostId && ('));
  assert.ok(campusFeed.includes('{!editingCommunityPostId && ('));

  // Empty Projects and Q&A tabs removed from CampusFeed
  assert.equal(campusFeed.includes("setActiveTab('projects')"), false);
  assert.equal(campusFeed.includes("setActiveTab('posts')"), false);

  // Admin audit action filter list includes ANNOUNCEMENT_UPDATED and ANNOUNCEMENT_DELETED
  assert.ok(adminService.includes("'ANNOUNCEMENT_UPDATED'"));
  assert.ok(adminService.includes("'ANNOUNCEMENT_DELETED'"));
});

test('18. Home Feed posts and comments render human-readable local timestamps via formatDateTime', () => {
  const campusFeed = readSource('src/components/CampusFeed.jsx');
  const interactions = readSource('src/components/AlumniPostInteractions.jsx');

  assert.ok(campusFeed.includes('formatDateTime(item.date)'));
  assert.ok(campusFeed.includes('<time className="feed-date" dateTime={item.date || undefined}>'));
  assert.ok(interactions.includes('formatDateTime(cmt.createdAt)'));
  assert.ok(interactions.includes('<time className="alumni-comment-date" dateTime={cmt.createdAt || undefined}>'));
});
