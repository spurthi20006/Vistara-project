import { createContext, useContext, useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { useLocalStorage } from '../hooks/useLocalStorage';
import {
  createNotificationRecord,
  buildInitialNotificationsForUser,
} from '../utils/notifications';
import {
  ADMIN_STORAGE_KEY,
  generateSaltHex,
  getEnvDevAdminRecord,
  hashAdminPassword,
  sanitizeAdminSession,
  verifyAdminPassword,
} from '../utils/adminAuth';
import {
  ADMIN_ACTIVITY_STORAGE_KEY,
  COMMUNITIES_STORAGE_KEY,
  ACCOUNT_STATUS,
  buildUnifiedUsersList,
  normalizeRoleKey,
  normalizeUserRecord,
  validateUserForm,
  checkAdminAccountGuard,
} from '../utils/userManagement';
import { VERIFICATION_STATUS } from '../utils/studentVerification';
import { ALUMNI_VERIFICATION_STATUS } from '../utils/alumniVerification';
import {
  COMMUNITY_REQUESTS_STORAGE_KEY,
  COMMUNITY_CREDENTIALS_STORAGE_KEY,
  COMMUNITY_REQUEST_STATUS,
  sanitizeCommunityRequest,
  validateCommunityRequestForm,
  canManageCommunity,
} from '../utils/communityRequests';
import { createInitialCommunityDashboardState } from '../data/communityDashboardSeed';
import {
  normalizeHttpUrl,
  validateLinkedInUrl,
  validateGitHubUrl,
  validatePortfolioUrl,
  validateResumeUrl,
  validateResumeFile,
} from '../utils/professionalLinks';
import {
  OFFICIAL_ANNOUNCEMENTS_STORAGE_KEY,
  COMMUNITY_UPDATES_STORAGE_KEY,
  FEED_POST_TYPES,
  INITIAL_OFFICIAL_ANNOUNCEMENTS,
  normalizeTargetAudience,
  normalizeTargetBranches,
  formatAnnouncementAudienceSummary,
  resolveAnnouncementNotificationRecipients,
  canUserPublishCommunityPost,
  canUserEditPost,
  canUserDeletePost,
  canUserPinPost,
  getVisibleOfficialAnnouncementsForUser,
  validateOfficialAnnouncementForm,
} from '../utils/announcementsFeed';
import {
  CAMPUS_BRANCHES,
  matchesBranch,
  INITIAL_ALUMNI,
  INITIAL_STUDENTS,
  INITIAL_COMMUNITIES,
  INITIAL_COMMUNITY_UPDATES,
  INITIAL_ALUMNI_POSTS,
  INITIAL_PROJECTS,
  INITIAL_QUESTIONS,
  INITIAL_HACKATHONS,
  INITIAL_HACKATHON_APPLICATIONS,
} from '../data/mockData';

export function canViewScopedPost({
  visibility = 'public',
  targetDepartments = [],
  ownerId = '',
  leadEmail = '',
  leadName = '',
  currentUser,
  peers = {},
  students = [],
}) {
  if (!visibility || visibility === 'public') return true;
  if (!currentUser) return false;
  if (currentUser.role === 'coordinator') return true;

  let resolvedOwnerId = ownerId;
  if (!resolvedOwnerId && (leadEmail || leadName)) {
    const matched = (students || []).find(
      (s) =>
        (leadEmail && s.email && s.email.toLowerCase() === leadEmail.toLowerCase()) ||
        (leadName && s.name && s.name.toLowerCase() === leadName.toLowerCase())
    );
    resolvedOwnerId = matched?.id || '';
  }

  if (resolvedOwnerId && currentUser.id === resolvedOwnerId) return true;
  if (
    (leadEmail &&
      currentUser.email &&
      leadEmail.toLowerCase() === currentUser.email.toLowerCase()) ||
    (leadName &&
      currentUser.name &&
      leadName.toLowerCase() === currentUser.name.toLowerCase())
  ) {
    return true;
  }

  if (visibility === 'connections') {
    return Boolean(resolvedOwnerId && peers[resolvedOwnerId] === 'connected');
  }

  if (visibility === 'department') {
    if (!Array.isArray(targetDepartments) || targetDepartments.length === 0) {
      return true;
    }
    return targetDepartments.some((dept) => {
      const branchObj = CAMPUS_BRANCHES.find(
        (b) => b.name === dept || b.code === dept
      );
      return matchesBranch(currentUser.department, branchObj ? branchObj.code : dept);
    });
  }

  return true;
}

export function getVisibilityBadgeLabel(visibility = 'public', targetDepartments = []) {
  if (visibility === 'connections') return '🔒 Connections Only';
  if (visibility === 'department') {
    const shortCodes = (targetDepartments || []).map((dept) => {
      const found = CAMPUS_BRANCHES.find((b) => b.name === dept || b.code === dept);
      return found ? found.code : dept;
    });
    return shortCodes.length > 0
      ? `🏫 Dept: ${shortCodes.join(', ')}`
      : '🏫 Department Specific';
  }
  return '🌐 Public (All Users)';
}

export function isApplicationOwner(app, user) {
  if (!app || !user) return false;
  if (app.submittedById) {
    return app.submittedById === user.id;
  }
  return (
    (Boolean(app.leadEmail) &&
      Boolean(user.email) &&
      app.leadEmail.toLowerCase() === user.email.toLowerCase()) ||
    (Boolean(app.leadName) &&
      Boolean(user.name) &&
      app.leadName.toLowerCase() === user.name.toLowerCase())
  );
}

const AppDataContext = createContext(null);

const INITIAL_PEERS_BY_USER = {
  'stu-kabir-sharma': {
    'stu-devansh-verma': 'connected',
    'alm-aarav-mehta': 'connected',
    'stu-meera-iyer': 'incoming',
    'stu-zoya-khan': 'incoming',
  },
  'alm-aarav-mehta': {
    'stu-kabir-sharma': 'connected',
    'stu-meera-iyer': 'incoming',
    'stu-rahul-verma': 'incoming',
  },
  'stu-meera-iyer': {
    'stu-kabir-sharma': 'pending',
    'alm-aarav-mehta': 'pending',
  },
  'stu-zoya-khan': {
    'stu-kabir-sharma': 'pending',
  },
  'stu-rahul-verma': {
    'alm-aarav-mehta': 'pending',
  },
  'coord-dr-kavita-rao': {
    'stu-kabir-sharma': 'connected',
  },
};

const INITIAL_MESSAGES_BY_THREAD = {
  'alm-aarav-mehta__stu-kabir-sharma': [
    {
      id: 'msg-101',
      senderId: 'stu-kabir-sharma',
      senderName: 'Kabir Sharma',
      senderRole: 'student',
      text: 'Hi Aarav! I am working on our campus transit API and wanted your advice on structuring WebSocket updates cleanly.',
      createdAt: '2026-11-26 17:40',
    },
    {
      id: 'msg-102',
      senderId: 'alm-aarav-mehta',
      senderName: 'Aarav Mehta',
      senderRole: 'alumni',
      text: 'Hey Kabir! Happy to help. Keep your WebSocket fan-out decoupled from DB writes using a lightweight pub/sub channel—let me know when you want a quick architecture review.',
      createdAt: '2026-11-26 18:05',
    },
  ],
};

const DEFAULT_MEMBER_PROFILES = {
  student: {
    id: 'stu-kabir-sharma',
    name: 'Kabir Sharma',
    email: 'kabir.sharma@vistara.edu.in',
    role: 'student',
    roleLabel: 'Student',
    usn: '1IP22CS042',
    department: 'Computer Science & Engineering',
    yearOrBatch: '4th Year B.E',
    githubUrl: 'https://github.com/kabir-sharma-dev',
    linkedinUrl: 'https://www.linkedin.com/in/kabir-sharma-biet',
    resumeUrl: '',
    resumeName: '',
    resumeSize: 0,
    portfolioUrl: 'https://kabirsharma.dev',
    skills: ['React', 'Node.js', 'WebSockets', 'Docker'],
    interests: ['Developer Tooling', 'Campus Transit Systems', 'Hackathons'],
    lookingForTeam: true,
    preferredTrack: 'Campus Sustainability',
    teammateDeadline: '2026-12-31',
    teammateNote: 'Looking for a frontend/UI or embedded hardware teammate for upcoming campus buildathons.',
    teammateVisibility: 'public',
    teammateDepartments: [],
    bio: 'Building real-time campus shuttle telemetry and organizing weekly peer code reviews for first-year students.',
    certificates: [
      {
        id: 'cert-1',
        title: 'AWS Certified Solutions Architect - Associate',
        issuer: 'Amazon Web Services',
        url: 'https://aws.amazon.com/verification/1IP22CS042-AWS',
        issueDate: 'October 2026',
      },
      {
        id: 'cert-2',
        title: 'Meta Frontend Developer Professional Certificate',
        issuer: 'Coursera / Meta',
        url: 'https://coursera.org/verify/META-KABIR-2026',
        issueDate: 'July 2026',
      },
    ],
    experiences: [
      {
        id: 'exp-1',
        role: 'Backend Engineering Intern',
        company: 'BIET Transit Labs',
        duration: 'June 2026 - August 2026',
        description: 'Engineered real-time GPS ingest service for 20+ campus electric shuttles using Node.js and Redis, cutting dispatch delay by 40%.',
      },
      {
        id: 'exp-2',
        role: 'Technical Lead & Open Source Mentor',
        company: 'Campus Systems & Cloud Guild',
        duration: 'August 2025 - Present',
        description: 'Conduct weekly peer code reviews and mentor 40+ first-year students on containerization, WebSockets, and Git workflows.',
      },
    ],
    updatedAt: '2026-11-18',
  },
  alumni: {
    id: 'alm-aarav-mehta',
    name: 'Aarav Mehta',
    email: 'aarav.mehta@vistara.edu.in',
    role: 'alumni',
    roleLabel: 'Alumni Mentor',
    jobRole: 'Senior Backend Engineer',
    company: 'Razorpay',
    location: 'Bengaluru, Karnataka',
    avatar: '/images/avatar-1.webp',
    usn: '1IP16CS014',
    department: 'Computer Science & Engineering',
    yearOrBatch: 'Class of 2020',
    graduationYear: '2020',
    linkedinUrl: 'https://www.linkedin.com/in/aarav-mehta-vistara',
    githubUrl: 'https://github.com/aarav-mehta-vistara',
    portfolioUrl: 'https://aaravmehta.dev',
    skills: ['Distributed Systems', 'Go', 'PostgreSQL', 'Kubernetes'],
    mentorshipTopics: ['System Design Reviews', 'Backend Internships', 'Open Source Maintainer Prep'],
    bio: 'Designs high-throughput payment settlement pipelines and mentors final-year undergraduates on system design interviews.',
    updatedAt: '2026-11-18',
  },
  community: {
    id: 'com-systems-guild',
    name: 'Systems & Cloud Guild',
    email: 'systems.guild@vistara.edu.in',
    role: 'community',
    roleLabel: 'Community',
    category: 'Engineering',
    department: 'Computer Science & Engineering',
    yearOrBatch: 'Campus Community',
    location: 'Academic Block B, Lab 3',
    meetingSchedule: 'Thursdays, 5:30 PM - Academic Block B, Lab 3',
    githubUrl: 'https://github.com/vistara-systems-guild',
    linkedinUrl: '',
    portfolioUrl: 'https://vistara.edu.in/communities/com-systems-guild',
    skills: ['Linux', 'Docker', 'Kubernetes', 'Distributed Systems', 'Go'],
    interests: ['Workshops', 'Open Source', 'Hackathons'],
    bio: 'Hands-on sessions covering Linux internals, container orchestration, distributed caching, and resilient API design.',
    updatedAt: '2026-11-18',
  },
};

export function AppDataProvider({ children }) {
  const [currentUser, setCurrentUser] = useLocalStorage('vistara-current-user', null);
  const [adminAccounts, setAdminAccounts] = useLocalStorage(ADMIN_STORAGE_KEY, []);
  const [alumni, setAlumni] = useLocalStorage('vistara-alumni-v1', INITIAL_ALUMNI);
  const [students, setStudents] = useLocalStorage('vistara-students-v1', INITIAL_STUDENTS);
  const [communities, setCommunities] = useLocalStorage(
    COMMUNITIES_STORAGE_KEY,
    INITIAL_COMMUNITIES
  );
  const [communityRequests, setCommunityRequests] = useLocalStorage(
    COMMUNITY_REQUESTS_STORAGE_KEY,
    []
  );
  const [communityCredentials, setCommunityCredentials] = useLocalStorage(
    COMMUNITY_CREDENTIALS_STORAGE_KEY,
    {}
  );
  const [adminActivityLogs, setAdminActivityLogs] = useLocalStorage(
    ADMIN_ACTIVITY_STORAGE_KEY,
    []
  );
  const [officialAnnouncements, setOfficialAnnouncements] = useLocalStorage(
    OFFICIAL_ANNOUNCEMENTS_STORAGE_KEY,
    INITIAL_OFFICIAL_ANNOUNCEMENTS
  );
  const [communityUpdates, setCommunityUpdates] = useLocalStorage(
    COMMUNITY_UPDATES_STORAGE_KEY,
    INITIAL_COMMUNITY_UPDATES
  );
  const [alumniPosts, setAlumniPosts] = useLocalStorage('vistara-alumni-posts', INITIAL_ALUMNI_POSTS);
  const [projects, setProjects] = useLocalStorage('vistara-projects-v1', INITIAL_PROJECTS);
  const [questions, setQuestions] = useState(INITIAL_QUESTIONS);
  const [hackathons] = useState(INITIAL_HACKATHONS);
  const [applications, setApplications] = useState(INITIAL_HACKATHON_APPLICATIONS);
  const [peersByUser, setPeersByUser] = useLocalStorage('vistara-peers-by-user', INITIAL_PEERS_BY_USER);
  const [messagesByThread, setMessagesByThread] = useLocalStorage(
    'vistara-messages-by-thread',
    INITIAL_MESSAGES_BY_THREAD
  );
  const [notificationsByUser, setNotificationsByUser] = useLocalStorage(
    'vistara-notifications-by-user-v1',
    {}
  );

  const communitiesRef = useRef(communities);
  communitiesRef.current = communities;
  const communityRequestsRef = useRef(communityRequests);
  communityRequestsRef.current = communityRequests;
  const communityCredentialsRef = useRef(communityCredentials);
  communityCredentialsRef.current = communityCredentials;
  const officialAnnouncementsRef = useRef(officialAnnouncements);
  officialAnnouncementsRef.current = officialAnnouncements;
  const communityUpdatesRef = useRef(communityUpdates);
  communityUpdatesRef.current = communityUpdates;
  const hackathonsRef = useRef(hackathons);
  hackathonsRef.current = hackathons;
  const studentsRef = useRef(students);
  studentsRef.current = students;
  const alumniRef = useRef(alumni);
  alumniRef.current = alumni;
  const projectsRef = useRef(projects);
  projectsRef.current = projects;
  const alumniPostsRef = useRef(alumniPosts);
  alumniPostsRef.current = alumniPosts;
  const questionsRef = useRef(questions);
  questionsRef.current = questions;
  const peersByUserRef = useRef(peersByUser);
  peersByUserRef.current = peersByUser;
  const messagesByThreadRef = useRef(messagesByThread);
  messagesByThreadRef.current = messagesByThread;
  const adminAccountsRef = useRef(adminAccounts);
  adminAccountsRef.current = adminAccounts;
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;

  useEffect(() => {
    const devAdmin = getEnvDevAdminRecord();
    if (!devAdmin) return;
    setAdminAccounts((prev) => {
      const safeList = Array.isArray(prev) ? prev : [];
      const existing = safeList.find((acc) => acc.id === devAdmin.id);
      if (existing) {
        if (
          existing.passwordSalt === devAdmin.passwordSalt &&
          existing.passwordHash === devAdmin.passwordHash &&
          existing.role === 'admin'
        ) {
          return prev;
        }
        return safeList.map((acc) =>
          acc.id === devAdmin.id
            ? {
                ...devAdmin,
                ...acc,
                email: devAdmin.email,
                passwordSalt: devAdmin.passwordSalt,
                passwordHash: devAdmin.passwordHash,
                role: 'admin',
              }
            : acc
        );
      }
      const filtered = safeList.filter((acc) => acc.email !== devAdmin.email);
      return [{ ...devAdmin, accountStatus: ACCOUNT_STATUS.ACTIVE }, ...filtered];
    });
  }, [setAdminAccounts]);

  const findMemberProfile = useCallback((memberId, memberName = '') => {
    const all = [
      ...(alumniRef.current || []),
      ...(studentsRef.current || []),
      ...(communitiesRef.current || []),
    ];
    return all.find(
      (m) =>
        (memberId && m.id === memberId) ||
        (memberName && m.name && m.name.toLowerCase() === memberName.toLowerCase())
    );
  }, []);

  const ensureUserNotificationList = useCallback((map, userId) => {
    if (!userId) return [];
    if (Array.isArray(map?.[userId])) return map[userId];
    const member = findMemberProfile(userId);
    if (!member) return [];
    const roleHint =
      member.role === 'community' || member.meetingSchedule !== undefined || member.membersCount !== undefined
        ? 'community'
        : member.graduationYear !== undefined || member.company !== undefined
        ? 'alumni'
        : 'student';
    return buildInitialNotificationsForUser(
      {
        ...member,
        role:
          member.role === 'student' || member.role === 'alumni' || member.role === 'community'
            ? member.role
            : roleHint,
      },
      {
        alumni: alumniRef.current || [],
        students: studentsRef.current || [],
        alumniPosts: alumniPostsRef.current || [],
        projects: projectsRef.current || [],
        hackathons: hackathonsRef.current || [],
        communityUpdates: communityUpdatesRef.current || [],
        peersByUser: peersByUserRef.current || {},
        messagesByThread: messagesByThreadRef.current || {},
      }
    );
  }, [findMemberProfile]);

  useEffect(() => {
    if (!currentUser?.id || currentUser.role === 'admin') return;
    setNotificationsByUser((prev) => {
      const safePrev = prev && typeof prev === 'object' ? prev : {};
      const existing = safePrev[currentUser.id];
      const needsCommunitySeed =
        currentUser.role === 'community' &&
        (!Array.isArray(existing) ||
          (existing.length === 0 &&
            (() => {
              try {
                return window.localStorage.getItem(`vistara-com-notifs-${currentUser.id}`) !== '1';
              } catch {
                return true;
              }
            })()) ||
          existing.some(
            (n) =>
              n.communityId !== currentUser.id &&
              !String(n.id || '').startsWith(`init-com-${currentUser.id}`)
          ));

      if (Array.isArray(existing) && !needsCommunitySeed) return prev;

      if (currentUser.role === 'community') {
        try {
          window.localStorage.setItem(`vistara-com-notifs-${currentUser.id}`, '1');
        } catch {
          // Ignore storage quota errors
        }
      }

      return {
        ...safePrev,
        [currentUser.id]: buildInitialNotificationsForUser(currentUser, {
          alumni: alumniRef.current || [],
          students: studentsRef.current || [],
          alumniPosts: alumniPostsRef.current || [],
          projects: projectsRef.current || [],
          hackathons: hackathonsRef.current || [],
          communityUpdates: communityUpdatesRef.current || [],
          peersByUser: peersByUserRef.current || {},
          messagesByThread: messagesByThreadRef.current || {},
        }),
      };
    });
  }, [currentUser, setNotificationsByUser]);

  useEffect(() => {
    try {
      if (window.localStorage.getItem('vistara-incoming-requests-v1') === '1') return;
      window.localStorage.setItem('vistara-incoming-requests-v1', '1');
    } catch {
      return;
    }

    setPeersByUser((prev) => {
      const safePrev = prev && typeof prev === 'object' ? { ...prev } : {};
      let changed = false;
      Object.entries(INITIAL_PEERS_BY_USER).forEach(([uid, seedMap]) => {
        const currentMap = safePrev[uid] ? { ...safePrev[uid] } : {};
        Object.entries(seedMap).forEach(([peerId, status]) => {
          if (!currentMap[peerId]) {
            currentMap[peerId] = status;
            changed = true;
          }
        });
        safePrev[uid] = currentMap;
      });
      return changed ? safePrev : prev;
    });

    setNotificationsByUser((prev) => {
      const safePrev = prev && typeof prev === 'object' ? { ...prev } : {};
      let changed = false;
      Object.entries(INITIAL_PEERS_BY_USER).forEach(([uid, seedMap]) => {
        const existingList = Array.isArray(safePrev[uid]) ? safePrev[uid] : null;
        if (!existingList) return;
        const incomingNotifs = [];
        Object.entries(seedMap).forEach(([peerId, status]) => {
          if (status !== 'incoming') return;
          const alreadyExists = existingList.some(
            (n) => n.type === 'connection_request' && n.actorId === peerId
          );
          if (alreadyExists) return;
          const peer = findMemberProfile(peerId);
          if (!peer) return;
          const isAlm = peer.graduationYear !== undefined || peer.company !== undefined;
          incomingNotifs.push(
            createNotificationRecord({
              id: `init-req-${uid}-${peer.id}`,
              type: 'connection_request',
              title: 'New connection request',
              description: `${peer.name} wants to connect with you on Vistara.`,
              timestamp: '2026-12-03',
              actorId: peer.id,
              actorName: peer.name,
              actorRole: isAlm ? `${peer.role} at ${peer.company}` : `${peer.year} Student`,
              actorAvatar: peer.avatar || '',
              targetUrl: isAlm ? `/alumni/${peer.id}` : `/students/${peer.id}`,
              read: false,
            })
          );
        });
        if (incomingNotifs.length > 0) {
          safePrev[uid] = [...incomingNotifs, ...existingList];
          changed = true;
        }
      });
      return changed ? safePrev : prev;
    });
  }, [findMemberProfile, setPeersByUser, setNotificationsByUser]);

  useEffect(() => {
    try {
      if (window.localStorage.getItem('vistara-project-notifs-v1') === '1') return;
      window.localStorage.setItem('vistara-project-notifs-v1', '1');
    } catch {
      return;
    }

    setNotificationsByUser((prev) => {
      const safePrev = prev && typeof prev === 'object' ? { ...prev } : {};
      let changed = false;
      Object.keys(safePrev).forEach((uid) => {
        const existingList = Array.isArray(safePrev[uid]) ? safePrev[uid] : null;
        if (!existingList) return;
        const member = findMemberProfile(uid);
        const userObj =
          currentUserRef.current?.id === uid
            ? currentUserRef.current
            : member
            ? {
                ...member,
                role:
                  member.role === 'student' || member.role === 'alumni'
                    ? member.role
                    : member.graduationYear !== undefined || member.company !== undefined
                    ? 'alumni'
                    : 'student',
              }
            : null;
        if (!userObj) return;
        const rebuilt = buildInitialNotificationsForUser(userObj, {
          alumni: alumniRef.current || [],
          students: studentsRef.current || [],
          alumniPosts: alumniPostsRef.current || [],
          projects: projectsRef.current || [],
          hackathons: hackathonsRef.current || [],
          communityUpdates: communityUpdatesRef.current || [],
          peersByUser: peersByUserRef.current || {},
          messagesByThread: messagesByThreadRef.current || {},
        });
        const existingIds = new Set(existingList.map((n) => n.id));
        const missingProjectNotifs = rebuilt.filter(
          (n) => String(n.id || '').startsWith('init-proj-showcase-') && !existingIds.has(n.id)
        );
        if (missingProjectNotifs.length > 0) {
          safePrev[uid] = [...missingProjectNotifs, ...existingList].sort((a, b) =>
            String(b.timestamp).localeCompare(String(a.timestamp))
          );
          changed = true;
        }
      });
      return changed ? safePrev : prev;
    });
  }, [findMemberProfile, setNotificationsByUser]);

  const appendNotifications = useCallback(
    (recipientIds, payload) => {
      const isHackOrCommunity =
        payload?.type === 'hackathon_event' ||
        String(payload?.targetUrl || '').startsWith('/hackathons') ||
        String(payload?.targetUrl || '').startsWith('/communities');
      const alumniIdSet = new Set((alumniRef.current || []).map((a) => a.id));

      const ids = Array.from(
        new Set((Array.isArray(recipientIds) ? recipientIds : [recipientIds]).filter(Boolean))
      ).filter((id) => {
        if (id === 'guest' || id === currentUserRef.current?.id) return false;
        if (isHackOrCommunity && (alumniIdSet.has(id) || String(id).startsWith('alm-'))) {
          return false;
        }
        return true;
      });
      if (ids.length === 0) return;

      const actor = currentUserRef.current;
      const record = createNotificationRecord({
        actorId: actor?.id || '',
        actorName: actor?.name || payload.actorName || 'Vistara Member',
        actorRole: actor?.roleLabel || payload.actorRole || '',
        actorAvatar: actor?.avatar || payload.actorAvatar || '',
        ...payload,
        read: false,
      });

      setNotificationsByUser((prev) => {
        const safePrev = prev && typeof prev === 'object' ? { ...prev } : {};
        ids.forEach((uid) => {
          const existing = ensureUserNotificationList(safePrev, uid);
          safePrev[uid] = [record, ...existing];
        });
        return safePrev;
      });
    },
    [ensureUserNotificationList, setNotificationsByUser]
  );

  const loginAsRole = useCallback(
    async (roleKey, customEmail, password = '') => {
      const safeRole =
        roleKey === 'alumni' ? 'alumni' : roleKey === 'community' ? 'community' : 'student';
      const preset = DEFAULT_MEMBER_PROFILES[safeRole] || DEFAULT_MEMBER_PROFILES.student;
      const rolePool =
        safeRole === 'student'
          ? studentsRef.current || []
          : safeRole === 'alumni'
          ? alumniRef.current || []
          : communitiesRef.current || [];

      const trimmedCustomEmail = String(customEmail || '').trim().toLowerCase();
      const emailMatchedRecord = trimmedCustomEmail
        ? rolePool.find(
            (rec) => rec?.email && String(rec.email).trim().toLowerCase() === trimmedCustomEmail
          )
        : null;

      if (safeRole === 'community' && trimmedCustomEmail && !emailMatchedRecord) {
        const pendingOrRejectedReq = (communityRequestsRef.current || []).find(
          (r) =>
            r &&
            r.communityEmail &&
            String(r.communityEmail).trim().toLowerCase() === trimmedCustomEmail
        );
        if (pendingOrRejectedReq) {
          if (pendingOrRejectedReq.status === COMMUNITY_REQUEST_STATUS.REJECTED) {
            const err = new Error(
              `This community request was rejected${
                pendingOrRejectedReq.rejectionReason
                  ? `: ${pendingOrRejectedReq.rejectionReason}`
                  : '.'
              }`
            );
            err.code = 'COMMUNITY_REQUEST_REJECTED';
            throw err;
          }
          const err = new Error(
            'This community account is not active yet and is awaiting administrator approval.'
          );
          err.code = 'COMMUNITY_REQUEST_PENDING';
          throw err;
        }
      }

      const persistedRecord = emailMatchedRecord || rolePool.find((rec) => rec.id === preset.id);

      if (persistedRecord?.deletedAt) {
        const err = new Error(
          'Access denied: this account has been deactivated by a campus administrator.'
        );
        err.code = 'ACCOUNT_DEACTIVATED';
        throw err;
      }

      if (persistedRecord?.accountStatus === ACCOUNT_STATUS.SUSPENDED) {
        const reasonSuffix = persistedRecord.suspendedReason
          ? ` Reason: ${persistedRecord.suspendedReason}`
          : '';
        const err = new Error(
          `Access denied: this account is currently suspended.${reasonSuffix}`
        );
        err.code = 'ACCOUNT_SUSPENDED';
        throw err;
      }

      if (safeRole === 'community' && emailMatchedRecord) {
        const credsMap = communityCredentialsRef.current || {};
        const matchedCred = Object.values(credsMap).find(
          (c) =>
            c &&
            ((c.communityId && c.communityId === emailMatchedRecord.id) ||
              (c.email && c.email.trim().toLowerCase() === trimmedCustomEmail))
        );
        if (matchedCred) {
          if (!matchedCred.active) {
            const err = new Error('This community account is not active yet.');
            err.code = 'COMMUNITY_INACTIVE';
            throw err;
          }
          const ok = await verifyAdminPassword(
            password,
            matchedCred.passwordSalt,
            matchedCred.passwordHash
          );
          if (!ok) {
            const err = new Error('Invalid dedicated community email or password.');
            err.code = 'INVALID_CREDENTIALS';
            throw err;
          }
        }
      }

      const merged = {
        ...preset,
        ...(persistedRecord || {}),
        role: preset.role,
        roleLabel: preset.roleLabel,
        jobRole:
          safeRole === 'alumni'
            ? persistedRecord?.jobRole || persistedRecord?.role || preset.jobRole
            : '',
        yearOrBatch:
          safeRole === 'community'
            ? persistedRecord?.category || preset.yearOrBatch
            : persistedRecord?.yearOrBatch ||
              persistedRecord?.year ||
              (persistedRecord?.graduationYear
                ? `Class of ${persistedRecord.graduationYear}`
                : preset.yearOrBatch),
        email: customEmail
          ? customEmail.trim()
          : persistedRecord?.email || preset.email,
      };
      setCurrentUser(merged);
      return merged;
    },
    [setCurrentUser]
  );

  const loginAdmin = useCallback(
    async ({ email, password }) => {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      if (!normalizedEmail || !password) {
        throw new Error('Enter both administrator email and password.');
      }

      const memberSources = [
        ...(studentsRef.current || [])
          .filter((s) => !s.deletedAt)
          .map((s) => ({
            email: s.email,
            role: 'student',
            roleLabel: 'Student',
          })),
        ...(alumniRef.current || [])
          .filter((a) => !a.deletedAt)
          .map((a) => ({
            email: a.email,
            role: 'alumni',
            roleLabel: 'Alumni Mentor',
          })),
        ...(communitiesRef.current || [])
          .filter((c) => !c.deletedAt)
          .map((c) => ({
            email: c.email,
            role: 'community',
            roleLabel: 'Community',
          })),
        ...Object.values(DEFAULT_MEMBER_PROFILES).map((p) => ({
          email: p.email,
          role: p.role,
          roleLabel: p.roleLabel,
        })),
      ];

      const matchedMember = memberSources.find(
        (m) => m.email && m.email.trim().toLowerCase() === normalizedEmail
      );
      if (matchedMember) {
        const err = new Error(
          `Access denied: "${normalizedEmail}" belongs to a ${matchedMember.roleLabel} (${matchedMember.role.toUpperCase()}) account and is not authorized for administrator access.`
        );
        err.code = 'ACCESS_DENIED_ROLE';
        throw err;
      }

      const accounts = Array.isArray(adminAccountsRef.current) ? adminAccountsRef.current : [];
      const account = accounts.find(
        (acc) => acc?.email && acc.email.trim().toLowerCase() === normalizedEmail
      );

      if (!account) {
        const err = new Error('Invalid administrator email or password.');
        err.code = 'INVALID_CREDENTIALS';
        throw err;
      }

      if (account.role !== 'admin') {
        const err = new Error('Access denied: Administrator privileges are required.');
        err.code = 'ACCESS_DENIED_ROLE';
        throw err;
      }

      if (account.deletedAt) {
        const err = new Error(
          'Access denied: this administrator account has been deactivated.'
        );
        err.code = 'ACCOUNT_DEACTIVATED';
        throw err;
      }

      if (account.accountStatus === ACCOUNT_STATUS.SUSPENDED) {
        const reasonSuffix = account.suspendedReason
          ? ` Reason: ${account.suspendedReason}`
          : '';
        const err = new Error(
          `Access denied: this administrator account is currently suspended.${reasonSuffix}`
        );
        err.code = 'ACCOUNT_SUSPENDED';
        throw err;
      }

      const passwordMatches = await verifyAdminPassword(
        password,
        account.passwordSalt,
        account.passwordHash
      );
      if (!passwordMatches) {
        const err = new Error('Invalid administrator email or password.');
        err.code = 'INVALID_CREDENTIALS';
        throw err;
      }

      const adminSession = sanitizeAdminSession(account);
      setCurrentUser(adminSession);
      return adminSession;
    },
    [setCurrentUser]
  );

  const registerUser = useCallback(
    (payload) => {
      if (String(payload?.role || '').trim().toLowerCase() === 'admin') {
        throw new Error('Administrator accounts cannot be created via public registration.');
      }
      const roleKey =
        payload.role === 'alumni'
          ? 'alumni'
          : payload.role === 'community'
          ? 'community'
          : 'student';
      const todayIso = new Date().toISOString().slice(0, 10);
      const newUser = {
        id: roleKey === 'community' ? `com-${Date.now()}` : `usr-${Date.now()}`,
        name: payload.name.trim(),
        email: payload.email.trim(),
        role: roleKey,
        roleLabel:
          roleKey === 'alumni'
            ? 'Alumni Mentor'
            : roleKey === 'community'
            ? 'Community'
            : 'Student',
        jobRole: roleKey === 'alumni' ? String(payload.jobRole || '').trim() || 'Alumni Mentor' : '',
        company: roleKey === 'alumni' ? String(payload.company || '').trim() || 'Alumni Network' : '',
        location: roleKey === 'alumni' ? String(payload.location || '').trim() || 'India' : roleKey === 'community' ? 'Main Campus' : '',
        category: roleKey === 'community' ? 'Campus Club' : '',
        usn: payload.usn ? payload.usn.trim().toUpperCase() : '',
        department: payload.department,
        yearOrBatch: roleKey === 'community' ? 'Campus Community' : payload.graduationYear,
        year: payload.graduationYear || '1st Year B.E',
        graduationYear: payload.graduationYear || '2024',
        avatar:
          roleKey === 'alumni'
            ? '/images/avatar-1.webp'
            : roleKey === 'community'
            ? '/images/project-campus-pulse.webp'
            : '/images/avatar-5.webp',
        githubUrl: 'https://github.com/vistara',
        linkedinUrl: payload.linkedinUrl ? normalizeHttpUrl(payload.linkedinUrl) : '',
        resumeUrl: '',
        resumeName: '',
        resumeSize: 0,
        portfolioUrl: '',
        skills: ['Campus Member'],
        interests:
          roleKey === 'student'
            ? ['Software Engineering']
            : roleKey === 'community'
            ? ['Workshops', 'Campus Events']
            : [],
        mentorshipTopics: roleKey === 'alumni' ? ['Career Guidance'] : [],
        lookingForTeam: roleKey === 'student',
        preferredTrack: 'Campus Sustainability',
        teammateDeadline: roleKey === 'student' ? '2026-12-31' : '',
        teammateNote: '',
        teammateVisibility: 'public',
        teammateDepartments: [],
        bio:
          roleKey === 'community'
            ? 'Student-led campus community on Vistara.'
            : 'New Vistara community member.',
        utm: payload.utm,
        accountStatus: ACCOUNT_STATUS.ACTIVE,
        ...(roleKey === 'student'
          ? {
              verificationStatus: VERIFICATION_STATUS.UNVERIFIED,
              verifiedAt: '',
              verifiedBy: null,
              verificationReason: '',
            }
          : roleKey === 'alumni'
          ? {
              verificationStatus: ALUMNI_VERIFICATION_STATUS.PENDING,
              verificationNote: String(payload.verificationNote || '').trim(),
              submittedAt: todayIso,
              verifiedAt: '',
              verifiedBy: null,
              verificationReason: '',
            }
          : {}),
        createdAt: todayIso,
        updatedAt: todayIso,
      };
      setCurrentUser(newUser);
      if (roleKey === 'student') {
        setStudents((prev) => [newUser, ...prev]);
      } else if (roleKey === 'alumni') {
        setAlumni((prev) => [
          {
            ...newUser,
            role: newUser.jobRole,
          },
          ...prev,
        ]);
      } else {
        setCommunities((prev) => [
          {
            id: newUser.id,
            name: newUser.name,
            email: newUser.email,
            department: newUser.department,
            category: 'Campus Club',
            logo: newUser.name.slice(0, 2).toUpperCase(),
            banner: '/images/project-campus-pulse.webp',
            membersCount: 1,
            joined: true,
            lead: newUser.name,
            location: 'Main Campus',
            meetingSchedule: 'Weekly Campus Session',
            tags: newUser.interests,
            organizers: [],
            upcomingEvents: [],
            description: newUser.bio,
            accountStatus: ACCOUNT_STATUS.ACTIVE,
            createdAt: todayIso,
            updatedAt: todayIso,
          },
          ...prev,
        ]);
      }
      return newUser;
    },
    [setCurrentUser, setStudents, setAlumni, setCommunities]
  );

  const logout = useCallback(() => {
    setCurrentUser(null);
  }, [setCurrentUser]);

  const updateCurrentUserProfile = useCallback(
    (updates) => {
      const prev = currentUserRef.current;
      if (!prev) return null;

      const normalizedUpdates = {
        ...updates,
        ...(updates.linkedinUrl !== undefined
          ? { linkedinUrl: normalizeHttpUrl(updates.linkedinUrl) }
          : {}),
        ...(updates.githubUrl !== undefined
          ? { githubUrl: normalizeHttpUrl(updates.githubUrl) }
          : {}),
        ...(updates.portfolioUrl !== undefined
          ? { portfolioUrl: normalizeHttpUrl(updates.portfolioUrl) }
          : {}),
      };

      const updated = {
        ...prev,
        ...normalizedUpdates,
        updatedAt: new Date().toISOString().slice(0, 10),
      };

      setCurrentUser(updated);

      if (prev.role === 'student') {
        setStudents((sList) =>
          sList.map((s) =>
            s.id === prev.id
              ? {
                  ...s,
                  ...updated,
                  year: updated.yearOrBatch || updated.year || s.year,
                }
              : s
          )
        );
      }

      if (prev.role === 'alumni') {
        setAlumni((aList) =>
          aList.map((a) =>
            a.id === prev.id
              ? {
                  ...a,
                  ...updated,
                  role: updates.jobRole || a.role,
                  company: updates.company || a.company,
                  graduationYear: updates.graduationYear || a.graduationYear,
                }
              : a
          )
        );
      }

      if (prev.role === 'community') {
        setCommunities((cList) =>
          cList.map((c) =>
            c.id === prev.id
              ? {
                  ...c,
                  name: updated.name || c.name,
                  description: updated.bio || c.description,
                  location: updated.location || c.location,
                }
              : c
          )
        );
      }

      return updated;
    },
    [setCurrentUser, setStudents, setAlumni]
  );

  const uploadStudentResume = useCallback((studentId, file, onProgress) => {
    return new Promise((resolve, reject) => {
      const activeUser = currentUserRef.current;
      if (!activeUser || activeUser.role === 'alumni' || activeUser.id !== studentId) {
        reject(new Error('Unauthorized: only the logged-in student owner can upload a resume.'));
        return;
      }

      const fileError = validateResumeFile(file);
      if (fileError) {
        reject(new Error(fileError));
        return;
      }

      if (onProgress) onProgress(10);

      const reader = new FileReader();
      let progressTimer = null;

      reader.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          const pct = Math.min(85, Math.max(15, Math.round((event.loaded / event.total) * 85)));
          onProgress(pct);
        }
      };

      reader.onerror = () => {
        if (progressTimer) window.clearInterval(progressTimer);
        reject(new Error('Resume upload failed while reading the file. Please try again.'));
      };

      reader.onload = () => {
        const result = reader.result;
        if (typeof result !== 'string' || !result.startsWith('data:')) {
          reject(new Error('Resume upload failed: invalid file encoding.'));
          return;
        }
        let step = 85;
        if (onProgress) onProgress(step);
        progressTimer = window.setInterval(() => {
          step = Math.min(100, step + 15);
          if (onProgress) onProgress(step);
          if (step >= 100) {
            window.clearInterval(progressTimer);
            resolve({
              resumeUrl: result,
              resumeName: file.name,
              resumeSize: file.size,
            });
          }
        }, 120);
      };

      reader.readAsDataURL(file);
    });
  }, []);

  const updateStudentProfessionalLinks = useCallback(
    (memberId, payload) => {
      return new Promise((resolve, reject) => {
        window.setTimeout(() => {
          const activeUser = currentUserRef.current;
          if (!activeUser) {
            reject(new Error('Sign in required to update Professional Links.'));
            return;
          }
          if (activeUser.id !== memberId) {
            reject(
              new Error('Forbidden: only the logged-in profile owner can modify Professional Links.')
            );
            return;
          }

          const isAlumniAccount = activeUser.role === 'alumni';
          const nextLinkedin = normalizeHttpUrl(payload?.linkedinUrl);
          const nextGithub =
            payload?.githubUrl !== undefined
              ? normalizeHttpUrl(payload.githubUrl)
              : normalizeHttpUrl(activeUser.githubUrl);
          const nextPortfolio = normalizeHttpUrl(payload?.portfolioUrl);
          const rawResumeUrl = (payload?.resumeUrl || '').trim();
          const nextResumeUrl = isAlumniAccount
            ? (activeUser.resumeUrl || '').trim()
            : rawResumeUrl && !rawResumeUrl.startsWith('data:') && !rawResumeUrl.startsWith('blob:')
            ? normalizeHttpUrl(rawResumeUrl)
            : rawResumeUrl;
          const nextResumeName = isAlumniAccount
            ? activeUser.resumeName || ''
            : nextResumeUrl
            ? (payload?.resumeName || 'Resume').trim()
            : '';
          const nextResumeSize = isAlumniAccount
            ? Number(activeUser.resumeSize || 0)
            : nextResumeUrl
            ? Number(payload?.resumeSize || 0)
            : 0;

          const linkedinError = validateLinkedInUrl(nextLinkedin);
          if (linkedinError) {
            reject(new Error(linkedinError));
            return;
          }

          const githubError = validateGitHubUrl(nextGithub);
          if (githubError) {
            reject(new Error(githubError));
            return;
          }

          const portfolioError = validatePortfolioUrl(nextPortfolio);
          if (portfolioError) {
            reject(new Error(portfolioError));
            return;
          }

          if (
            !isAlumniAccount &&
            nextResumeUrl &&
            !/^(https?:\/\/|data:application\/|blob:)/i.test(nextResumeUrl)
          ) {
            reject(new Error('Invalid resume file or URL format.'));
            return;
          }

          if (!isAlumniAccount && nextResumeUrl && /^https?:\/\//i.test(nextResumeUrl)) {
            const resumeUrlError = validateResumeUrl(nextResumeUrl);
            if (resumeUrlError) {
              reject(new Error(resumeUrlError));
              return;
            }
          }

          const updatedFields = {
            linkedinUrl: nextLinkedin,
            githubUrl: nextGithub,
            portfolioUrl: nextPortfolio,
            ...(isAlumniAccount
              ? {}
              : {
                  resumeUrl: nextResumeUrl,
                  resumeName: nextResumeName,
                  resumeSize: nextResumeSize,
                }),
            updatedAt: new Date().toISOString().slice(0, 10),
          };

          const nextCurrentUser = { ...activeUser, ...updatedFields };

          if (isAlumniAccount) {
            const nextAlumni = (alumniRef.current || []).map((a) =>
              a.id === memberId ? { ...a, ...updatedFields } : a
            );
            try {
              window.localStorage.setItem('vistara-current-user', JSON.stringify(nextCurrentUser));
              window.localStorage.setItem('vistara-alumni-v1', JSON.stringify(nextAlumni));
            } catch {
              reject(
                new Error(
                  'Failed to save changes: browser storage quota exceeded.'
                )
              );
              return;
            }
            setCurrentUser(nextCurrentUser);
            setAlumni(nextAlumni);
            resolve(updatedFields);
            return;
          }

          const nextStudents = (studentsRef.current || []).map((s) =>
            s.id === memberId ? { ...s, ...updatedFields } : s
          );

          try {
            window.localStorage.setItem('vistara-current-user', JSON.stringify(nextCurrentUser));
            window.localStorage.setItem('vistara-students-v1', JSON.stringify(nextStudents));
          } catch {
            reject(
              new Error(
                'Failed to save changes: browser storage quota exceeded. Please try a smaller resume file.'
              )
            );
            return;
          }

          setCurrentUser(nextCurrentUser);
          setStudents(nextStudents);
          resolve(updatedFields);
        }, 220);
      });
    },
    [setCurrentUser, setStudents, setAlumni]
  );

  const toggleTeammateStatus = useCallback((studentId) => {
    setStudents((prev) =>
      prev.map((s) =>
        s.id === studentId ? { ...s, lookingForTeam: !s.lookingForTeam } : s
      )
    );
    setCurrentUser((prev) => {
      if (prev && prev.id === studentId) {
        return { ...prev, lookingForTeam: !prev.lookingForTeam };
      }
      return prev;
    });
  }, [setCurrentUser, setStudents]);

  const joinCommunity = useCallback((communityId) => {
    setCommunities((prev) =>
      prev.map((c) =>
        c.id === communityId && !c.joined
          ? { ...c, joined: true, membersCount: c.membersCount + 1 }
          : c
      )
    );
    const activeUser = currentUserRef.current;
    if (activeUser && activeUser.role === 'student') {
      try {
        const raw = window.localStorage.getItem('vistara-community-dashboard-v1');
        const map = raw ? JSON.parse(raw) : {};
        const targetCommunity = (communitiesRef.current || []).find((c) => c.id === communityId);
        const existingState =
          map[communityId] && typeof map[communityId] === 'object'
            ? map[communityId]
            : createInitialCommunityDashboardState(targetCommunity);
        const requests = Array.isArray(existingState.joinRequests) ? existingState.joinRequests : [];
        const alreadyRequested = requests.some(
          (r) =>
            r.studentId === activeUser.id ||
            (r.email && activeUser.email && r.email.toLowerCase() === activeUser.email.toLowerCase())
        );
        if (!alreadyRequested) {
          map[communityId] = {
            ...existingState,
            joinRequests: [
              {
                id: `jreq-${Date.now()}`,
                studentId: activeUser.id,
                name: activeUser.name,
                email: activeUser.email,
                department: activeUser.department || 'Computer Science & Engineering',
                year: activeUser.yearOrBatch || activeUser.year || 'Student',
                message: 'Requested to join this campus community via Vistara.',
                requestedAt: new Date().toISOString().slice(0, 10),
              },
              ...requests,
            ],
          };
          window.localStorage.setItem('vistara-community-dashboard-v1', JSON.stringify(map));
          appendNotifications(communityId, {
            type: 'community_join_request',
            communityId,
            title: `Join request: ${activeUser.name}`,
            description: `${activeUser.name} requested to join ${targetCommunity?.name || 'your community'}.`,
            targetUrl: '/profile?section=members',
          });
        }
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [appendNotifications]);

  const leaveCommunity = useCallback((communityId) => {
    setCommunities((prev) =>
      prev.map((c) =>
        c.id === communityId && c.joined
          ? { ...c, joined: false, membersCount: Math.max(0, c.membersCount - 1) }
          : c
      )
    );
  }, []);

  const fetchRecordById = useCallback((listRef, id, delayMs = 280) => {
    return new Promise((resolve, reject) => {
      window.setTimeout(() => {
        try {
          if (!id || typeof id !== 'string') {
            resolve(null);
            return;
          }
          const match = (listRef.current || []).find((item) => item.id === id) || null;
          resolve(match);
        } catch (err) {
          reject(err);
        }
      }, delayMs);
    });
  }, []);

  const fetchCommunityById = useCallback(
    (communityId) => fetchRecordById(communitiesRef, communityId),
    [fetchRecordById]
  );

  const fetchHackathonById = useCallback(
    (hackathonId) => fetchRecordById(hackathonsRef, hackathonId),
    [fetchRecordById]
  );

  const addCommunityUpdate = useCallback(
    (updateInput) => {
      const actor = currentUserRef.current;
      const targetCommunity = (communitiesRef.current || []).find(
        (c) => c.id === updateInput?.communityId
      );
      if (!canUserPublishCommunityPost(targetCommunity, actor)) {
        throw new Error(
          'Only approved, active communities and their authorized managers can publish community posts.'
        );
      }
      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const shouldPin = Boolean(updateInput.isPinned);
      const newUpdate = {
        id: updateInput.id || `cupd-${Date.now()}`,
        postType: FEED_POST_TYPES.COMMUNITY_POST,
        communityId: targetCommunity.id,
        communityName: targetCommunity.name,
        communityLogo: targetCommunity.logo || '📢',
        category: updateInput.category || targetCommunity.category || 'Community',
        author: targetCommunity.name,
        authorRole: `${targetCommunity.category || 'Campus'} Community`,
        createdByUserId: actor?.id || targetCommunity.id,
        title: String(updateInput.title || '').trim(),
        content: String(updateInput.content || '').trim(),
        schedule: String(updateInput.schedule || '').trim(),
        linkUrl: updateInput.linkUrl ? String(updateInput.linkUrl).trim() : '',
        photoUrl: updateInput.photoUrl ? String(updateInput.photoUrl).trim() : '',
        videoUrl: updateInput.videoUrl ? String(updateInput.videoUrl).trim() : '',
        fileAttachment: updateInput.fileAttachment || null,
        isPinned: shouldPin,
        pinnedBy: shouldPin ? actor?.name || targetCommunity.name : '',
        pinnedAt: shouldPin ? nowIso : '',
        createdAt: todayIso,
        createdTimestamp: nowIso,
        updatedAt: todayIso,
        likesCount: 0,
        likedBy: [],
        commentsCount: 0,
        comments: [],
      };
      setCommunityUpdates((prev) => [newUpdate, ...prev]);
      const studentTargets = (studentsRef.current || [])
        .filter((s) => !s.deletedAt && s.accountStatus !== ACCOUNT_STATUS.SUSPENDED)
        .map((s) => s.id);
      appendNotifications(studentTargets, {
        type: 'announcement',
        title: `${newUpdate.communityName}: ${newUpdate.title}`,
        description: newUpdate.content,
        targetUrl: '/',
      });
      return newUpdate;
    },
    [setCommunityUpdates, appendNotifications]
  );

  const likeCommunityUpdate = useCallback(
    (updateId) => {
      const actorId = currentUserRef.current?.id || 'guest';
      setCommunityUpdates((prev) =>
        prev.map((item) => (item.id === updateId ? toggleItemLike(item, actorId) : item))
      );
    },
    [setCommunityUpdates]
  );

  const addStudent = useCallback((studentInput) => {
    const newStudent = {
      id: `stu-${Date.now()}`,
      name: studentInput.name.trim(),
      email: studentInput.email ? studentInput.email.trim() : `${studentInput.name.toLowerCase().replace(/\s+/g, '.')}@vistara.edu.in`,
      role: 'student',
      roleLabel: 'Student',
      year: studentInput.year || '1st Year B.E',
      department: studentInput.department || 'Computer Science & Engineering',
      usn: studentInput.usn ? studentInput.usn.trim().toUpperCase() : `1IP26CS${Math.floor(100 + Math.random() * 900)}`,
      avatar: studentInput.avatar || `https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&h=256&q=80`,
      skills: Array.isArray(studentInput.skills) ? studentInput.skills : (studentInput.skillsText ? studentInput.skillsText.split(',').map((s) => s.trim()).filter(Boolean) : ['Java', 'Spring Boot']),
      interests: studentInput.interests || ['Software Engineering', 'Open Source'],
      linkedinUrl: normalizeHttpUrl(studentInput.linkedinUrl),
      githubUrl: normalizeHttpUrl(studentInput.githubUrl),
      portfolioUrl: normalizeHttpUrl(studentInput.portfolioUrl),
      lookingForTeam: studentInput.lookingForTeam ?? true,
      preferredTrack: studentInput.preferredTrack || 'Campus Sustainability',
      teammateDeadline: studentInput.teammateDeadline || '2026-12-31',
      teammateNote: studentInput.teammateNote || '',
      teammateVisibility: studentInput.teammateVisibility || 'public',
      teammateDepartments: Array.isArray(studentInput.teammateDepartments)
        ? studentInput.teammateDepartments
        : [],
      bio: studentInput.bio ? studentInput.bio.trim() : 'Enthusiastic engineering student eager to collaborate on projects.',
      certificates: studentInput.certificates || [],
      experiences: studentInput.experiences || [],
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      verificationStatus: VERIFICATION_STATUS.UNVERIFIED,
      verifiedAt: '',
      verifiedBy: null,
      verificationReason: '',
      createdAt: new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    setStudents((prev) => [newStudent, ...prev]);
    return newStudent;
  }, []);

  const addAlumni = useCallback((alumniInput) => {
    const newAlumni = {
      id: `alm-${Date.now()}`,
      name: alumniInput.name.trim(),
      email: alumniInput.email ? alumniInput.email.trim() : `${alumniInput.name.toLowerCase().replace(/\s+/g, '.')}@alumni.vistara.edu.in`,
      role: alumniInput.jobRole || alumniInput.role || 'Senior Software Engineer',
      company: alumniInput.company || 'Tech Systems',
      graduationYear: alumniInput.graduationYear || '2023',
      department: alumniInput.department || 'Computer Science & Engineering',
      location: alumniInput.location || 'Bengaluru, India',
      avatar: alumniInput.avatar || `https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=256&h=256&q=80`,
      skills: Array.isArray(alumniInput.skills) ? alumniInput.skills : (alumniInput.skillsText ? alumniInput.skillsText.split(',').map((s) => s.trim()).filter(Boolean) : ['Java', 'Spring Boot', 'Redis']),
      mentorshipTopics: alumniInput.mentorshipTopics || ['System Design', 'Interview Preparation', 'Career Guidance'],
      linkedinUrl: normalizeHttpUrl(alumniInput.linkedinUrl),
      githubUrl: normalizeHttpUrl(alumniInput.githubUrl),
      portfolioUrl: normalizeHttpUrl(alumniInput.portfolioUrl),
      bio: alumniInput.bio ? alumniInput.bio.trim() : 'Alumni mentor happy to guide students with career planning and interview prep.',
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      verificationStatus: ALUMNI_VERIFICATION_STATUS.PENDING,
      verificationNote: String(alumniInput.verificationNote || '').trim(),
      submittedAt: new Date().toISOString().slice(0, 10),
      verifiedAt: '',
      verifiedBy: null,
      verificationReason: '',
      createdAt: new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    setAlumni((prev) => [newAlumni, ...prev]);
    return newAlumni;
  }, []);

  const addAlumniPost = useCallback(
    (postInput) => {
      const actor = currentUserRef.current;
      if (!actor || actor.role !== 'alumni' || actor.accountStatus === ACCOUNT_STATUS.SUSPENDED) {
        throw new Error('Only active signed-in alumni accounts can publish alumni posts.');
      }
      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const shouldPin = Boolean(postInput.isPinned);
      const newPost = {
        id: `apost-${Date.now()}`,
        postType: FEED_POST_TYPES.ALUMNI_POST,
        authorId: actor.id,
        author: actor.name,
        authorRole: actor.jobRole
          ? `${actor.jobRole} at ${actor.company || 'Alumni Network'}`
          : 'Alumni Mentor',
        authorAvatar: actor.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&h=256&q=80',
        title: postInput.title.trim(),
        content: postInput.content.trim(),
        category: postInput.category || 'Mentorship',
        tags: Array.isArray(postInput.tags)
          ? Array.from(new Set(postInput.tags.map((t) => String(t).trim()).filter(Boolean)))
          : String(postInput.tags || '')
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean),
        linkUrl: postInput.linkUrl ? postInput.linkUrl.trim() : '',
        schedule: postInput.schedule ? postInput.schedule.trim() : '',
        photoUrl: postInput.photoUrl ? postInput.photoUrl.trim() : '',
        videoUrl: postInput.videoUrl ? postInput.videoUrl.trim() : '',
        fileAttachment: postInput.fileAttachment || null,
        mediaAttachments: postInput.mediaAttachments || [],
        isPinned: shouldPin,
        pinnedBy: shouldPin ? actor.name : '',
        pinnedAt: shouldPin ? nowIso : '',
        createdAt: todayIso,
        createdTimestamp: nowIso,
        updatedAt: todayIso,
        likesCount: 0,
        likedBy: [],
        commentsCount: 0,
        comments: [],
      };
      setAlumniPosts((prev) => [newPost, ...prev]);
      const tagsLower = (newPost.tags || []).map((t) => t.toLowerCase());
      const isOpportunity =
        tagsLower.some((t) => t.includes('intern') || t.includes('job') || t.includes('referral')) ||
        (newPost.category || '').toLowerCase().includes('hiring');
      const studentTargets = (studentsRef.current || []).map((s) => s.id);
      appendNotifications(studentTargets, {
        type: isOpportunity ? 'opportunity' : 'announcement',
        title: isOpportunity ? `New Opportunity: ${newPost.title}` : `Announcement: ${newPost.title}`,
        description: `${newPost.author} shared: ${newPost.content}`,
        targetUrl: '/',
      });
      return newPost;
    },
    [setAlumniPosts, appendNotifications]
  );

  const toggleItemLike = (item, actorId) => {
    const likedBy = Array.isArray(item.likedBy) ? item.likedBy : [];
    const alreadyLiked = likedBy.includes(actorId);
    const nextLikedBy = alreadyLiked
      ? likedBy.filter((id) => id !== actorId)
      : [...likedBy, actorId];
    const baseCount = Number(item.likesCount || 0);
    const nextCount = alreadyLiked ? Math.max(0, baseCount - 1) : baseCount + 1;
    return {
      ...item,
      likedBy: nextLikedBy,
      likesCount: nextCount,
    };
  };

  const likeAlumniPost = useCallback(
    (postId) => {
      const actorId = currentUser?.id || 'guest';
      const targetPost = (alumniPostsRef.current || []).find((p) => p.id === postId);
      const wasLiked = Boolean(
        targetPost && Array.isArray(targetPost.likedBy) && targetPost.likedBy.includes(actorId)
      );
      setAlumniPosts((prev) =>
        prev.map((post) => (post.id === postId ? toggleItemLike(post, actorId) : post))
      );
      if (!wasLiked && targetPost?.authorId && targetPost.authorId !== actorId) {
        appendNotifications(targetPost.authorId, {
          type: 'engagement',
          title: 'New like on your post',
          description: `${currentUser?.name || 'A campus member'} liked "${targetPost.title}".`,
          targetUrl: '/',
        });
      }
    },
    [currentUser?.id, currentUser?.name, setAlumniPosts, appendNotifications]
  );

  const addAlumniPostComment = useCallback(
    (postId, commentText) => {
      const trimmed = String(commentText || '').trim();
      if (!postId || !trimmed) return null;
      const targetPost = (alumniPostsRef.current || []).find((p) => p.id === postId);
      const newComment = {
        id: `acmt-${Date.now()}`,
        authorId: currentUser?.id || 'guest',
        author: currentUser?.name || 'Campus Member',
        authorRole:
          currentUser?.roleLabel ||
          (currentUser?.role === 'admin' ? 'Official Administration' : 'Student'),
        authorAvatar: currentUser?.avatar || '/images/avatar-5.webp',
        text: trimmed,
        createdAt: new Date().toISOString().slice(0, 10),
      };
      setAlumniPosts((prev) =>
        prev.map((post) => {
          if (post.id !== postId) return post;
          const existingComments = Array.isArray(post.comments) ? post.comments : [];
          const nextComments = [...existingComments, newComment];
          return {
            ...post,
            comments: nextComments,
            commentsCount: nextComments.length,
          };
        })
      );
      if (targetPost?.authorId && targetPost.authorId !== currentUser?.id) {
        appendNotifications(targetPost.authorId, {
          type: 'engagement',
          title: `New comment on "${targetPost.title}"`,
          description: `${newComment.author}: ${trimmed}`,
          targetUrl: '/',
        });
      }
      return newComment;
    },
    [currentUser, setAlumniPosts, appendNotifications]
  );

  const deleteAlumniPostComment = useCallback(
    (postId, commentId) => {
      if (!postId || !commentId) return;
      setAlumniPosts((prev) =>
        prev.map((post) => {
          if (post.id !== postId) return post;
          const existingComments = Array.isArray(post.comments) ? post.comments : [];
          const target = existingComments.find((c) => c.id === commentId);
          if (
            target &&
            currentUser &&
            currentUser.role !== 'admin' &&
            target.authorId !== currentUser.id &&
            post.authorId !== currentUser.id
          ) {
            return post;
          }
          const nextComments = existingComments.filter((c) => c.id !== commentId);
          return {
            ...post,
            comments: nextComments,
            commentsCount: nextComments.length,
          };
        })
      );
    },
    [currentUser, setAlumniPosts]
  );

  const addProject = useCallback(
    (projectInput) => {
      const newProject = {
        id: `proj-${Date.now()}`,
        title: projectInput.title.trim(),
        domain: projectInput.domain.trim(),
        thumbnail: projectInput.thumbnail || null,
        videoUrl: projectInput.videoUrl ? String(projectInput.videoUrl).trim() : '',
        summary: projectInput.summary.trim(),
        description: projectInput.description.trim(),
        techStack: projectInput.techStack
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
        team: [currentUser ? currentUser.name : 'Campus Contributor'],
        githubUrl: projectInput.githubUrl.trim(),
        deploymentUrl: projectInput.deploymentUrl.trim(),
        ownerId: currentUser ? currentUser.id : 'guest',
        likesCount: 0,
        likedBy: [],
        alumniSupport: Array.isArray(projectInput.alumniSupport)
          ? projectInput.alumniSupport
          : [],
        updatedAt: new Date().toISOString().slice(0, 10),
      };
      setProjects((prev) => [newProject, ...prev]);
      const creditedAlumniIds = (newProject.alumniSupport || [])
        .map((s) => s.id)
        .filter(Boolean);
      if (creditedAlumniIds.length > 0) {
        appendNotifications(creditedAlumniIds, {
          type: 'project_interaction',
          title: `Credited on "${newProject.title}"`,
          description: `${currentUser?.name || 'A student'} published "${newProject.title}" with your alumni support attribution.`,
          targetUrl: `/projects/${newProject.id}`,
        });
      }
      const creditedSet = new Set(creditedAlumniIds);
      const generalTargets = [
        ...(studentsRef.current || []).map((s) => s.id),
        ...(alumniRef.current || []).map((a) => a.id),
      ].filter((id) => id && !creditedSet.has(id));
      if (generalTargets.length > 0) {
        appendNotifications(generalTargets, {
          type: 'project_interaction',
          title: `New project: "${newProject.title}"`,
          description: `${currentUser?.name || 'A campus contributor'} published "${newProject.title}" in ${newProject.domain}.`,
          targetUrl: `/projects/${newProject.id}`,
        });
      }
      return newProject;
    },
    [currentUser, appendNotifications]
  );

  const likeProject = useCallback(
    (projectId) => {
      const actorId = currentUser?.id || 'guest';
      const targetProj = (projectsRef.current || []).find((p) => p.id === projectId);
      const wasLiked = Boolean(
        targetProj && Array.isArray(targetProj.likedBy) && targetProj.likedBy.includes(actorId)
      );
      setProjects((prev) =>
        prev.map((project) => (project.id === projectId ? toggleItemLike(project, actorId) : project))
      );
      if (!wasLiked && targetProj?.ownerId && targetProj.ownerId !== actorId) {
        appendNotifications(targetProj.ownerId, {
          type: 'engagement',
          title: `New like on "${targetProj.title}"`,
          description: `${currentUser?.name || 'A campus member'} liked your project.`,
          targetUrl: `/projects/${targetProj.id}`,
        });
      }
    },
    [currentUser?.id, currentUser?.name, setProjects, appendNotifications]
  );

  const joinProjectAsAlumni = useCallback(
    (projectId, roleType = 'Mentored by') => {
      const activeUser = currentUserRef.current;
      if (!activeUser || activeUser.role !== 'alumni' || !projectId) return null;
      const targetProj = (projectsRef.current || []).find((p) => p.id === projectId);
      const allowedRoles = ['Mentored by', 'Guided by', 'Funded by'];
      const safeRole = allowedRoles.includes(roleType) ? roleType : 'Mentored by';
      const entry = {
        id: activeUser.id,
        name: activeUser.name,
        roleType: safeRole,
        company: activeUser.company || '',
        jobRole: activeUser.jobRole || '',
        joinedAt: new Date().toISOString().slice(0, 10),
      };
      setProjects((prev) =>
        prev.map((project) => {
          if (project.id !== projectId) return project;
          const existing = Array.isArray(project.alumniSupport) ? project.alumniSupport : [];
          const filtered = existing.filter((item) => item.id !== activeUser.id);
          return {
            ...project,
            alumniSupport: [...filtered, entry],
          };
        })
      );
      if (targetProj?.ownerId && targetProj.ownerId !== activeUser.id) {
        appendNotifications(targetProj.ownerId, {
          type: 'project_interaction',
          title: `${safeRole} ${activeUser.name}`,
          description: `${activeUser.name} joined your project "${targetProj.title}" (${safeRole}).`,
          targetUrl: `/projects/${targetProj.id}`,
        });
      }
      return entry;
    },
    [setProjects, appendNotifications]
  );

  const leaveProjectAsAlumni = useCallback(
    (projectId) => {
      const activeUser = currentUserRef.current;
      if (!activeUser || activeUser.role !== 'alumni' || !projectId) return;
      setProjects((prev) =>
        prev.map((project) => {
          if (project.id !== projectId) return project;
          const existing = Array.isArray(project.alumniSupport) ? project.alumniSupport : [];
          return {
            ...project,
            alumniSupport: existing.filter((item) => item.id !== activeUser.id),
          };
        })
      );
    },
    [setProjects]
  );

  const updateProject = useCallback(
    (projectId, projectInput) => {
      const activeUser = currentUserRef.current;
      let updatedProject = null;
      setProjects((prev) =>
        prev.map((project) => {
          if (project.id !== projectId) return project;
          if (project.ownerId && (!activeUser || project.ownerId !== activeUser.id)) {
            return project;
          }
          const techList = Array.isArray(projectInput.techStack)
            ? projectInput.techStack
            : String(projectInput.techStack || '')
                .split(',')
                .map((item) => item.trim())
                .filter(Boolean);
          updatedProject = {
            ...project,
            title: String(projectInput.title || '').trim(),
            domain: String(projectInput.domain || '').trim(),
            thumbnail: projectInput.thumbnail || null,
            videoUrl: projectInput.videoUrl ? String(projectInput.videoUrl).trim() : '',
            summary: String(projectInput.summary || '').trim(),
            description: String(projectInput.description || '').trim(),
            techStack: techList,
            githubUrl: String(projectInput.githubUrl || '').trim(),
            deploymentUrl: String(projectInput.deploymentUrl || '').trim(),
            alumniSupport: Array.isArray(projectInput.alumniSupport)
              ? projectInput.alumniSupport
              : Array.isArray(project.alumniSupport)
              ? project.alumniSupport
              : [],
            updatedAt: new Date().toISOString().slice(0, 10),
          };
          return updatedProject;
        })
      );
      return updatedProject;
    },
    [setProjects]
  );

  const deleteProject = useCallback(
    (projectId) => {
      setProjects((prev) => {
        const target = prev.find((p) => p.id === projectId);
        if (target && target.ownerId && currentUser && target.ownerId !== currentUser.id) {
          return prev;
        }
        return prev.filter((p) => p.id !== projectId);
      });
    },
    [currentUser]
  );

  const addQuestion = useCallback(
    (questionInput) => {
      if (currentUser?.role === 'alumni') {
        return null;
      }
      const newQuestion = {
        id: `q-${Date.now()}`,
        title: questionInput.title.trim(),
        body: questionInput.body.trim(),
        tag: questionInput.tag,
        author: currentUser ? currentUser.name : 'Campus Visitor',
        authorRole: currentUser ? currentUser.roleLabel : 'Guest',
        createdAt: new Date().toISOString().slice(0, 10),
        upvotes: 1,
        answers: [],
      };
      setQuestions((prev) => [newQuestion, ...prev]);
      const alumniIds = (alumniRef.current || []).map((a) => a.id);
      appendNotifications(alumniIds, {
        type: 'engagement',
        title: `New Q&A Question (${newQuestion.tag})`,
        description: `${newQuestion.author} asked: ${newQuestion.title}`,
        targetUrl: '/questions',
      });
      return newQuestion;
    },
    [currentUser, appendNotifications]
  );

  const upvoteQuestion = useCallback((questionId) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === questionId ? { ...q, upvotes: q.upvotes + 1 } : q))
    );
  }, []);

  const addAnswer = useCallback(
    (questionId, answerText) => {
      const targetQuestion = (questionsRef.current || []).find((q) => q.id === questionId);
      const newAnswer = {
        id: `ans-${Date.now()}`,
        author: currentUser ? currentUser.name : 'Campus Member',
        authorRole: currentUser ? currentUser.roleLabel : 'Student',
        body: answerText.trim(),
        createdAt: new Date().toISOString().slice(0, 10),
      };
      setQuestions((prev) =>
        prev.map((q) =>
          q.id === questionId ? { ...q, answers: [...q.answers, newAnswer] } : q
        )
      );
      if (targetQuestion?.author) {
        const questionAuthor = findMemberProfile('', targetQuestion.author);
        if (questionAuthor?.id && questionAuthor.id !== currentUser?.id) {
          appendNotifications(questionAuthor.id, {
            type: 'engagement',
            title: `New answer on your question`,
            description: `${newAnswer.author} answered "${targetQuestion.title}"`,
            targetUrl: '/questions',
          });
        }
      }
      return newAnswer;
    },
    [currentUser, findMemberProfile, appendNotifications]
  );

  const submitHackathonApplication = useCallback((appInput) => {
    const chosenDomain = (appInput.domain || appInput.track || '').trim();
    const newApp = {
      id: `app-${Date.now()}`,
      hackathonId: appInput.hackathonId || `custom-${Date.now()}`,
      hackathonTitle: appInput.hackathonTitle.trim(),
      hackathonUrl: (appInput.hackathonUrl || '').trim(),
      teamFinderDeadline: appInput.teamFinderDeadline || '',
      otherInfo: (appInput.otherInfo || '').trim(),
      teamName: appInput.teamName.trim(),
      leadName: appInput.leadName.trim(),
      leadEmail: appInput.leadEmail.trim(),
      track: chosenDomain,
      domain: chosenDomain,
      projectType: (appInput.projectType || '').trim(),
      memberCount: Number(appInput.memberCount),
      pitch: appInput.pitch.trim(),
      status: 'Pending',
      visibility: appInput.visibility || 'public',
      targetDepartments:
        appInput.visibility === 'department' && Array.isArray(appInput.targetDepartments)
          ? appInput.targetDepartments
          : [],
      submittedById: currentUser?.id || '',
      submittedAt: new Date().toISOString().slice(0, 10),
    };
    setApplications((prev) => [newApp, ...prev]);
    const studentTargets = (studentsRef.current || []).map((s) => s.id);
    appendNotifications(studentTargets, {
      type: 'hackathon_event',
      title: `Hackathon Team Search: ${newApp.hackathonTitle}`,
      description: `${newApp.leadName} (${newApp.teamName}) is looking for teammates in ${newApp.domain || 'Hackathon'}.`,
      targetUrl: '/hackathons',
    });
    return newApp;
  }, [currentUser, appendNotifications]);

  const updateApplicationStatus = useCallback((applicationId, nextStatus) => {
    setApplications((prev) =>
      prev.map((app) => (app.id === applicationId ? { ...app, status: nextStatus } : app))
    );
  }, []);

  const deleteHackathonApplication = useCallback(
    (applicationId) => {
      setApplications((prev) => {
        const target = prev.find((app) => app.id === applicationId);
        if (target && !isApplicationOwner(target, currentUser)) {
          return prev;
        }
        return prev.filter((app) => app.id !== applicationId);
      });
    },
    [currentUser]
  );

  const peers = useMemo(() => {
    if (!currentUser?.id || !peersByUser || typeof peersByUser !== 'object') {
      return {};
    }
    return peersByUser[currentUser.id] || {};
  }, [peersByUser, currentUser]);

  const sendPeerRequest = useCallback(
    (targetId) => {
      if (!currentUser?.id || !targetId || currentUser.id === targetId) return false;
      let sent = false;
      setPeersByUser((prev) => {
        const safePrev = prev && typeof prev === 'object' ? { ...prev } : {};
        const userPeers = safePrev[currentUser.id] ? { ...safePrev[currentUser.id] } : {};
        if (userPeers[targetId]) return safePrev;

        userPeers[targetId] = 'pending';
        safePrev[currentUser.id] = userPeers;

        const targetPeers = safePrev[targetId] ? { ...safePrev[targetId] } : {};
        targetPeers[currentUser.id] = 'incoming';
        safePrev[targetId] = targetPeers;

        sent = true;
        return safePrev;
      });
      if (sent) {
        appendNotifications(targetId, {
          type: 'connection_request',
          title: 'New connection request',
          description: `${currentUser.name} sent you a connection request.`,
          targetUrl:
            currentUser.role === 'alumni'
              ? `/alumni/${currentUser.id}`
              : currentUser.role === 'community'
              ? `/communities/${currentUser.id}`
              : `/students/${currentUser.id}`,
        });
      }
      return sent;
    },
    [currentUser, setPeersByUser, appendNotifications]
  );

  const acceptConnectionRequest = useCallback(
    (targetId) => {
      if (!currentUser?.id || !targetId) return;
      setPeersByUser((prev) => {
        const safePrev = prev && typeof prev === 'object' ? { ...prev } : {};
        const userPeers = safePrev[currentUser.id] ? { ...safePrev[currentUser.id] } : {};
        const targetPeers = safePrev[targetId] ? { ...safePrev[targetId] } : {};

        userPeers[targetId] = 'connected';
        targetPeers[currentUser.id] = 'connected';

        safePrev[currentUser.id] = userPeers;
        safePrev[targetId] = targetPeers;
        return safePrev;
      });
      setNotificationsByUser((prev) => {
        const safePrev = prev && typeof prev === 'object' ? prev : {};
        const list = Array.isArray(safePrev[currentUser.id]) ? safePrev[currentUser.id] : [];
        const hasMatch = list.some(
          (n) => n.type === 'connection_request' && n.actorId === targetId && !n.read
        );
        if (!hasMatch) return prev;
        return {
          ...safePrev,
          [currentUser.id]: list.map((n) =>
            n.type === 'connection_request' && n.actorId === targetId
              ? { ...n, read: true }
              : n
          ),
        };
      });
      appendNotifications(targetId, {
        type: 'connection_accepted',
        title: 'Connection request accepted',
        description: `${currentUser.name} accepted your connection request.`,
        targetUrl:
          currentUser.role === 'alumni'
            ? `/alumni/${currentUser.id}`
            : `/students/${currentUser.id}`,
      });
    },
    [currentUser, setPeersByUser, setNotificationsByUser, appendNotifications]
  );

  const removePeer = useCallback(
    (targetId) => {
      if (!currentUser?.id || !targetId) return;
      setPeersByUser((prev) => {
        const safePrev = prev && typeof prev === 'object' ? { ...prev } : {};
        const userPeers = safePrev[currentUser.id] ? { ...safePrev[currentUser.id] } : {};
        const targetPeers = safePrev[targetId] ? { ...safePrev[targetId] } : {};

        delete userPeers[targetId];
        delete targetPeers[currentUser.id];

        safePrev[currentUser.id] = userPeers;
        safePrev[targetId] = targetPeers;
        return safePrev;
      });
      setNotificationsByUser((prev) => {
        const safePrev = prev && typeof prev === 'object' ? prev : {};
        const list = Array.isArray(safePrev[currentUser.id]) ? safePrev[currentUser.id] : [];
        const nextList = list.filter(
          (n) => !(n.type === 'connection_request' && n.actorId === targetId)
        );
        if (nextList.length === list.length) return prev;
        return {
          ...safePrev,
          [currentUser.id]: nextList,
        };
      });
    },
    [currentUser, setPeersByUser, setNotificationsByUser]
  );

  const sendMessage = useCallback(
    ({ recipientId, studentId, alumniId, text }) => {
      const targetId = recipientId || (currentUser?.id === studentId ? alumniId : studentId);
      if (!currentUser?.id || !targetId) return null;
      const trimmed = text.trim();
      if (!trimmed) return null;

      const threadKey = [currentUser.id, targetId].sort().join('__');
      const now = new Date();
      const timestamp = `${now.toISOString().slice(0, 10)} ${now.toTimeString().slice(0, 5)}`;
      const newMessage = {
        id: `msg-${Date.now()}`,
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderRole: currentUser.role,
        text: trimmed,
        createdAt: timestamp,
      };

      setMessagesByThread((prev) => {
        const safePrev = prev && typeof prev === 'object' ? prev : {};
        const existing = Array.isArray(safePrev[threadKey]) ? safePrev[threadKey] : [];
        return {
          ...safePrev,
          [threadKey]: [...existing, newMessage],
        };
      });

      appendNotifications(targetId, {
        type: 'message',
        title: `New message from ${currentUser.name}`,
        description: trimmed,
        timestamp,
        targetUrl: `/messages?to=${currentUser.id}`,
      });

      return newMessage;
    },
    [currentUser, setMessagesByThread, appendNotifications]
  );

  const deleteMessage = useCallback(
    (recipientId, messageId) => {
      if (!currentUser?.id || !recipientId || !messageId) return;
      const threadKey = [currentUser.id, recipientId].sort().join('__');
      setMessagesByThread((prev) => {
        const safePrev = prev && typeof prev === 'object' ? prev : {};
        const existing = Array.isArray(safePrev[threadKey]) ? safePrev[threadKey] : [];
        const nextThread = existing.filter((m) => m.id !== messageId);
        return {
          ...safePrev,
          [threadKey]: nextThread,
        };
      });
    },
    [currentUser, setMessagesByThread]
  );

  const clearThreadHistory = useCallback(
    (recipientId) => {
      if (!currentUser?.id || !recipientId) return;
      const threadKey = [currentUser.id, recipientId].sort().join('__');
      setMessagesByThread((prev) => {
        const safePrev = prev && typeof prev === 'object' ? prev : {};
        if (!safePrev[threadKey]) return safePrev;
        const next = { ...safePrev };
        delete next[threadKey];
        return next;
      });
    },
    [currentUser, setMessagesByThread]
  );

  const notifications = useMemo(() => {
    if (
      !currentUser?.id ||
      currentUser.role === 'admin' ||
      !notificationsByUser ||
      typeof notificationsByUser !== 'object'
    ) {
      return [];
    }
    const rawList = Array.isArray(notificationsByUser[currentUser.id])
      ? notificationsByUser[currentUser.id]
      : [];
    if (currentUser.role === 'alumni') {
      return rawList.filter(
        (item) =>
          item.type !== 'hackathon_event' &&
          !String(item.targetUrl || '').startsWith('/hackathons') &&
          !String(item.targetUrl || '').startsWith('/communities')
      );
    }
    if (currentUser.role === 'community') {
      return rawList.filter(
        (item) =>
          item.communityId === currentUser.id ||
          String(item.id || '').startsWith(`init-com-${currentUser.id}`) ||
          String(item.targetUrl || '').startsWith('/profile') ||
          String(item.targetUrl || '').startsWith(`/communities/${currentUser.id}`)
      );
    }
    return rawList;
  }, [currentUser, notificationsByUser]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((item) => !item.read).length,
    [notifications]
  );

  const markNotificationAsRead = useCallback(
    (notificationId) => {
      if (!currentUser?.id || !notificationId) return;
      setNotificationsByUser((prev) => {
        const safePrev = prev && typeof prev === 'object' ? prev : {};
        const existing = Array.isArray(safePrev[currentUser.id]) ? safePrev[currentUser.id] : [];
        return {
          ...safePrev,
          [currentUser.id]: existing.map((item) =>
            item.id === notificationId ? { ...item, read: true } : item
          ),
        };
      });
    },
    [currentUser?.id, setNotificationsByUser]
  );

  const toggleNotificationRead = useCallback(
    (notificationId) => {
      if (!currentUser?.id || !notificationId) return;
      setNotificationsByUser((prev) => {
        const safePrev = prev && typeof prev === 'object' ? prev : {};
        const existing = Array.isArray(safePrev[currentUser.id]) ? safePrev[currentUser.id] : [];
        return {
          ...safePrev,
          [currentUser.id]: existing.map((item) =>
            item.id === notificationId ? { ...item, read: !item.read } : item
          ),
        };
      });
    },
    [currentUser?.id, setNotificationsByUser]
  );

  const markAllNotificationsAsRead = useCallback(() => {
    if (!currentUser?.id) return;
    setNotificationsByUser((prev) => {
      const safePrev = prev && typeof prev === 'object' ? prev : {};
      const existing = Array.isArray(safePrev[currentUser.id]) ? safePrev[currentUser.id] : [];
      return {
        ...safePrev,
        [currentUser.id]: existing.map((item) => ({ ...item, read: true })),
      };
    });
  }, [currentUser?.id, setNotificationsByUser]);

  const deleteNotification = useCallback(
    (notificationId) => {
      if (!currentUser?.id || !notificationId) return;
      setNotificationsByUser((prev) => {
        const safePrev = prev && typeof prev === 'object' ? prev : {};
        const existing = Array.isArray(safePrev[currentUser.id]) ? safePrev[currentUser.id] : [];
        return {
          ...safePrev,
          [currentUser.id]: existing.filter((item) => item.id !== notificationId),
        };
      });
    },
    [currentUser?.id, setNotificationsByUser]
  );

  const activeStudents = useMemo(
    () =>
      (students || []).filter(
        (s) => !s?.deletedAt && s?.accountStatus !== ACCOUNT_STATUS.SUSPENDED
      ),
    [students]
  );

  const activeAlumni = useMemo(
    () =>
      (alumni || []).filter(
        (a) => !a?.deletedAt && a?.accountStatus !== ACCOUNT_STATUS.SUSPENDED
      ),
    [alumni]
  );

  const activeCommunities = useMemo(
    () =>
      (communities || []).filter(
        (c) => !c?.deletedAt && c?.accountStatus !== ACCOUNT_STATUS.SUSPENDED
      ),
    [communities]
  );

  const adminUsers = useMemo(
    () =>
      buildUnifiedUsersList({
        students,
        alumni,
        communities,
        adminAccounts,
        includeDeleted: false,
      }),
    [students, alumni, communities, adminAccounts]
  );

  const adminUsersRef = useRef(adminUsers);
  adminUsersRef.current = adminUsers;

  const findRawUserLocation = useCallback((userId) => {
    const stu = (studentsRef.current || []).find((r) => r.id === userId && !r.deletedAt);
    if (stu) return { role: 'student', record: stu };
    const alm = (alumniRef.current || []).find((r) => r.id === userId && !r.deletedAt);
    if (alm) return { role: 'alumni', record: alm };
    const com = (communitiesRef.current || []).find((r) => r.id === userId && !r.deletedAt);
    if (com) return { role: 'community', record: com };
    const adm = (adminAccountsRef.current || []).find((r) => r.id === userId && !r.deletedAt);
    if (adm) return { role: 'admin', record: adm };
    return null;
  }, []);

  const recordAdminActivity = useCallback(
    ({ actionType, targetUser, reason = '', details = '' }) => {
      const actor = currentUserRef.current;
      const entry = {
        id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actionType,
        timestamp: new Date().toISOString(),
        adminId: actor?.id || 'adm-unknown',
        adminName: actor?.name || 'Administrator',
        adminEmail: actor?.email || '',
        targetId: targetUser?.id || '',
        targetName: targetUser?.name || 'Unknown User',
        targetEmail: targetUser?.email || '',
        targetRole: targetUser?.roleDisplay || String(targetUser?.role || '').toUpperCase(),
        reason: String(reason || '').trim(),
        details: String(details || '').trim(),
        provisional: true,
      };
      setAdminActivityLogs((prev) => [entry, ...(Array.isArray(prev) ? prev : [])].slice(0, 150));
      return entry;
    },
    [setAdminActivityLogs]
  );

  const adminCreateUser = useCallback(
    async (payload) => {
      if (currentUserRef.current?.role !== 'admin') {
        throw new Error('Unauthorized: only signed-in administrators can create users.');
      }
      const role = normalizeRoleKey(payload?.role);
      const validationErrors = validateUserForm(payload, {
        mode: 'create',
        existingUsers: adminUsersRef.current,
        requireAdminPassword: role === 'admin',
      });
      if (Object.keys(validationErrors).length > 0) {
        const firstMsg = Object.values(validationErrors)[0];
        const err = new Error(firstMsg);
        err.fieldErrors = validationErrors;
        throw err;
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const trimmedName = payload.name.trim();
      const trimmedEmail = payload.email.trim().toLowerCase();
      let createdRaw = null;

      if (role === 'student') {
        createdRaw = {
          id: `stu-${Date.now()}`,
          name: trimmedName,
          email: trimmedEmail,
          role: 'student',
          roleLabel: 'Student',
          department: payload.department.trim(),
          year: String(payload.year || '1st Year B.E').trim(),
          graduationYear: String(payload.graduationYear || '').trim(),
          usn: String(payload.usn || '').trim().toUpperCase(),
          avatar: '/images/avatar-5.webp',
          githubUrl: normalizeHttpUrl(payload.githubUrl),
          linkedinUrl: normalizeHttpUrl(payload.linkedinUrl),
          portfolioUrl: normalizeHttpUrl(payload.portfolioUrl),
          resumeUrl: '',
          resumeName: '',
          resumeSize: 0,
          skills: Array.isArray(payload.skills) && payload.skills.length > 0 ? payload.skills : ['Campus Member'],
          interests: Array.isArray(payload.interests) && payload.interests.length > 0 ? payload.interests : ['Engineering'],
          lookingForTeam: Boolean(payload.lookingForTeam),
          preferredTrack: payload.preferredTrack || 'Campus Sustainability',
          teammateDeadline: '',
          teammateNote: '',
          teammateVisibility: 'public',
          teammateDepartments: [],
          bio: String(payload.bio || '').trim() || 'Student account provisioned by campus administration.',
          certificates: [],
          experiences: [],
          accountStatus: ACCOUNT_STATUS.ACTIVE,
          verificationStatus: VERIFICATION_STATUS.UNVERIFIED,
          verifiedAt: '',
          verifiedBy: null,
          verificationReason: '',
          createdAt: todayIso,
          updatedAt: todayIso,
        };
        setStudents((prev) => [createdRaw, ...prev]);
      } else if (role === 'alumni') {
        const jobRole = String(payload.jobRole || '').trim();
        createdRaw = {
          id: `alm-${Date.now()}`,
          name: trimmedName,
          email: trimmedEmail,
          role: jobRole,
          jobRole,
          company: String(payload.company || '').trim(),
          location: String(payload.location || '').trim() || 'India',
          department: payload.department.trim(),
          graduationYear: Number(payload.graduationYear) || String(payload.graduationYear).trim(),
          usn: String(payload.usn || '').trim().toUpperCase(),
          avatar: '/images/avatar-1.webp',
          githubUrl: normalizeHttpUrl(payload.githubUrl),
          linkedinUrl: normalizeHttpUrl(payload.linkedinUrl),
          portfolioUrl: normalizeHttpUrl(payload.portfolioUrl),
          skills: Array.isArray(payload.skills) && payload.skills.length > 0 ? payload.skills : ['Mentorship'],
          mentorshipTopics:
            Array.isArray(payload.mentorshipTopics) && payload.mentorshipTopics.length > 0
              ? payload.mentorshipTopics
              : ['Career Guidance'],
          bio: String(payload.bio || '').trim() || 'Alumni mentor account provisioned by campus administration.',
          accountStatus: ACCOUNT_STATUS.ACTIVE,
          verificationStatus: ALUMNI_VERIFICATION_STATUS.PENDING,
          verificationNote: String(payload.verificationNote || '').trim(),
          submittedAt: todayIso,
          verifiedAt: '',
          verifiedBy: null,
          verificationReason: '',
          createdAt: todayIso,
          updatedAt: todayIso,
        };
        setAlumni((prev) => [createdRaw, ...prev]);
      } else if (role === 'community') {
        createdRaw = {
          id: `com-${Date.now()}`,
          name: trimmedName,
          email: trimmedEmail,
          department: String(payload.department || '').trim(),
          category: String(payload.category || '').trim(),
          logo: trimmedName.slice(0, 2).toUpperCase(),
          banner: '/images/project-campus-pulse.webp',
          membersCount: 1,
          joined: false,
          lead: String(payload.lead || '').trim(),
          location: String(payload.location || '').trim(),
          meetingSchedule: String(payload.meetingSchedule || '').trim() || 'Weekly Campus Session',
          tags: Array.isArray(payload.tags) && payload.tags.length > 0 ? payload.tags : ['Campus Club'],
          organizers: [],
          upcomingEvents: [],
          description:
            String(payload.bio || payload.description || '').trim() ||
            'Campus community account provisioned by Vistara administration.',
          accountStatus: ACCOUNT_STATUS.ACTIVE,
          createdAt: todayIso,
          updatedAt: todayIso,
        };
        setCommunities((prev) => [createdRaw, ...prev]);
      } else if (role === 'admin') {
        const salt = generateSaltHex(16);
        const hash = await hashAdminPassword(payload.password, salt);
        createdRaw = {
          id: `adm-${Date.now()}`,
          name: trimmedName,
          email: trimmedEmail,
          role: 'admin',
          roleLabel: 'Administrator',
          department: String(payload.adminDepartment || payload.department || 'Campus Administration').trim(),
          passwordSalt: salt,
          passwordHash: hash,
          accountStatus: ACCOUNT_STATUS.ACTIVE,
          createdAt: todayIso,
          updatedAt: todayIso,
        };
        setAdminAccounts((prev) => [createdRaw, ...(Array.isArray(prev) ? prev : [])]);
      }

      const normalized = normalizeUserRecord(createdRaw, role);
      recordAdminActivity({
        actionType: 'USER_CREATED',
        targetUser: normalized,
        details: `Provisioned new ${normalized.roleDisplay} account.`,
      });
      return normalized;
    },
    [setStudents, setAlumni, setCommunities, setAdminAccounts, recordAdminActivity]
  );

  const adminUpdateUser = useCallback(
    async (userId, payload) => {
      if (currentUserRef.current?.role !== 'admin') {
        throw new Error('Unauthorized: only signed-in administrators can update users.');
      }
      const found = findRawUserLocation(userId);
      if (!found) {
        throw new Error('Target user account could not be found.');
      }

      const prevRole = found.role;
      const prevRecord = found.record;
      const nextRole = normalizeRoleKey(payload?.role || prevRole);
      const isRoleChange = Boolean(nextRole && nextRole !== prevRole);

      if (isRoleChange) {
        if (userId === currentUserRef.current?.id && nextRole !== 'admin') {
          throw new Error('You cannot change your own active administrator account role.');
        }
        if (prevRole === 'admin') {
          const guard = checkAdminAccountGuard({
            targetUser: normalizeUserRecord(prevRecord, 'admin'),
            currentUser: currentUserRef.current,
            allUsers: adminUsersRef.current,
            actionLabel: 'change the role of',
          });
          if (!guard.allowed) {
            throw new Error(guard.reason);
          }
        }
      }

      const requireAdminPassword = isRoleChange && nextRole === 'admin';
      const validationErrors = validateUserForm(
        { ...payload, role: nextRole },
        {
          mode: 'edit',
          existingUsers: adminUsersRef.current,
          excludeUserId: userId,
          requireAdminPassword,
        }
      );
      if (Object.keys(validationErrors).length > 0) {
        const firstMsg = Object.values(validationErrors)[0];
        const err = new Error(firstMsg);
        err.fieldErrors = validationErrors;
        throw err;
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const trimmedName = payload.name.trim();
      const trimmedEmail = String(payload.email || '').trim().toLowerCase();
      let updatedRaw = null;

      if (!isRoleChange) {
        if (prevRole === 'student') {
          updatedRaw = {
            ...prevRecord,
            name: trimmedName,
            email: trimmedEmail,
            department: payload.department.trim(),
            year: String(payload.year ?? prevRecord.year ?? '').trim(),
            graduationYear: String(payload.graduationYear ?? prevRecord.graduationYear ?? '').trim(),
            usn: String(payload.usn ?? prevRecord.usn ?? '').trim().toUpperCase(),
            bio: payload.bio !== undefined ? String(payload.bio).trim() : prevRecord.bio,
            skills: Array.isArray(prevRecord.skills) ? prevRecord.skills : [],
            interests: Array.isArray(prevRecord.interests) ? prevRecord.interests : [],
            updatedAt: todayIso,
          };
          setStudents((prev) => prev.map((r) => (r.id === userId ? updatedRaw : r)));
        } else if (prevRole === 'alumni') {
          const jobRole = String(payload.jobRole || prevRecord.jobRole || prevRecord.role || '').trim();
          updatedRaw = {
            ...prevRecord,
            name: trimmedName,
            email: trimmedEmail,
            department: payload.department.trim(),
            graduationYear: Number(payload.graduationYear) || String(payload.graduationYear).trim(),
            role: jobRole,
            jobRole,
            company: String(payload.company || '').trim(),
            location: String(payload.location || prevRecord.location || '').trim(),
            bio: payload.bio !== undefined ? String(payload.bio).trim() : prevRecord.bio,
            skills: Array.isArray(prevRecord.skills) ? prevRecord.skills : [],
            mentorshipTopics: Array.isArray(prevRecord.mentorshipTopics) ? prevRecord.mentorshipTopics : [],
            updatedAt: todayIso,
          };
          setAlumni((prev) => prev.map((r) => (r.id === userId ? updatedRaw : r)));
        } else if (prevRole === 'community') {
          updatedRaw = {
            ...prevRecord,
            name: trimmedName,
            email: trimmedEmail,
            department: String(payload.department ?? prevRecord.department ?? '').trim(),
            category: String(payload.category || prevRecord.category || '').trim(),
            lead: String(payload.lead || prevRecord.lead || '').trim(),
            location: String(payload.location || prevRecord.location || '').trim(),
            meetingSchedule: String(payload.meetingSchedule ?? prevRecord.meetingSchedule ?? '').trim(),
            description:
              payload.bio !== undefined
                ? String(payload.bio).trim()
                : payload.description !== undefined
                ? String(payload.description).trim()
                : prevRecord.description,
            tags: Array.isArray(prevRecord.tags) ? prevRecord.tags : [],
            organizers: Array.isArray(prevRecord.organizers) ? prevRecord.organizers : [],
            upcomingEvents: Array.isArray(prevRecord.upcomingEvents) ? prevRecord.upcomingEvents : [],
            updatedAt: todayIso,
          };
          setCommunities((prev) => prev.map((r) => (r.id === userId ? updatedRaw : r)));
        } else if (prevRole === 'admin') {
          updatedRaw = {
            ...prevRecord,
            name: trimmedName,
            email: trimmedEmail,
            department: String(
              payload.adminDepartment || payload.department || prevRecord.department || 'Campus Administration'
            ).trim(),
            updatedAt: todayIso,
          };
          setAdminAccounts((prev) =>
            (Array.isArray(prev) ? prev : []).map((r) => (r.id === userId ? updatedRaw : r))
          );
          if (currentUserRef.current?.id === userId) {
            setCurrentUser(sanitizeAdminSession(updatedRaw));
          }
        }

        const normalized = normalizeUserRecord(updatedRaw, prevRole);
        recordAdminActivity({
          actionType: 'USER_UPDATED',
          targetUser: normalized,
          details: `Updated ${normalized.roleDisplay} profile and account details.`,
        });
        return normalized;
      }

      // Role migration across collections
      const baseMeta = {
        id: prevRecord.id,
        name: trimmedName,
        email: trimmedEmail,
        accountStatus: prevRecord.accountStatus || ACCOUNT_STATUS.ACTIVE,
        suspendedReason: prevRecord.suspendedReason || '',
        suspendedAt: prevRecord.suspendedAt || '',
        suspendedBy: prevRecord.suspendedBy || null,
        createdAt: prevRecord.createdAt || prevRecord.updatedAt || todayIso,
        updatedAt: todayIso,
      };

      if (nextRole === 'student') {
        updatedRaw = {
          ...baseMeta,
          role: 'student',
          roleLabel: 'Student',
          department: String(payload.department || prevRecord.department || 'Computer Science & Engineering').trim(),
          year: String(payload.year || '1st Year B.E').trim(),
          graduationYear: String(payload.graduationYear || '').trim(),
          usn: String(payload.usn || prevRecord.usn || '').trim().toUpperCase(),
          avatar: prevRecord.avatar || '/images/avatar-5.webp',
          githubUrl: prevRecord.githubUrl || '',
          linkedinUrl: prevRecord.linkedinUrl || '',
          portfolioUrl: prevRecord.portfolioUrl || '',
          resumeUrl: prevRecord.resumeUrl || '',
          resumeName: prevRecord.resumeName || '',
          resumeSize: Number(prevRecord.resumeSize || 0),
          skills: Array.isArray(prevRecord.skills) ? prevRecord.skills : ['Campus Member'],
          interests: Array.isArray(prevRecord.interests) ? prevRecord.interests : [],
          lookingForTeam: Boolean(prevRecord.lookingForTeam),
          preferredTrack: prevRecord.preferredTrack || 'Campus Sustainability',
          teammateDeadline: prevRecord.teammateDeadline || '',
          teammateNote: prevRecord.teammateNote || '',
          teammateVisibility: prevRecord.teammateVisibility || 'public',
          teammateDepartments: Array.isArray(prevRecord.teammateDepartments)
            ? prevRecord.teammateDepartments
            : [],
          bio: String(payload.bio || prevRecord.bio || prevRecord.description || '').trim(),
          certificates: Array.isArray(prevRecord.certificates) ? prevRecord.certificates : [],
          experiences: Array.isArray(prevRecord.experiences) ? prevRecord.experiences : [],
          verificationStatus: VERIFICATION_STATUS.UNVERIFIED,
          verifiedAt: '',
          verifiedBy: null,
          verificationReason: '',
        };
      } else if (nextRole === 'alumni') {
        const jobRole = String(payload.jobRole || 'Alumni Mentor').trim();
        updatedRaw = {
          ...baseMeta,
          role: jobRole,
          jobRole,
          company: String(payload.company || 'Alumni Network').trim(),
          location: String(payload.location || prevRecord.location || 'India').trim(),
          department: String(payload.department || prevRecord.department || 'Computer Science & Engineering').trim(),
          graduationYear: Number(payload.graduationYear) || String(payload.graduationYear || '2024').trim(),
          usn: String(payload.usn || prevRecord.usn || '').trim().toUpperCase(),
          avatar: prevRecord.avatar || '/images/avatar-1.webp',
          githubUrl: prevRecord.githubUrl || '',
          linkedinUrl: prevRecord.linkedinUrl || '',
          portfolioUrl: prevRecord.portfolioUrl || '',
          skills: Array.isArray(prevRecord.skills) ? prevRecord.skills : ['Mentorship'],
          mentorshipTopics: Array.isArray(prevRecord.mentorshipTopics)
            ? prevRecord.mentorshipTopics
            : ['Career Guidance'],
          bio: String(payload.bio || prevRecord.bio || prevRecord.description || '').trim(),
          verificationStatus: ALUMNI_VERIFICATION_STATUS.PENDING,
          verificationNote: String(payload.verificationNote || '').trim(),
          submittedAt: todayIso,
          verifiedAt: '',
          verifiedBy: null,
          verificationReason: '',
        };
      } else if (nextRole === 'community') {
        updatedRaw = {
          ...baseMeta,
          department: String(payload.department || prevRecord.department || '').trim(),
          category: String(payload.category || 'Campus Club').trim(),
          logo: trimmedName.slice(0, 2).toUpperCase(),
          banner: prevRecord.banner || '/images/project-campus-pulse.webp',
          membersCount: typeof prevRecord.membersCount === 'number' ? prevRecord.membersCount : 1,
          joined: Boolean(prevRecord.joined),
          lead: String(payload.lead || trimmedName).trim(),
          location: String(payload.location || 'Main Campus').trim(),
          meetingSchedule: String(payload.meetingSchedule || 'Weekly Campus Session').trim(),
          tags: Array.isArray(prevRecord.tags) ? prevRecord.tags : ['Campus Club'],
          organizers: Array.isArray(prevRecord.organizers) ? prevRecord.organizers : [],
          upcomingEvents: Array.isArray(prevRecord.upcomingEvents) ? prevRecord.upcomingEvents : [],
          description: String(payload.bio || prevRecord.bio || prevRecord.description || '').trim(),
        };
      } else if (nextRole === 'admin') {
        const salt = generateSaltHex(16);
        const hash = await hashAdminPassword(payload.password, salt);
        updatedRaw = {
          ...baseMeta,
          role: 'admin',
          roleLabel: 'Administrator',
          department: String(
            payload.adminDepartment || payload.department || 'Campus Administration'
          ).trim(),
          passwordSalt: salt,
          passwordHash: hash,
        };
      }

      if (prevRole === 'student') {
        setStudents((prev) => prev.filter((r) => r.id !== userId));
      } else if (prevRole === 'alumni') {
        setAlumni((prev) => prev.filter((r) => r.id !== userId));
      } else if (prevRole === 'community') {
        setCommunities((prev) => prev.filter((r) => r.id !== userId));
      } else if (prevRole === 'admin') {
        setAdminAccounts((prev) => (Array.isArray(prev) ? prev : []).filter((r) => r.id !== userId));
      }

      if (nextRole === 'student') {
        setStudents((prev) => [updatedRaw, ...prev]);
      } else if (nextRole === 'alumni') {
        setAlumni((prev) => [updatedRaw, ...prev]);
      } else if (nextRole === 'community') {
        setCommunities((prev) => [updatedRaw, ...prev]);
      } else if (nextRole === 'admin') {
        setAdminAccounts((prev) => [updatedRaw, ...(Array.isArray(prev) ? prev : [])]);
      }

      const normalized = normalizeUserRecord(updatedRaw, nextRole);
      recordAdminActivity({
        actionType: 'ROLE_CHANGED',
        targetUser: normalized,
        reason: payload.roleChangeReason || '',
        details: `Changed role from ${prevRole.toUpperCase()} to ${nextRole.toUpperCase()}.`,
      });
      return normalized;
    },
    [
      findRawUserLocation,
      setStudents,
      setAlumni,
      setCommunities,
      setAdminAccounts,
      setCurrentUser,
      recordAdminActivity,
    ]
  );

  const adminSuspendUser = useCallback(
    (userId, reason) => {
      if (currentUserRef.current?.role !== 'admin') {
        throw new Error('Unauthorized: administrator authentication required.');
      }
      const trimmedReason = String(reason || '').trim();
      if (trimmedReason.length < 5) {
        throw new Error('Provide a suspension reason (at least 5 characters).');
      }
      const found = findRawUserLocation(userId);
      if (!found) {
        throw new Error('Target user account could not be found.');
      }

      const normalizedTarget = normalizeUserRecord(found.record, found.role);
      const guard = checkAdminAccountGuard({
        targetUser: normalizedTarget,
        currentUser: currentUserRef.current,
        allUsers: adminUsersRef.current,
        actionLabel: 'suspend',
      });
      if (!guard.allowed) {
        throw new Error(guard.reason);
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const actor = {
        id: currentUserRef.current.id,
        name: currentUserRef.current.name,
        email: currentUserRef.current.email,
      };
      const patch = {
        accountStatus: ACCOUNT_STATUS.SUSPENDED,
        suspendedReason: trimmedReason,
        suspendedAt: new Date().toISOString(),
        suspendedBy: actor,
        updatedAt: todayIso,
      };

      if (found.role === 'student') {
        setStudents((prev) => prev.map((r) => (r.id === userId ? { ...r, ...patch } : r)));
      } else if (found.role === 'alumni') {
        setAlumni((prev) => prev.map((r) => (r.id === userId ? { ...r, ...patch } : r)));
      } else if (found.role === 'community') {
        setCommunities((prev) => prev.map((r) => (r.id === userId ? { ...r, ...patch } : r)));
      } else if (found.role === 'admin') {
        setAdminAccounts((prev) =>
          (Array.isArray(prev) ? prev : []).map((r) => (r.id === userId ? { ...r, ...patch } : r))
        );
      }

      recordAdminActivity({
        actionType: 'USER_SUSPENDED',
        targetUser: normalizedTarget,
        reason: trimmedReason,
        details: `Suspended ${normalizedTarget.roleDisplay} account.`,
      });
    },
    [
      findRawUserLocation,
      setStudents,
      setAlumni,
      setCommunities,
      setAdminAccounts,
      recordAdminActivity,
    ]
  );

  const adminReactivateUser = useCallback(
    (userId, note = '') => {
      if (currentUserRef.current?.role !== 'admin') {
        throw new Error('Unauthorized: administrator authentication required.');
      }
      const found = findRawUserLocation(userId);
      if (!found) {
        throw new Error('Target user account could not be found.');
      }

      const normalizedTarget = normalizeUserRecord(found.record, found.role);
      const todayIso = new Date().toISOString().slice(0, 10);
      const patch = {
        accountStatus: ACCOUNT_STATUS.ACTIVE,
        suspendedReason: '',
        suspendedAt: '',
        suspendedBy: null,
        updatedAt: todayIso,
      };

      if (found.role === 'student') {
        setStudents((prev) => prev.map((r) => (r.id === userId ? { ...r, ...patch } : r)));
      } else if (found.role === 'alumni') {
        setAlumni((prev) => prev.map((r) => (r.id === userId ? { ...r, ...patch } : r)));
      } else if (found.role === 'community') {
        setCommunities((prev) => prev.map((r) => (r.id === userId ? { ...r, ...patch } : r)));
      } else if (found.role === 'admin') {
        setAdminAccounts((prev) =>
          (Array.isArray(prev) ? prev : []).map((r) => (r.id === userId ? { ...r, ...patch } : r))
        );
      }

      recordAdminActivity({
        actionType: 'USER_REACTIVATED',
        targetUser: normalizedTarget,
        reason: String(note || '').trim(),
        details: `Reactivated ${normalizedTarget.roleDisplay} account.`,
      });
    },
    [
      findRawUserLocation,
      setStudents,
      setAlumni,
      setCommunities,
      setAdminAccounts,
      recordAdminActivity,
    ]
  );

  const adminSoftDeleteUser = useCallback(
    (userId, reason = '') => {
      if (currentUserRef.current?.role !== 'admin') {
        throw new Error('Unauthorized: administrator authentication required.');
      }
      const found = findRawUserLocation(userId);
      if (!found) {
        throw new Error('Target user account could not be found.');
      }

      const normalizedTarget = normalizeUserRecord(found.record, found.role);
      const guard = checkAdminAccountGuard({
        targetUser: normalizedTarget,
        currentUser: currentUserRef.current,
        allUsers: adminUsersRef.current,
        actionLabel: 'deactivate',
      });
      if (!guard.allowed) {
        throw new Error(guard.reason);
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const actor = {
        id: currentUserRef.current.id,
        name: currentUserRef.current.name,
        email: currentUserRef.current.email,
      };
      const patch = {
        deletedAt: new Date().toISOString(),
        deletedBy: actor,
        deletionReason: String(reason || '').trim(),
        updatedAt: todayIso,
      };

      // Soft-delete preserves historical profile, projects, messages, and community records.
      if (found.role === 'student') {
        setStudents((prev) => prev.map((r) => (r.id === userId ? { ...r, ...patch } : r)));
      } else if (found.role === 'alumni') {
        setAlumni((prev) => prev.map((r) => (r.id === userId ? { ...r, ...patch } : r)));
      } else if (found.role === 'community') {
        setCommunities((prev) => prev.map((r) => (r.id === userId ? { ...r, ...patch } : r)));
      } else if (found.role === 'admin') {
        setAdminAccounts((prev) =>
          (Array.isArray(prev) ? prev : []).map((r) => (r.id === userId ? { ...r, ...patch } : r))
        );
      }

      recordAdminActivity({
        actionType: 'USER_DEACTIVATED',
        targetUser: normalizedTarget,
        reason: String(reason || '').trim(),
        details: `Soft-deleted/deactivated ${normalizedTarget.roleDisplay} account while preserving historical records.`,
      });
    },
    [
      findRawUserLocation,
      setStudents,
      setAlumni,
      setCommunities,
      setAdminAccounts,
      recordAdminActivity,
    ]
  );

  const applyStudentVerificationUpdate = useCallback(
    (studentIds, nextStatus, reason = '') => {
      if (currentUserRef.current?.role !== 'admin') {
        throw new Error('Unauthorized: administrator authentication required.');
      }

      const idSet = new Set(
        (Array.isArray(studentIds) ? studentIds : [studentIds]).filter(Boolean)
      );
      if (idSet.size === 0) {
        throw new Error('Select at least one student account.');
      }

      const rawStudents = studentsRef.current || [];
      const matchedStudents = rawStudents.filter(
        (stu) => stu && !stu.deletedAt && idSet.has(stu.id)
      );
      if (matchedStudents.length === 0) {
        throw new Error('No eligible active student records were found for verification.');
      }

      const isVerifying = nextStatus === VERIFICATION_STATUS.VERIFIED;
      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const actor = {
        id: currentUserRef.current.id,
        name: currentUserRef.current.name,
        email: currentUserRef.current.email,
      };
      const trimmedReason = String(reason || '').trim();

      const patch = isVerifying
        ? {
            verificationStatus: VERIFICATION_STATUS.VERIFIED,
            verifiedAt: nowIso,
            verifiedBy: actor,
            verificationReason: trimmedReason,
            updatedAt: todayIso,
          }
        : {
            verificationStatus: VERIFICATION_STATUS.UNVERIFIED,
            verifiedAt: '',
            verifiedBy: null,
            verificationReason: trimmedReason,
            updatedAt: todayIso,
          };

      const matchedIdSet = new Set(matchedStudents.map((s) => s.id));
      setStudents((prev) =>
        (prev || []).map((stu) => (matchedIdSet.has(stu.id) ? { ...stu, ...patch } : stu))
      );

      if (matchedStudents.length === 1) {
        const target = normalizeUserRecord(matchedStudents[0], 'student');
        recordAdminActivity({
          actionType: isVerifying ? 'STUDENT_VERIFIED' : 'STUDENT_UNVERIFIED',
          targetUser: target,
          reason: trimmedReason,
          details: isVerifying
            ? `Marked student account as VERIFIED.`
            : `Marked student account as UNVERIFIED.`,
        });
      } else {
        const namesPreview = matchedStudents
          .slice(0, 3)
          .map((s) => s.name)
          .join(', ');
        const suffix =
          matchedStudents.length > 3 ? ` +${matchedStudents.length - 3} more` : '';
        recordAdminActivity({
          actionType: isVerifying ? 'BULK_STUDENT_VERIFIED' : 'BULK_STUDENT_UNVERIFIED',
          targetUser: {
            id: Array.from(matchedIdSet).join(','),
            name: `${matchedStudents.length} Students (${namesPreview}${suffix})`,
            email: '',
            roleDisplay: 'STUDENT',
          },
          reason: trimmedReason,
          details: isVerifying
            ? `Bulk verified ${matchedStudents.length} student accounts.`
            : `Bulk marked ${matchedStudents.length} student accounts as UNVERIFIED.`,
        });
      }

      return matchedStudents.length;
    },
    [setStudents, recordAdminActivity]
  );

  const adminVerifyStudent = useCallback(
    (studentId, reason = '') =>
      applyStudentVerificationUpdate([studentId], VERIFICATION_STATUS.VERIFIED, reason),
    [applyStudentVerificationUpdate]
  );

  const adminUnverifyStudent = useCallback(
    (studentId, reason = '') =>
      applyStudentVerificationUpdate([studentId], VERIFICATION_STATUS.UNVERIFIED, reason),
    [applyStudentVerificationUpdate]
  );

  const adminBulkUpdateStudentVerification = useCallback(
    (studentIds, targetStatus, reason = '') =>
      applyStudentVerificationUpdate(studentIds, targetStatus, reason),
    [applyStudentVerificationUpdate]
  );

  const applyAlumniVerificationDecision = useCallback(
    (alumniId, nextStatus, reason = '') => {
      if (currentUserRef.current?.role !== 'admin') {
        throw new Error('Unauthorized: administrator authentication required.');
      }

      const rawAlumni = alumniRef.current || [];
      const targetRecord = rawAlumni.find((a) => a && !a.deletedAt && a.id === alumniId);
      if (!targetRecord) {
        throw new Error('Target alumni application could not be found.');
      }

      const isApproved = nextStatus === ALUMNI_VERIFICATION_STATUS.APPROVED;
      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const actor = {
        id: currentUserRef.current.id,
        name: currentUserRef.current.name,
        email: currentUserRef.current.email,
      };
      const trimmedReason = String(reason || '').trim();

      const patch = isApproved
        ? {
            verificationStatus: ALUMNI_VERIFICATION_STATUS.APPROVED,
            verifiedAt: nowIso,
            verifiedBy: actor,
            verificationReason: trimmedReason,
            updatedAt: todayIso,
          }
        : {
            verificationStatus: ALUMNI_VERIFICATION_STATUS.REJECTED,
            verifiedAt: nowIso,
            verifiedBy: actor,
            verificationReason: trimmedReason,
            updatedAt: todayIso,
          };

      const updatedRecord = { ...targetRecord, ...patch };
      setAlumni((prev) =>
        (prev || []).map((item) => (item.id === alumniId ? updatedRecord : item))
      );

      if (currentUserRef.current?.id === alumniId) {
        setCurrentUser((prev) => (prev ? { ...prev, ...patch } : prev));
      }

      const normalized = normalizeUserRecord(updatedRecord, 'alumni');
      recordAdminActivity({
        actionType: isApproved ? 'ALUMNI_APPROVED' : 'ALUMNI_REJECTED',
        targetUser: normalized,
        reason: trimmedReason,
        details: isApproved
          ? `Approved alumni verification application.`
          : `Rejected alumni verification application.`,
      });

      return normalized;
    },
    [setAlumni, setCurrentUser, recordAdminActivity]
  );

  const adminApproveAlumni = useCallback(
    (alumniId, reason = '') =>
      applyAlumniVerificationDecision(alumniId, ALUMNI_VERIFICATION_STATUS.APPROVED, reason),
    [applyAlumniVerificationDecision]
  );

  const adminRejectAlumni = useCallback(
    (alumniId, reason = '') =>
      applyAlumniVerificationDecision(alumniId, ALUMNI_VERIFICATION_STATUS.REJECTED, reason),
    [applyAlumniVerificationDecision]
  );

  const safeCommunityRequests = useMemo(
    () => (communityRequests || []).map(sanitizeCommunityRequest).filter(Boolean),
    [communityRequests]
  );

  const submitCommunityRequest = useCallback(
    async (formData) => {
      const actor = currentUserRef.current;
      if (!actor || actor.role !== 'student') {
        throw new Error('Only signed-in student accounts can submit community creation requests.');
      }

      const persistedStudent =
        (studentsRef.current || []).find((s) => s.id === actor.id && !s.deletedAt) || actor;

      const validationErrors = validateCommunityRequestForm(formData, {
        requesterEmail: persistedStudent.email || actor.email,
        existingUsers: adminUsersRef.current,
        existingRequests: communityRequestsRef.current,
      });

      if (Object.keys(validationErrors).length > 0) {
        const firstMsg = Object.values(validationErrors)[0];
        const err = new Error(firstMsg);
        err.fieldErrors = validationErrors;
        throw err;
      }

      const normalizedCommunityEmail = String(formData.communityEmail || '').trim().toLowerCase();
      const requestId = `creq-${Date.now()}`;
      const nowIso = new Date().toISOString();

      // Hash community password immediately via Web Crypto PBKDF2-SHA256; never store plaintext password.
      const salt = generateSaltHex(16);
      const hash = await hashAdminPassword(formData.password, salt);

      setCommunityCredentials((prev) => ({
        ...(prev && typeof prev === 'object' ? prev : {}),
        [requestId]: {
          requestId,
          communityId: '',
          email: normalizedCommunityEmail,
          passwordSalt: salt,
          passwordHash: hash,
          active: false,
          createdAt: nowIso,
        },
      }));

      const newRequest = {
        id: requestId,
        communityName: String(formData.communityName || '').trim(),
        description: String(formData.description || '').trim(),
        category: String(formData.category || '').trim(),
        purpose: String(formData.purpose || '').trim(),
        proposedActivities: String(formData.proposedActivities || '').trim(),
        logo: String(formData.logo || '').trim(),
        location: String(formData.location || '').trim() || 'Main Campus',
        meetingSchedule:
          String(formData.meetingSchedule || '').trim() || 'Weekly Campus Session',
        communityEmail: normalizedCommunityEmail,
        requesterUserId: persistedStudent.id,
        requesterName: persistedStudent.name,
        requesterEmail: persistedStudent.email,
        requesterUsn: String(persistedStudent.usn || '').trim(),
        requesterDepartment: String(persistedStudent.department || '').trim(),
        requesterYear: String(
          persistedStudent.year || persistedStudent.graduationYear || ''
        ).trim(),
        status: COMMUNITY_REQUEST_STATUS.PENDING,
        submittedAt: nowIso,
        reviewedAt: '',
        reviewedBy: null,
        rejectionReason: '',
        approvedCommunityId: '',
      };

      setCommunityRequests((prev) => [newRequest, ...(Array.isArray(prev) ? prev : [])]);
      return sanitizeCommunityRequest(newRequest);
    },
    [setCommunityRequests, setCommunityCredentials]
  );

  const adminApproveCommunityRequest = useCallback(
    (requestId) => {
      const actor = currentUserRef.current;
      if (!actor || actor.role !== 'admin') {
        throw new Error('Unauthorized: administrator authentication required.');
      }

      const rawList = Array.isArray(communityRequestsRef.current)
        ? communityRequestsRef.current
        : [];
      const targetReq = rawList.find((r) => r && r.id === requestId);
      if (!targetReq) {
        throw new Error('Community request record could not be found.');
      }

      if (
        targetReq.requesterUserId === actor.id ||
        (actor.email &&
          targetReq.requesterEmail &&
          actor.email.toLowerCase() === targetReq.requesterEmail.toLowerCase())
      ) {
        throw new Error('Self-approval is prohibited: you cannot approve your own community request.');
      }

      if (targetReq.status !== COMMUNITY_REQUEST_STATUS.PENDING || targetReq.approvedCommunityId) {
        throw new Error(
          `Request has already been processed (${targetReq.status}) and cannot be approved twice.`
        );
      }

      const normalizedCommunityEmail = String(targetReq.communityEmail || '')
        .trim()
        .toLowerCase();
      const duplicateCommunity = (communitiesRef.current || []).find(
        (c) =>
          !c?.deletedAt &&
          (c.requestId === requestId ||
            (c.email && String(c.email).trim().toLowerCase() === normalizedCommunityEmail))
      );
      if (duplicateCommunity) {
        throw new Error(
          `A community with email "${normalizedCommunityEmail}" or matching request already exists.`
        );
      }

      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const newCommunityId = `com-${Date.now()}`;
      const initials =
        targetReq.communityName
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() || '')
          .join('') || targetReq.communityName.slice(0, 2).toUpperCase();

      const approvedCommunity = {
        id: newCommunityId,
        requestId: targetReq.id,
        name: targetReq.communityName,
        email: normalizedCommunityEmail,
        department: targetReq.requesterDepartment || '',
        category: targetReq.category || 'Technical',
        purpose: targetReq.purpose || '',
        proposedActivities: targetReq.proposedActivities || '',
        logo: targetReq.logo || initials,
        banner: '/images/project-campus-pulse.webp',
        membersCount: 1,
        joined: false,
        lead: targetReq.requesterName,
        initialManagerId: targetReq.requesterUserId,
        managerIds: [targetReq.requesterUserId],
        managers: [
          {
            userId: targetReq.requesterUserId,
            name: targetReq.requesterName,
            email: targetReq.requesterEmail,
            usn: targetReq.requesterUsn || '',
            roleLabel: 'Initial Community Manager',
            assignedAt: nowIso,
          },
        ],
        location: targetReq.location || 'Main Campus',
        meetingSchedule: targetReq.meetingSchedule || 'Weekly Campus Session',
        tags: [targetReq.category || 'Technical', 'Student-Led'],
        organizers: [
          {
            id: targetReq.requesterUserId,
            name: targetReq.requesterName,
            role: `Initial Community Manager · ${
              targetReq.requesterDepartment || 'Student'
            }`,
            kind: 'student',
          },
        ],
        upcomingEvents: [],
        description: targetReq.description,
        accountStatus: ACCOUNT_STATUS.ACTIVE,
        createdAt: todayIso,
        updatedAt: todayIso,
      };

      setCommunities((prev) => [approvedCommunity, ...(Array.isArray(prev) ? prev : [])]);

      setCommunityCredentials((prev) => {
        const safePrev = prev && typeof prev === 'object' ? { ...prev } : {};
        if (safePrev[requestId]) {
          safePrev[requestId] = {
            ...safePrev[requestId],
            communityId: newCommunityId,
            active: true,
            activatedAt: nowIso,
          };
        }
        return safePrev;
      });

      const reviewer = {
        id: actor.id,
        name: actor.name,
        email: actor.email,
      };
      setCommunityRequests((prev) =>
        (Array.isArray(prev) ? prev : []).map((r) =>
          r.id === requestId
            ? {
                ...r,
                status: COMMUNITY_REQUEST_STATUS.APPROVED,
                reviewedAt: nowIso,
                reviewedBy: reviewer,
                approvedCommunityId: newCommunityId,
                rejectionReason: '',
              }
            : r
        )
      );

      appendNotifications(targetReq.requesterUserId, {
        type: 'announcement',
        communityId: newCommunityId,
        title: `Community approved: ${targetReq.communityName}`,
        description: `Your community request for ${targetReq.communityName} was approved. You have been assigned as Initial Community Manager, and the dedicated community account (${normalizedCommunityEmail}) is now active.`,
        targetUrl: `/communities/${newCommunityId}`,
      });

      recordAdminActivity({
        actionType: 'COMMUNITY_REQUEST_APPROVED',
        targetUser: {
          id: newCommunityId,
          name: targetReq.communityName,
          email: normalizedCommunityEmail,
          roleDisplay: 'COMMUNITY',
        },
        details: `Approved community request from ${targetReq.requesterName} and assigned initial community manager permissions.`,
      });

      return approvedCommunity;
    },
    [
      setCommunities,
      setCommunityCredentials,
      setCommunityRequests,
      appendNotifications,
      recordAdminActivity,
    ]
  );

  const adminRejectCommunityRequest = useCallback(
    (requestId, rejectionReason) => {
      const actor = currentUserRef.current;
      if (!actor || actor.role !== 'admin') {
        throw new Error('Unauthorized: administrator authentication required.');
      }

      const trimmedReason = String(rejectionReason || '').trim();
      if (trimmedReason.length < 5) {
        throw new Error('Provide a rejection reason (at least 5 characters).');
      }

      const rawList = Array.isArray(communityRequestsRef.current)
        ? communityRequestsRef.current
        : [];
      const targetReq = rawList.find((r) => r && r.id === requestId);
      if (!targetReq) {
        throw new Error('Community request record could not be found.');
      }

      if (
        targetReq.requesterUserId === actor.id ||
        (actor.email &&
          targetReq.requesterEmail &&
          actor.email.toLowerCase() === targetReq.requesterEmail.toLowerCase())
      ) {
        throw new Error('You cannot review your own community creation request.');
      }

      if (targetReq.status !== COMMUNITY_REQUEST_STATUS.PENDING) {
        throw new Error(
          `Request has already been processed (${targetReq.status}).`
        );
      }

      const nowIso = new Date().toISOString();
      const reviewer = {
        id: actor.id,
        name: actor.name,
        email: actor.email,
      };

      setCommunityRequests((prev) =>
        (Array.isArray(prev) ? prev : []).map((r) =>
          r.id === requestId
            ? {
                ...r,
                status: COMMUNITY_REQUEST_STATUS.REJECTED,
                reviewedAt: nowIso,
                reviewedBy: reviewer,
                rejectionReason: trimmedReason,
              }
            : r
        )
      );

      appendNotifications(targetReq.requesterUserId, {
        type: 'announcement',
        title: `Community request rejected: ${targetReq.communityName}`,
        description: `Your community request was rejected. Reason: ${trimmedReason}`,
        targetUrl: '/communities',
      });

      recordAdminActivity({
        actionType: 'COMMUNITY_REQUEST_REJECTED',
        targetUser: {
          id: targetReq.id,
          name: targetReq.communityName,
          email: '',
          roleDisplay: 'COMMUNITY_REQUEST',
        },
        reason: trimmedReason,
        details: `Rejected community creation request submitted by ${targetReq.requesterName}.`,
      });
    },
    [setCommunityRequests, appendNotifications, recordAdminActivity]
  );

  const updateManagedCommunityProfile = useCallback(
    (communityId, updates) => {
      const actor = currentUserRef.current;
      const target = (communitiesRef.current || []).find(
        (c) => c && c.id === communityId && !c.deletedAt
      );
      if (!target || !canManageCommunity(target, actor)) {
        throw new Error('Unauthorized: you do not have permission to manage this community.');
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const nextPatch = {
        name: updates.name !== undefined ? String(updates.name).trim() : target.name,
        category: updates.category !== undefined ? String(updates.category).trim() : target.category,
        location: updates.location !== undefined ? String(updates.location).trim() : target.location,
        meetingSchedule:
          updates.meetingSchedule !== undefined
            ? String(updates.meetingSchedule).trim()
            : target.meetingSchedule,
        description:
          updates.bio !== undefined
            ? String(updates.bio).trim()
            : updates.description !== undefined
            ? String(updates.description).trim()
            : target.description,
        updatedAt: todayIso,
      };

      setCommunities((prev) =>
        (prev || []).map((c) => (c.id === communityId ? { ...c, ...nextPatch } : c))
      );

      if (actor.role === 'community' && actor.id === communityId) {
        setCurrentUser((prev) =>
          prev
            ? {
                ...prev,
                ...nextPatch,
                bio: nextPatch.description,
                yearOrBatch: nextPatch.category || prev.yearOrBatch,
              }
            : prev
        );
      }

      return { ...target, ...nextPatch };
    },
    [setCommunities, setCurrentUser]
  );

  const updateAlumniPost = useCallback(
    (postId, updates) => {
      const actor = currentUserRef.current;
      const target = (alumniPostsRef.current || []).find((p) => p.id === postId);
      if (!target) {
        throw new Error('Alumni post not found.');
      }
      if (
        !canUserEditPost(
          { ...target, postType: FEED_POST_TYPES.ALUMNI_POST },
          actor,
          communitiesRef.current
        )
      ) {
        throw new Error('Unauthorized: you can only edit your own alumni posts.');
      }

      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const nextTags = Array.isArray(updates.tags)
        ? Array.from(new Set(updates.tags.map((t) => String(t).trim()).filter(Boolean)))
        : target.tags || [];
      const hasPinChange = typeof updates.isPinned === 'boolean';
      const nextIsPinned = hasPinChange ? updates.isPinned : Boolean(target.isPinned);

      const updatedPost = {
        ...target,
        postType: FEED_POST_TYPES.ALUMNI_POST,
        title: updates.title !== undefined ? String(updates.title).trim() : target.title,
        content: updates.content !== undefined ? String(updates.content).trim() : target.content,
        category: updates.category !== undefined ? updates.category || 'Mentorship' : target.category,
        tags: nextTags,
        linkUrl: updates.linkUrl !== undefined ? String(updates.linkUrl).trim() : target.linkUrl || '',
        schedule: updates.schedule !== undefined ? String(updates.schedule).trim() : target.schedule || '',
        photoUrl: updates.photoUrl !== undefined ? String(updates.photoUrl).trim() : target.photoUrl || '',
        videoUrl: updates.videoUrl !== undefined ? String(updates.videoUrl).trim() : target.videoUrl || '',
        fileAttachment:
          updates.fileAttachment !== undefined ? updates.fileAttachment : target.fileAttachment || null,
        isPinned: nextIsPinned,
        pinnedBy: nextIsPinned ? target.pinnedBy || actor.name : '',
        pinnedAt: nextIsPinned ? target.pinnedAt || nowIso : '',
        updatedAt: todayIso,
      };

      setAlumniPosts((prev) => prev.map((p) => (p.id === postId ? updatedPost : p)));
      return updatedPost;
    },
    [setAlumniPosts]
  );

  const deleteAlumniPost = useCallback(
    (postId, reason = '') => {
      const actor = currentUserRef.current;
      const target = (alumniPostsRef.current || []).find((p) => p.id === postId);
      if (!target) {
        throw new Error('Alumni post not found.');
      }
      if (
        !canUserDeletePost(
          { ...target, postType: FEED_POST_TYPES.ALUMNI_POST },
          actor,
          communitiesRef.current
        )
      ) {
        throw new Error('Unauthorized: you cannot delete this alumni post.');
      }

      setAlumniPosts((prev) => prev.filter((p) => p.id !== postId));
      if (actor.role === 'admin') {
        recordAdminActivity({
          actionType: 'MODERATION_POST_DELETED',
          targetUser: {
            id: target.authorId || target.id,
            name: target.author || 'Alumni Author',
            email: '',
            roleDisplay: 'ALUMNI_POST',
          },
          reason: String(reason || '').trim(),
          details: `Removed alumni post "${target.title}".`,
        });
      }
      return true;
    },
    [setAlumniPosts, recordAdminActivity]
  );

  const updateCommunityUpdate = useCallback(
    (updateId, updates) => {
      const actor = currentUserRef.current;
      const target = (communityUpdatesRef.current || []).find((u) => u.id === updateId);
      if (!target) {
        throw new Error('Community post not found.');
      }
      if (
        !canUserEditPost(
          { ...target, postType: FEED_POST_TYPES.COMMUNITY_POST },
          actor,
          communitiesRef.current
        )
      ) {
        throw new Error('Unauthorized: you can only edit posts belonging to your managed community.');
      }

      const targetCommunity = (communitiesRef.current || []).find(
        (c) => c.id === target.communityId
      );
      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const hasPinChange = typeof updates.isPinned === 'boolean';
      const nextIsPinned = hasPinChange ? updates.isPinned : Boolean(target.isPinned);

      const updatedItem = {
        ...target,
        postType: FEED_POST_TYPES.COMMUNITY_POST,
        communityName: targetCommunity?.name || target.communityName,
        author: targetCommunity?.name || target.communityName || target.author,
        authorRole: `${targetCommunity?.category || target.category || 'Campus'} Community`,
        title: updates.title !== undefined ? String(updates.title).trim() : target.title,
        content: updates.content !== undefined ? String(updates.content).trim() : target.content,
        category: updates.category !== undefined ? String(updates.category).trim() : target.category,
        schedule: updates.schedule !== undefined ? String(updates.schedule).trim() : target.schedule || '',
        linkUrl: updates.linkUrl !== undefined ? String(updates.linkUrl).trim() : target.linkUrl || '',
        photoUrl: updates.photoUrl !== undefined ? String(updates.photoUrl).trim() : target.photoUrl || '',
        videoUrl: updates.videoUrl !== undefined ? String(updates.videoUrl).trim() : target.videoUrl || '',
        fileAttachment:
          updates.fileAttachment !== undefined ? updates.fileAttachment : target.fileAttachment || null,
        isPinned: nextIsPinned,
        pinnedBy: nextIsPinned ? target.pinnedBy || actor.name : '',
        pinnedAt: nextIsPinned ? target.pinnedAt || nowIso : '',
        updatedAt: todayIso,
      };

      setCommunityUpdates((prev) => prev.map((u) => (u.id === updateId ? updatedItem : u)));
      return updatedItem;
    },
    [setCommunityUpdates]
  );

  const deleteCommunityUpdate = useCallback(
    (updateId, reason = '') => {
      const actor = currentUserRef.current;
      const target = (communityUpdatesRef.current || []).find((u) => u.id === updateId);
      if (!target) {
        throw new Error('Community post not found.');
      }
      if (
        !canUserDeletePost(
          { ...target, postType: FEED_POST_TYPES.COMMUNITY_POST },
          actor,
          communitiesRef.current
        )
      ) {
        throw new Error('Unauthorized: you cannot delete this community post.');
      }

      setCommunityUpdates((prev) => prev.filter((u) => u.id !== updateId));
      if (actor.role === 'admin') {
        recordAdminActivity({
          actionType: 'MODERATION_POST_DELETED',
          targetUser: {
            id: target.communityId || target.id,
            name: target.communityName || target.author || 'Community',
            email: '',
            roleDisplay: 'COMMUNITY_POST',
          },
          reason: String(reason || '').trim(),
          details: `Removed community post "${target.title}".`,
        });
      }
      return true;
    },
    [setCommunityUpdates, recordAdminActivity]
  );

  const adminCreateOfficialAnnouncement = useCallback(
    (payload) => {
      const actor = currentUserRef.current;
      if (!actor || actor.role !== 'admin') {
        throw new Error('Unauthorized: only signed-in administrators can publish official announcements.');
      }

      const validationErrors = validateOfficialAnnouncementForm(payload);
      if (Object.keys(validationErrors).length > 0) {
        const firstMsg = Object.values(validationErrors)[0];
        const err = new Error(firstMsg);
        err.fieldErrors = validationErrors;
        throw err;
      }

      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const targetAudience = normalizeTargetAudience(payload.targetAudience);
      const targetBranches = normalizeTargetBranches(payload.targetBranches);
      const isPinned = Boolean(payload.isPinned);

      const newAnnouncement = {
        id: `oann-${Date.now()}`,
        postType: FEED_POST_TYPES.ADMIN_ANNOUNCEMENT,
        authorId: actor.id,
        authorName: actor.name || 'Vistara Administration',
        authorRole: 'Official Administration',
        title: String(payload.title).trim(),
        content: String(payload.content).trim(),
        schedule: payload.schedule ? String(payload.schedule).trim() : '',
        linkUrl: payload.linkUrl ? String(payload.linkUrl).trim() : '',
        photoUrl: payload.photoUrl ? String(payload.photoUrl).trim() : '',
        videoUrl: payload.videoUrl ? String(payload.videoUrl).trim() : '',
        fileAttachment: payload.fileAttachment || null,
        targetAudience,
        targetBranches,
        isPinned,
        pinnedBy: isPinned ? actor.name || 'Administrator' : '',
        pinnedAt: isPinned ? nowIso : '',
        status: 'PUBLISHED',
        createdAt: todayIso,
        createdTimestamp: nowIso,
        updatedAt: todayIso,
      };

      setOfficialAnnouncements((prev) => [newAnnouncement, ...(Array.isArray(prev) ? prev : [])]);

      const recipientIds = resolveAnnouncementNotificationRecipients({
        targetAudience,
        targetBranches,
        students: studentsRef.current || [],
        alumni: alumniRef.current || [],
      });

      if (recipientIds.length > 0) {
        appendNotifications(recipientIds, {
          type: 'announcement',
          title: `Official Announcement: ${newAnnouncement.title}`,
          description: newAnnouncement.content,
          actorName: actor.name || 'Vistara Administration',
          actorRole: 'Campus Administration',
          targetUrl: '/',
        });
      }

      recordAdminActivity({
        actionType: 'OFFICIAL_ANNOUNCEMENT_PUBLISHED',
        targetUser: {
          id: newAnnouncement.id,
          name: newAnnouncement.title,
          email: '',
          roleDisplay: 'ADMIN_ANNOUNCEMENT',
        },
        details: `Published official announcement (${formatAnnouncementAudienceSummary(
          targetAudience,
          targetBranches
        )}). Notified ${recipientIds.length} recipient(s).`,
      });

      return newAnnouncement;
    },
    [setOfficialAnnouncements, appendNotifications, recordAdminActivity]
  );

  const adminUpdateOfficialAnnouncement = useCallback(
    (announcementId, payload) => {
      const actor = currentUserRef.current;
      if (!actor || actor.role !== 'admin') {
        throw new Error('Unauthorized: only signed-in administrators can update official announcements.');
      }

      const target = (officialAnnouncementsRef.current || []).find((a) => a.id === announcementId);
      if (!target) {
        throw new Error('Official announcement not found.');
      }

      const validationErrors = validateOfficialAnnouncementForm(payload);
      if (Object.keys(validationErrors).length > 0) {
        const firstMsg = Object.values(validationErrors)[0];
        const err = new Error(firstMsg);
        err.fieldErrors = validationErrors;
        throw err;
      }

      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const targetAudience = normalizeTargetAudience(payload.targetAudience);
      const targetBranches = normalizeTargetBranches(payload.targetBranches);
      const isPinned = Boolean(payload.isPinned);

      const updatedAnnouncement = {
        ...target,
        postType: FEED_POST_TYPES.ADMIN_ANNOUNCEMENT,
        title: String(payload.title).trim(),
        content: String(payload.content).trim(),
        schedule: payload.schedule !== undefined ? String(payload.schedule).trim() : target.schedule || '',
        linkUrl: payload.linkUrl !== undefined ? String(payload.linkUrl).trim() : target.linkUrl || '',
        photoUrl: payload.photoUrl !== undefined ? String(payload.photoUrl).trim() : target.photoUrl || '',
        videoUrl: payload.videoUrl !== undefined ? String(payload.videoUrl).trim() : target.videoUrl || '',
        fileAttachment:
          payload.fileAttachment !== undefined ? payload.fileAttachment : target.fileAttachment || null,
        targetAudience,
        targetBranches,
        isPinned,
        pinnedBy: isPinned ? target.pinnedBy || actor.name || 'Administrator' : '',
        pinnedAt: isPinned ? target.pinnedAt || nowIso : '',
        updatedAt: todayIso,
      };

      setOfficialAnnouncements((prev) =>
        (Array.isArray(prev) ? prev : []).map((a) =>
          a.id === announcementId ? updatedAnnouncement : a
        )
      );

      recordAdminActivity({
        actionType: 'OFFICIAL_ANNOUNCEMENT_UPDATED',
        targetUser: {
          id: updatedAnnouncement.id,
          name: updatedAnnouncement.title,
          email: '',
          roleDisplay: 'ADMIN_ANNOUNCEMENT',
        },
        details: `Updated official announcement (${formatAnnouncementAudienceSummary(
          targetAudience,
          targetBranches
        )}).`,
      });

      return updatedAnnouncement;
    },
    [setOfficialAnnouncements, recordAdminActivity]
  );

  const adminDeleteOfficialAnnouncement = useCallback(
    (announcementId) => {
      const actor = currentUserRef.current;
      if (!actor || actor.role !== 'admin') {
        throw new Error('Unauthorized: only signed-in administrators can delete official announcements.');
      }

      const target = (officialAnnouncementsRef.current || []).find((a) => a.id === announcementId);
      if (!target) {
        throw new Error('Official announcement not found.');
      }

      setOfficialAnnouncements((prev) =>
        (Array.isArray(prev) ? prev : []).filter((a) => a.id !== announcementId)
      );

      recordAdminActivity({
        actionType: 'OFFICIAL_ANNOUNCEMENT_DELETED',
        targetUser: {
          id: target.id,
          name: target.title,
          email: '',
          roleDisplay: 'ADMIN_ANNOUNCEMENT',
        },
        details: `Deleted official announcement "${target.title}".`,
      });

      return true;
    },
    [setOfficialAnnouncements, recordAdminActivity]
  );

  const togglePinFeedPost = useCallback(
    ({ postType, postId }) => {
      const actor = currentUserRef.current;
      const nowIso = new Date().toISOString();

      if (postType === FEED_POST_TYPES.ADMIN_ANNOUNCEMENT) {
        const target = (officialAnnouncementsRef.current || []).find((a) => a.id === postId);
        if (!target) throw new Error('Official announcement not found.');
        if (!canUserPinPost({ ...target, postType }, actor, communitiesRef.current)) {
          throw new Error('Unauthorized: you cannot pin or unpin this announcement.');
        }
        const nextPinned = !target.isPinned;
        const updated = {
          ...target,
          isPinned: nextPinned,
          pinnedBy: nextPinned ? actor.name || 'Administrator' : '',
          pinnedAt: nextPinned ? nowIso : '',
        };
        setOfficialAnnouncements((prev) =>
          (Array.isArray(prev) ? prev : []).map((a) => (a.id === postId ? updated : a))
        );
        if (actor.role === 'admin') {
          recordAdminActivity({
            actionType: nextPinned ? 'FEED_POST_PINNED' : 'FEED_POST_UNPINNED',
            targetUser: {
              id: target.id,
              name: target.title,
              email: '',
              roleDisplay: 'ADMIN_ANNOUNCEMENT',
            },
            details: `${nextPinned ? 'Pinned' : 'Unpinned'} official announcement "${target.title}".`,
          });
        }
        return updated;
      }

      if (postType === FEED_POST_TYPES.ALUMNI_POST) {
        const target = (alumniPostsRef.current || []).find((p) => p.id === postId);
        if (!target) throw new Error('Alumni post not found.');
        if (!canUserPinPost({ ...target, postType }, actor, communitiesRef.current)) {
          throw new Error('Unauthorized: you can only pin your own alumni posts or manage as Admin.');
        }
        const nextPinned = !target.isPinned;
        // Preserve original authorId, author, authorRole, authorAvatar completely intact
        const updated = {
          ...target,
          postType: FEED_POST_TYPES.ALUMNI_POST,
          isPinned: nextPinned,
          pinnedBy: nextPinned ? actor.name : '',
          pinnedAt: nextPinned ? nowIso : '',
        };
        setAlumniPosts((prev) => prev.map((p) => (p.id === postId ? updated : p)));
        if (actor.role === 'admin') {
          recordAdminActivity({
            actionType: nextPinned ? 'FEED_POST_PINNED' : 'FEED_POST_UNPINNED',
            targetUser: {
              id: target.authorId || target.id,
              name: target.author || target.title,
              email: '',
              roleDisplay: 'ALUMNI_POST',
            },
            details: `${nextPinned ? 'Pinned' : 'Unpinned'} alumni post "${target.title}" (author ${target.author} preserved).`,
          });
        }
        return updated;
      }

      if (postType === FEED_POST_TYPES.COMMUNITY_POST) {
        const target = (communityUpdatesRef.current || []).find((u) => u.id === postId);
        if (!target) throw new Error('Community post not found.');
        if (!canUserPinPost({ ...target, postType }, actor, communitiesRef.current)) {
          throw new Error('Unauthorized: you cannot pin or unpin this community post.');
        }
        const nextPinned = !target.isPinned;
        // Preserve original communityId, communityName, author identity completely intact
        const updated = {
          ...target,
          postType: FEED_POST_TYPES.COMMUNITY_POST,
          isPinned: nextPinned,
          pinnedBy: nextPinned ? actor.name : '',
          pinnedAt: nextPinned ? nowIso : '',
        };
        setCommunityUpdates((prev) => prev.map((u) => (u.id === postId ? updated : u)));
        if (actor.role === 'admin') {
          recordAdminActivity({
            actionType: nextPinned ? 'FEED_POST_PINNED' : 'FEED_POST_UNPINNED',
            targetUser: {
              id: target.communityId || target.id,
              name: target.communityName || target.author,
              email: '',
              roleDisplay: 'COMMUNITY_POST',
            },
            details: `${nextPinned ? 'Pinned' : 'Unpinned'} community post "${target.title}" (${target.communityName || target.author} preserved).`,
          });
        }
        return updated;
      }

      throw new Error('Unsupported post type for pinning.');
    },
    [setOfficialAnnouncements, setAlumniPosts, setCommunityUpdates, recordAdminActivity]
  );

  const hasConfiguredAdmin =
    Array.isArray(adminAccounts) && adminAccounts.some((acc) => !acc?.deletedAt);

  const visibleOfficialAnnouncements = useMemo(
    () => getVisibleOfficialAnnouncementsForUser(officialAnnouncements, currentUser),
    [officialAnnouncements, currentUser]
  );

  const value = useMemo(
    () => ({
      currentUser,
      loginAsRole,
      loginAdmin,
      hasConfiguredAdmin,
      registerUser,
      logout,
      updateCurrentUserProfile,
      uploadStudentResume,
      updateStudentProfessionalLinks,
      updateProfessionalLinks: updateStudentProfessionalLinks,
      alumni: activeAlumni,
      students: activeStudents,
      addStudent,
      addAlumni,
      communities: activeCommunities,
      communityRequests: safeCommunityRequests,
      submitCommunityRequest,
      adminApproveCommunityRequest,
      adminRejectCommunityRequest,
      updateManagedCommunityProfile,
      adminUsers,
      adminActivityLogs,
      adminCreateUser,
      adminUpdateUser,
      adminSuspendUser,
      adminReactivateUser,
      adminSoftDeleteUser,
      adminVerifyStudent,
      adminUnverifyStudent,
      adminBulkUpdateStudentVerification,
      adminApproveAlumni,
      adminRejectAlumni,
      joinCommunity,
      leaveCommunity,
      fetchCommunityById,
      officialAnnouncements: visibleOfficialAnnouncements,
      adminCreateOfficialAnnouncement,
      adminUpdateOfficialAnnouncement,
      adminDeleteOfficialAnnouncement,
      communityUpdates,
      addCommunityUpdate,
      updateCommunityUpdate,
      deleteCommunityUpdate,
      likeCommunityUpdate,
      alumniPosts,
      addAlumniPost,
      updateAlumniPost,
      deleteAlumniPost,
      togglePinFeedPost,
      likeAlumniPost,
      addAlumniPostComment,
      deleteAlumniPostComment,
      projects,
      addProject,
      updateProject,
      likeProject,
      joinProjectAsAlumni,
      leaveProjectAsAlumni,
      deleteProject,
      questions,
      addQuestion,
      upvoteQuestion,
      addAnswer,
      hackathons,
      fetchHackathonById,
      applications,
      submitHackathonApplication,
      updateApplicationStatus,
      deleteHackathonApplication,
      toggleTeammateStatus,
      peers,
      sendPeerRequest,
      sendConnectionRequest: sendPeerRequest,
      acceptConnectionRequest,
      rejectConnectionRequest: removePeer,
      cancelConnectionRequest: removePeer,
      removePeer,
      messagesByThread,
      sendMessage,
      deleteMessage,
      clearThreadHistory,
      notifications,
      unreadNotificationsCount,
      markNotificationAsRead,
      toggleNotificationRead,
      markAllNotificationsAsRead,
      deleteNotification,
    }),
    [
      currentUser,
      loginAsRole,
      loginAdmin,
      hasConfiguredAdmin,
      registerUser,
      logout,
      updateCurrentUserProfile,
      uploadStudentResume,
      updateStudentProfessionalLinks,
      activeAlumni,
      activeStudents,
      addStudent,
      addAlumni,
      activeCommunities,
      safeCommunityRequests,
      submitCommunityRequest,
      adminApproveCommunityRequest,
      adminRejectCommunityRequest,
      updateManagedCommunityProfile,
      adminUsers,
      adminActivityLogs,
      adminCreateUser,
      adminUpdateUser,
      adminSuspendUser,
      adminReactivateUser,
      adminSoftDeleteUser,
      adminVerifyStudent,
      adminUnverifyStudent,
      adminBulkUpdateStudentVerification,
      adminApproveAlumni,
      adminRejectAlumni,
      joinCommunity,
      leaveCommunity,
      fetchCommunityById,
      visibleOfficialAnnouncements,
      adminCreateOfficialAnnouncement,
      adminUpdateOfficialAnnouncement,
      adminDeleteOfficialAnnouncement,
      communityUpdates,
      addCommunityUpdate,
      updateCommunityUpdate,
      deleteCommunityUpdate,
      likeCommunityUpdate,
      alumniPosts,
      addAlumniPost,
      updateAlumniPost,
      deleteAlumniPost,
      togglePinFeedPost,
      likeAlumniPost,
      addAlumniPostComment,
      deleteAlumniPostComment,
      projects,
      addProject,
      updateProject,
      likeProject,
      joinProjectAsAlumni,
      leaveProjectAsAlumni,
      deleteProject,
      questions,
      addQuestion,
      upvoteQuestion,
      addAnswer,
      hackathons,
      fetchHackathonById,
      applications,
      submitHackathonApplication,
      updateApplicationStatus,
      deleteHackathonApplication,
      toggleTeammateStatus,
      peers,
      sendPeerRequest,
      acceptConnectionRequest,
      removePeer,
      messagesByThread,
      sendMessage,
      deleteMessage,
      clearThreadHistory,
      notifications,
      unreadNotificationsCount,
      markNotificationAsRead,
      toggleNotificationRead,
      markAllNotificationsAsRead,
      deleteNotification,
    ]
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) {
    throw new Error('useAppData must be used within an AppDataProvider');
  }
  return ctx;
}
