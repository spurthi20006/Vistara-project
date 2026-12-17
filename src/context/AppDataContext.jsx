import { createContext, useContext, useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { NotificationProvider } from './NotificationContext';
import { ConnectionProvider } from './ConnectionContext';
import {
  ADMIN_STORAGE_KEY,
  generateSaltHex,
  hashAdminPassword,
  sanitizeAdminSession,
  verifyAdminPassword,
} from '../utils/adminAuth';
import {
  supabase,
  isSupabaseConfigured,
  requireSupabase,
} from '../services/supabaseClient';
import { apiClient, setUnauthorizedHandler } from '../services/apiClient';
import { mapCurrentUserFromBackend } from '../utils/userSessionMapper';
import {
  updateStudentProfile as updateStudentProfileApi,
  updateAlumniProfile as updateAlumniProfileApi,
  addStudentCertificate as addStudentCertificateApi,
  deleteStudentCertificate as deleteStudentCertificateApi,
  addStudentExperience as addStudentExperienceApi,
  deleteStudentExperience as deleteStudentExperienceApi,
  updateStudentResumeSharing as updateStudentResumeSharingApi,
  buildStudentUpdateRequest,
  buildAlumniUpdateRequest,
  buildCreateCertificateRequest,
  buildCreateExperienceRequest,
} from '../services/profileService';
import {
  uploadMyAvatar as uploadMyAvatarApi,
  uploadStudentResume as uploadStudentResumeApi,
  deleteStudentResume as deleteStudentResumeApi,
} from '../services/storageService';
import {
  listProjects as listProjectsApi,
  getProjectDetails as getProjectDetailsApi,
  createProject as createProjectApi,
  updateProject as updateProjectApi,
  deleteProject as deleteProjectApi,
  toggleProjectLike as toggleProjectLikeApi,
  upsertProjectAlumniSupport as upsertProjectAlumniSupportApi,
  removeProjectAlumniSupport as removeProjectAlumniSupportApi,
} from '../services/projectService';
import {
  listQuestions as listQuestionsApi,
  createQuestion as createQuestionApi,
  addQuestionAnswer as addQuestionAnswerApi,
  toggleQuestionUpvote as toggleQuestionUpvoteApi,
  deleteQuestion as deleteQuestionApi,
  updateQuestion as updateQuestionApi,
  deleteQuestionAnswer as deleteQuestionAnswerApi,
  buildQuestionQueryParams,
} from '../services/questionService';
import {
  listHackathons as listHackathonsApi,
  getHackathonDetails as getHackathonDetailsApi,
  listTeamPosts as listTeamPostsApi,
  listMyTeamPosts as listMyTeamPostsApi,
  listMyJoinRequests as listMyJoinRequestsApi,
  createTeamPost as createTeamPostApi,
  requestToJoin as requestToJoinApi,
  listTeamJoinRequests as listTeamJoinRequestsApi,
  reviewJoinRequest as reviewJoinRequestApi,
  closeTeamPost as closeTeamPostApi,
} from '../services/hackathonService';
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
  COMMUNITY_REQUEST_STATUS,
  sanitizeCommunityRequest,
  validateCommunityRequestForm,
  canManageCommunity,
} from '../utils/communityRequests';
import {
  normalizeHttpUrl,
  validateLinkedInUrl,
  validateGitHubUrl,
  validatePortfolioUrl,
  validateResumeUrl,
  validateResumeFile,
} from '../utils/professionalLinks';
import {
  FEED_POST_TYPES,
  normalizeTargetAudience,
  normalizeTargetBranches,
  formatAnnouncementAudienceSummary,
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
    return Boolean(
      resolvedOwnerId &&
        String(peers[resolvedOwnerId] || '').toUpperCase() === 'CONNECTED'
    );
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

export function AppDataProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [authSession, setAuthSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const hydratingPromiseRef = useRef(null);
  const hydratingTokenRef = useRef('');
  const authFlowInProgressRef = useRef(false);
  const [adminAccounts, setAdminAccounts] = useLocalStorage(ADMIN_STORAGE_KEY, []);
  const [alumni, setAlumni] = useLocalStorage('vistara-alumni-v1', INITIAL_ALUMNI);
  const [students, setStudents] = useLocalStorage('vistara-students-v1', INITIAL_STUDENTS);
  const [communities, setCommunities] = useLocalStorage(
    COMMUNITIES_STORAGE_KEY,
    INITIAL_COMMUNITIES
  );
  const [communityRequests, setCommunityRequests] = useState([]);
  const [, setCommunityCredentials] = useState({});
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem('vistara-community-requests-v1');
    window.localStorage.removeItem('vistara-community-credentials-v1');
    window.localStorage.removeItem('vistara-community-dashboard-v1');
    window.localStorage.removeItem('vistara-messages-by-thread');
    window.localStorage.removeItem(ADMIN_ACTIVITY_STORAGE_KEY);
  }, []);
  const [officialAnnouncements, setOfficialAnnouncements] = useState([]);
  const [communityUpdates, setCommunityUpdates] = useState([]);
  const [alumniPosts, setAlumniPosts] = useState([]);
  const [projects, setProjects] = useState([]);
  const [projectLoading, setProjectLoading] = useState(false);
  const [projectError, setProjectError] = useState('');
  const [questions, setQuestions] = useState([]);
  const [questionLoading, setQuestionLoading] = useState(false);
  const [questionError, setQuestionError] = useState('');
  const [questionPage, setQuestionPage] = useState({
    page: 0,
    size: 10,
    totalElements: 0,
    totalPages: 0,
  });
  const questionRequestSequenceRef = useRef(0);
  const questionRequestRef = useRef(null);
  const [hackathons, setHackathons] = useState([]);
  const [hackathonLoading, setHackathonLoading] = useState(false);
  const [hackathonError, setHackathonError] = useState('');
  const [teamPosts, setTeamPosts] = useState([]);
  const [myTeamPosts, setMyTeamPosts] = useState([]);
  const [myJoinRequests, setMyJoinRequests] = useState([]);
  const [teamPostPage, setTeamPostPage] = useState({
    page: 0,
    size: 20,
    totalElements: 0,
    totalPages: 0,
  });
  const hackathonRequestSequenceRef = useRef(0);
  const hackathonDataUserKeyRef = useRef('');
  const communitiesRef = useRef(communities);
  communitiesRef.current = communities;
  const communityRequestsRef = useRef(communityRequests);
  communityRequestsRef.current = communityRequests;
  const officialAnnouncementsRef = useRef(officialAnnouncements);
  officialAnnouncementsRef.current = officialAnnouncements;
  const communityUpdatesRef = useRef(communityUpdates);
  communityUpdatesRef.current = communityUpdates;
  const studentsRef = useRef(students);
  studentsRef.current = students;
  const alumniRef = useRef(alumni);
  alumniRef.current = alumni;
  const alumniPostsRef = useRef(alumniPosts);
  alumniPostsRef.current = alumniPosts;
  const adminAccountsRef = useRef(adminAccounts);
  adminAccountsRef.current = adminAccounts;
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;

  const hydrateUserFromBackend = useCallback(async (sessionOverride = null) => {
    let activeSession = sessionOverride;
    if (!activeSession && isSupabaseConfigured() && supabase) {
      const { data } = await supabase.auth.getSession();
      activeSession = data?.session || null;
    }

    const accessToken = activeSession?.access_token;
    if (!accessToken) {
      setAuthSession(null);
      setCurrentUser(null);
      return null;
    }

    if (hydratingPromiseRef.current && hydratingTokenRef.current === accessToken) {
      return hydratingPromiseRef.current;
    }

    hydratingTokenRef.current = accessToken;
    const promise = (async () => {
      try {
        const me = await apiClient.get('/users/me', {
          accessToken,
          skipUnauthorizedHandler: true,
        });
        const mapped = mapCurrentUserFromBackend(me);
        if (!mapped) {
          throw new Error('Backend returned an invalid application user profile.');
        }
        setAuthSession(activeSession);
        setCurrentUser(mapped);
        return mapped;
      } finally {
        if (hydratingTokenRef.current === accessToken) {
          hydratingPromiseRef.current = null;
          hydratingTokenRef.current = '';
        }
      }
    })();

    hydratingPromiseRef.current = promise;
    return promise;
  }, []);

  const refreshCurrentUser = useCallback(async () => {
    return hydrateUserFromBackend(null);
  }, [hydrateUserFromBackend]);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem('vistara-current-user');
        window.localStorage.removeItem('vistara-projects-v1');
      }
    } catch {
      // Ignore storage cleanup errors
    }

    setUnauthorizedHandler(async () => {
      setCurrentUser(null);
      setAuthSession(null);
      if (supabase) {
        try {
          await supabase.auth.signOut({ scope: 'local' });
        } catch {
          // Ignore signOut errors during 401 cleanup
        }
      }
    });

    return () => {
      setUnauthorizedHandler(null);
    };
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured() || !supabase) {
      setAuthSession(null);
      setCurrentUser(null);
      setAuthLoading(false);
      return undefined;
    }

    let cancelled = false;
    let initialStartupDone = false;

    const restoreSession = async () => {
      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();
        if (cancelled) return;

        if (error || !session?.access_token) {
          setAuthSession(null);
          setCurrentUser(null);
          return;
        }

        setAuthSession(session);
        try {
          await hydrateUserFromBackend(session);
        } catch (err) {
          if (cancelled) return;
          setCurrentUser(null);
          if (err?.status === 401 || err?.code === 'ACCOUNT_DELETED' || err?.code === 'ACCOUNT_INACTIVE') {
            setAuthSession(null);
            try {
              await supabase.auth.signOut();
            } catch {
              // Ignore signOut errors
            }
          }
        }
      } finally {
        initialStartupDone = true;
        if (!cancelled) {
          setAuthLoading(false);
        }
      }
    };

    restoreSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;

      if (event === 'INITIAL_SESSION' && !initialStartupDone) {
        return;
      }

      if (event === 'SIGNED_OUT' || !session?.access_token) {
        setAuthSession(null);
        setCurrentUser(null);
        setAuthLoading(false);
        return;
      }

      setAuthSession(session);

      if (authFlowInProgressRef.current) {
        return;
      }

      if (
        event === 'TOKEN_REFRESHED' &&
        currentUserRef.current &&
        currentUserRef.current.supabaseUserId === session.user?.id
      ) {
        return;
      }

      hydrateUserFromBackend(session).catch((err) => {
        if (cancelled) return;
        setCurrentUser(null);
        if (err?.status === 401 || err?.code === 'ACCOUNT_DELETED' || err?.code === 'ACCOUNT_INACTIVE') {
          setAuthSession(null);
          supabase.auth.signOut().catch(() => {});
        }
      });
    });

    return () => {
      cancelled = true;
      subscription?.unsubscribe();
    };
  }, [hydrateUserFromBackend]);

  const refreshProjects = useCallback(async () => {
    const activeUser = currentUserRef.current;
    if (!activeUser || !['student', 'alumni'].includes(activeUser.role)) {
      setProjects([]);
      setProjectLoading(false);
      setProjectError('');
      return [];
    }
    setProjectLoading(true);
    setProjectError('');
    try {
      const page = await listProjectsApi({
        page: 0,
        size: 100,
        currentUserId: activeUser.id,
      });
      const items = Array.isArray(page?.content) ? page.content : [];
      setProjects(items);
      return items;
    } catch (error) {
      const message =
        error?.message || 'Unable to load projects from the Vistara backend.';
      setProjectError(message);
      return null;
    } finally {
      setProjectLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    refreshProjects();
  }, [authLoading, currentUser?.id, currentUser?.role, refreshProjects]);

  const refreshHackathons = useCallback(async (filters = {}) => {
    const activeUser = currentUserRef.current;
    if (!activeUser || activeUser.role !== 'student') {
      hackathonRequestSequenceRef.current += 1;
      hackathonDataUserKeyRef.current = '';
      setHackathons([]);
      setTeamPosts([]);
      setMyTeamPosts([]);
      setMyJoinRequests([]);
      setTeamPostPage({ page: 0, size: 20, totalElements: 0, totalPages: 0 });
      setHackathonLoading(false);
      setHackathonError('');
      return [];
    }

    const activeUserKey = `${activeUser.id}:${activeUser.role}`;
    if (hackathonDataUserKeyRef.current !== activeUserKey) {
      hackathonDataUserKeyRef.current = activeUserKey;
      setHackathons([]);
      setTeamPosts([]);
      setMyTeamPosts([]);
      setMyJoinRequests([]);
    }

    const requestId = ++hackathonRequestSequenceRef.current;
    setHackathonLoading(true);
    setHackathonError('');
    try {
      const filtersWithDefaults = { page: 0, size: 20, ...filters };
      const [events, discoverablePage, ownedPage, requestPage] = await Promise.all([
        listHackathonsApi(activeUser.role),
        listTeamPostsApi(activeUser.role, filtersWithDefaults),
        listMyTeamPostsApi(activeUser.role, { page: 0, size: 100 }),
        listMyJoinRequestsApi(activeUser.role, { page: 0, size: 100 }),
      ]);
      if (
        requestId === hackathonRequestSequenceRef.current
        && currentUserRef.current?.id === activeUser.id
      ) {
        setHackathons(events);
        setTeamPosts(discoverablePage.content);
        setTeamPostPage({
          page: discoverablePage.page,
          size: discoverablePage.size,
          totalElements: discoverablePage.totalElements,
          totalPages: discoverablePage.totalPages,
        });
        setMyTeamPosts(ownedPage.content);
        setMyJoinRequests(requestPage.content);
      }
      return events;
    } catch (error) {
      if (requestId === hackathonRequestSequenceRef.current) {
        setHackathonError(error?.message || 'Unable to load Hackathons from the Vistara backend.');
      }
      return null;
    } finally {
      if (requestId === hackathonRequestSequenceRef.current) {
        setHackathonLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    refreshHackathons();
  }, [authLoading, currentUser?.id, currentUser?.role, refreshHackathons]);

  const refreshQuestions = useCallback(async (params = {}) => {
    const activeUser = currentUserRef.current;
    if (!activeUser) {
      questionRequestSequenceRef.current += 1;
      questionRequestRef.current = null;
      setQuestions([]);
      setQuestionLoading(false);
      setQuestionError('');
      setQuestionPage({ page: 0, size: 10, totalElements: 0, totalPages: 0 });
      return [];
    }
    const query = buildQuestionQueryParams({ page: 0, size: 10, ...params });
    const requestKey = JSON.stringify({ userId: activeUser.id, query });
    if (questionRequestRef.current?.key === requestKey) {
      return questionRequestRef.current.promise;
    }
    const requestId = ++questionRequestSequenceRef.current;
    setQuestionLoading(true);
    setQuestionError('');
    const promise = (async () => {
      try {
        const page = await listQuestionsApi(query);
        const items = Array.isArray(page?.content) ? page.content : [];
        if (
          requestId === questionRequestSequenceRef.current
          && currentUserRef.current?.id === activeUser.id
        ) {
          setQuestions(items);
          setQuestionPage({
            page: Number(page?.page || 0),
            size: Number(page?.size || query.size),
            totalElements: Number(page?.totalElements || 0),
            totalPages: Number(page?.totalPages || 0),
          });
        }
        return items;
      } catch (error) {
        if (requestId === questionRequestSequenceRef.current) {
          setQuestionError(error?.message || 'Unable to load questions from the Vistara backend.');
        }
        return null;
      } finally {
        if (requestId === questionRequestSequenceRef.current) {
          setQuestionLoading(false);
          questionRequestRef.current = null;
        }
      }
    })();
    questionRequestRef.current = { key: requestKey, promise };
    return promise;
  }, []);

  useEffect(() => {
    if (authLoading) return;
    refreshQuestions();
  }, [authLoading, currentUser?.id, refreshQuestions]);

  const createAuthError = (message, code, extra = {}) => {
    const err = new Error(message);
    err.code = code;
    Object.assign(err, extra);
    return err;
  };

  const classifyUsersMeFailure = (err) => {
    if (err?.status === 403) {
      const msg = String(err?.message || '');
      const reason = String(err?.reason || '').trim();
      if (err?.code === 'ACCOUNT_DELETED' || /deactivat|delet/i.test(msg)) {
        const lines = [
          'Your Vistara account has been deactivated by an administrator.',
          ...(reason ? [`Reason: ${reason}`] : []),
          'Please contact Vistara administration if you believe this decision was made in error.',
        ];
        return createAuthError(lines.join('\n'), 'ACCOUNT_DELETED', {
          status: 403,
          deletionReason: reason,
        });
      }
      if (err?.code === 'ACCOUNT_INACTIVE' || /suspend|inactive/i.test(msg)) {
        return createAuthError(msg, 'ACCOUNT_INACTIVE', { status: 403 });
      }
      return createAuthError(
        'Your email and password matched Supabase Auth, but this account does not have a registered Vistara profile yet. Please register as a Student or Alumni first.',
        'VISTARA_ACCOUNT_NOT_REGISTERED',
        { status: 403 }
      );
    }
    return err;
  };

  const loginMember = useCallback(
    async ({ email, password }) => {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      if (!normalizedEmail || !password) {
        throw createAuthError('Enter both email and password.', 'VALIDATION_ERROR');
      }

      const client = requireSupabase();
      authFlowInProgressRef.current = true;
      try {
        const { data, error } = await client.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });

        if (error || !data?.session?.access_token) {
          throw createAuthError(
            error?.message || 'Invalid email or password.',
            'INVALID_CREDENTIALS'
          );
        }

        let me;
        try {
          me = await apiClient.get('/users/me', {
            accessToken: data.session.access_token,
            skipUnauthorizedHandler: true,
          });
        } catch (err) {
          if (err?.status === 401 || err?.status === 403) {
            await client.auth.signOut().catch(() => {});
            setAuthSession(null);
            setCurrentUser(null);
          }
          throw classifyUsersMeFailure(err);
        }

        const backendRole = String(me?.role || '').trim().toUpperCase();
        if (!['STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN'].includes(backendRole)) {
          await client.auth.signOut().catch(() => {});
          setAuthSession(null);
          setCurrentUser(null);
          throw createAuthError(
            'Access denied: unsupported application role.',
            'ACCESS_DENIED_ROLE'
          );
        }

        const mapped = mapCurrentUserFromBackend(me);
        if (!mapped) {
          await client.auth.signOut().catch(() => {});
          setAuthSession(null);
          setCurrentUser(null);
          throw createAuthError(
            'Unable to load Vistara user profile from backend.',
            'INVALID_USER_RESPONSE'
          );
        }

        setAuthSession(data.session);
        setCurrentUser(mapped);
        return mapped;
      } finally {
        authFlowInProgressRef.current = false;
      }
    },
    []
  );

  const loginAdmin = useCallback(async ({ email, password }) => {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail || !password) {
      throw createAuthError('Enter both administrator email and password.', 'VALIDATION_ERROR');
    }

    const client = requireSupabase();
    authFlowInProgressRef.current = true;
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error || !data?.session?.access_token) {
        throw createAuthError(
          error?.message || 'Invalid administrator email or password.',
          'INVALID_CREDENTIALS'
        );
      }

      let me;
      try {
        me = await apiClient.get('/users/me', {
          accessToken: data.session.access_token,
          skipUnauthorizedHandler: true,
        });
      } catch (err) {
        if (err?.status === 401 || err?.status === 403) {
          await client.auth.signOut().catch(() => {});
          setAuthSession(null);
          setCurrentUser(null);
          if (err?.status === 403) {
            const classified = classifyUsersMeFailure(err);
            if (classified?.code === 'ACCOUNT_DELETED' || classified?.code === 'ACCOUNT_INACTIVE') {
              throw classified;
            }
            throw createAuthError(
              'Access denied: this account does not have a registered Vistara Administrator profile.',
              'VISTARA_ACCOUNT_NOT_REGISTERED',
              { status: 403 }
            );
          }
        }
        throw err;
      }

      const backendRole = String(me?.role || '').trim().toUpperCase();
      if (backendRole !== 'ADMIN') {
        await client.auth.signOut().catch(() => {});
        setAuthSession(null);
        setCurrentUser(null);
        throw createAuthError(
          `Access denied: "${normalizedEmail}" has application role ${backendRole || 'UNKNOWN'} and is not authorized for Administrator access.`,
          'ACCESS_DENIED_ROLE'
        );
      }

      const mapped = mapCurrentUserFromBackend(me);
      if (!mapped) {
        await client.auth.signOut().catch(() => {});
        setAuthSession(null);
        setCurrentUser(null);
        throw createAuthError(
          'Unable to load Administrator profile from backend.',
          'INVALID_USER_RESPONSE'
        );
      }

      setAuthSession(data.session);
      setCurrentUser(mapped);
      return mapped;
    } finally {
      authFlowInProgressRef.current = false;
    }
  }, []);

  const registerMember = useCallback(
    async (payload) => {
      const requestedRole = String(payload?.role || '').trim().toLowerCase();
      if (requestedRole === 'admin' || requestedRole === 'community') {
        throw createAuthError(
          'Public registration supports only Student and Alumni accounts.',
          'ROLE_NOT_ALLOWED'
        );
      }

      const roleKey = requestedRole === 'alumni' ? 'alumni' : 'student';
      const normalizedEmail = String(payload?.email || '').trim().toLowerCase();
      const password = String(payload?.password || '');
      const nullIfBlank = (v) => {
        const s = String(v ?? '').trim();
        return s ? s : null;
      };

      const client = requireSupabase();
      authFlowInProgressRef.current = true;
      try {
        // Step 1: Ensure an active Supabase session for this user (reuse existing session on retry)
        const { data: existingSessionData } = await client.auth.getSession();
        let activeSession = existingSessionData?.session || null;

        if (
          activeSession &&
          String(activeSession.user?.email || '').trim().toLowerCase() !== normalizedEmail
        ) {
          await client.auth.signOut().catch(() => {});
          activeSession = null;
        }

        if (!activeSession?.access_token) {
          if (!password) {
            throw createAuthError('Password is required to create your account.', 'VALIDATION_ERROR');
          }

          const { data: signUpData, error: signUpError } = await client.auth.signUp({
            email: normalizedEmail,
            password,
            options: {
              data: {
                full_name: String(payload?.fullName || '').trim(),
              },
            },
          });

          if (signUpError) {
            if (/already\s*registered|already\s*exists/i.test(signUpError.message || '')) {
              const { data: retrySignInData, error: retrySignInError } =
                await client.auth.signInWithPassword({
                  email: normalizedEmail,
                  password,
                });
              if (retrySignInError || !retrySignInData?.session?.access_token) {
                throw createAuthError(
                  'An account with this email already exists in authentication. Sign in on the Login page, or enter the matching password to complete pending Vistara registration.',
                  'EMAIL_ALREADY_REGISTERED'
                );
              }
              activeSession = retrySignInData.session;
            } else {
              throw createAuthError(
                signUpError.message || 'Unable to create authentication account.',
                'SUPABASE_SIGNUP_FAILED'
              );
            }
          } else {
            if (
              !signUpData?.session?.access_token &&
              signUpData?.user &&
              Array.isArray(signUpData.user.identities) &&
              signUpData.user.identities.length === 0
            ) {
              const { data: retrySignInData, error: retrySignInError } =
                await client.auth.signInWithPassword({
                  email: normalizedEmail,
                  password,
                });
              if (retrySignInError || !retrySignInData?.session?.access_token) {
                throw createAuthError(
                  'An account with this email already exists in authentication. Sign in on the Login page, or enter the matching password to finish Vistara registration.',
                  'EMAIL_ALREADY_REGISTERED'
                );
              }
              activeSession = retrySignInData.session;
            } else {
              activeSession = signUpData?.session || null;
            }
          }
        }

        if (!activeSession?.access_token) {
          throw createAuthError(
            'Supabase signup did not return an active session. Ensure email confirmation is disabled in Supabase Auth before continuing.',
            'NO_ACTIVE_SESSION'
          );
        }

        setAuthSession(activeSession);

        // Step 2: Register the Vistara application user + profile in Spring Boot
        const endpoint =
          roleKey === 'alumni' ? '/auth/register/alumni' : '/auth/register/student';
        const requestBody =
          roleKey === 'alumni'
            ? {
                fullName: String(payload?.fullName || '').trim(),
                email: normalizedEmail,
                branchCode: String(payload?.branchCode || '').trim(),
                graduationYear: Number(payload?.graduationYear),
                company: String(payload?.company || '').trim(),
                jobRole: String(payload?.jobRole || '').trim(),
                usn: nullIfBlank(payload?.usn)?.toUpperCase() || null,
                linkedinUrl: nullIfBlank(payload?.linkedinUrl),
                verificationNote: nullIfBlank(payload?.verificationNote),
                utmSource: nullIfBlank(payload?.utm?.source),
                utmMedium: nullIfBlank(payload?.utm?.medium),
                utmCampaign: nullIfBlank(payload?.utm?.campaign),
              }
            : {
                fullName: String(payload?.fullName || '').trim(),
                email: normalizedEmail,
                branchCode: String(payload?.branchCode || '').trim(),
                graduationYear: payload?.graduationYear ? Number(payload.graduationYear) : null,
                academicYear: String(payload?.academicYear || '').trim(),
                usn: nullIfBlank(payload?.usn)?.toUpperCase() || null,
                utmSource: nullIfBlank(payload?.utm?.source),
                utmMedium: nullIfBlank(payload?.utm?.medium),
                utmCampaign: nullIfBlank(payload?.utm?.campaign),
              };

        await apiClient.post(endpoint, requestBody, {
          accessToken: activeSession.access_token,
          skipUnauthorizedHandler: true,
        });

        // Step 3: Load the authoritative registered Vistara user from /api/v1/users/me
        const mapped = await hydrateUserFromBackend(activeSession);
        return mapped;
      } finally {
        authFlowInProgressRef.current = false;
      }
    },
    [hydrateUserFromBackend]
  );

  const logout = useCallback(async () => {
    setCurrentUser(null);
    setAuthSession(null);
    if (isSupabaseConfigured() && supabase) {
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        // Ignore signOut errors so client application state stays cleared
      }
    }
  }, []);

  const updateCurrentUserProfile = useCallback(
    async (updates, branches = []) => {
      const prev = currentUserRef.current;
      if (!prev) return null;

      if (prev.role === 'student') {
        const merged = {
          ...prev,
          ...updates,
          ...(updates?.linkedinUrl !== undefined
            ? { linkedinUrl: normalizeHttpUrl(updates.linkedinUrl) }
            : {}),
          ...(updates?.githubUrl !== undefined
            ? { githubUrl: normalizeHttpUrl(updates.githubUrl) }
            : {}),
          ...(updates?.portfolioUrl !== undefined
            ? { portfolioUrl: normalizeHttpUrl(updates.portfolioUrl) }
            : {}),
        };
        const payload = buildStudentUpdateRequest(merged, branches);
        await updateStudentProfileApi(payload);
        return hydrateUserFromBackend(null);
      }

      if (prev.role === 'alumni') {
        const merged = {
          ...prev,
          ...updates,
          ...(updates?.linkedinUrl !== undefined
            ? { linkedinUrl: normalizeHttpUrl(updates.linkedinUrl) }
            : {}),
          ...(updates?.githubUrl !== undefined
            ? { githubUrl: normalizeHttpUrl(updates.githubUrl) }
            : {}),
          ...(updates?.portfolioUrl !== undefined
            ? { portfolioUrl: normalizeHttpUrl(updates.portfolioUrl) }
            : {}),
        };
        const payload = buildAlumniUpdateRequest(merged, branches);
        await updateAlumniProfileApi(payload);
        return hydrateUserFromBackend(null);
      }

      const updated = {
        ...prev,
        ...updates,
        updatedAt: new Date().toISOString().slice(0, 10),
      };

      setCurrentUser(updated);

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
    [hydrateUserFromBackend, setCommunities]
  );

  const uploadProfileAvatar = useCallback(async (file, options = {}) => {
    const activeUser = currentUserRef.current;
    if (!activeUser) {
      throw new Error('Sign in required to upload a profile photo.');
    }
    const result = await uploadMyAvatarApi(file, options);
    const nextAvatar = result?.avatarUrl || '';
    if (nextAvatar) {
      setCurrentUser((prev) => (prev ? { ...prev, avatar: nextAvatar, avatarUrl: nextAvatar } : prev));
    }
    return result;
  }, []);

  const addProfileCertificate = useCallback(async (certificateDraft) => {
    const activeUser = currentUserRef.current;
    if (!activeUser || activeUser.role !== 'student') {
      throw new Error('Only signed-in student accounts can add certificates.');
    }
    const created = await addStudentCertificateApi(buildCreateCertificateRequest(certificateDraft));
    if (created) {
      setCurrentUser((prev) =>
        prev
          ? { ...prev, certificates: [created, ...(Array.isArray(prev.certificates) ? prev.certificates : [])] }
          : prev
      );
    }
    return created;
  }, []);

  const deleteProfileCertificate = useCallback(async (certId) => {
    const activeUser = currentUserRef.current;
    if (!activeUser || activeUser.role !== 'student') {
      throw new Error('Only signed-in student accounts can remove certificates.');
    }
    await deleteStudentCertificateApi(certId);
    setCurrentUser((prev) =>
      prev
        ? {
            ...prev,
            certificates: (Array.isArray(prev.certificates) ? prev.certificates : []).filter((c) => c.id !== certId),
          }
        : prev
    );
  }, []);

  const addProfileExperience = useCallback(async (experienceDraft) => {
    const activeUser = currentUserRef.current;
    if (!activeUser || activeUser.role !== 'student') {
      throw new Error('Only signed-in student accounts can add experiences.');
    }
    return addStudentExperienceApi(buildCreateExperienceRequest(experienceDraft));
  }, []);

  const deleteProfileExperience = useCallback(async (expId) => {
    const activeUser = currentUserRef.current;
    if (!activeUser || activeUser.role !== 'student') {
      throw new Error('Only signed-in student accounts can remove experiences.');
    }
    await deleteStudentExperienceApi(expId);
  }, []);

  const uploadStudentResume = useCallback(async (memberId, file, options = {}) => {
    const activeUser = currentUserRef.current;
    if (!activeUser || activeUser.role !== 'student') {
      throw new Error('Only signed-in student accounts can upload a resume.');
    }
    if (memberId && activeUser.id !== memberId) {
      throw new Error('Forbidden: only the logged-in profile owner can upload a resume.');
    }
    const updatedProfile = await uploadStudentResumeApi(file, options);
    setCurrentUser((prev) =>
      prev
        ? {
            ...prev,
            resumeUrl: '',
            resumeName: updatedProfile?.resumeFileName || file?.name || 'Resume.pdf',
            resumeFileName: updatedProfile?.resumeFileName || file?.name || 'Resume.pdf',
            resumeSizeBytes: updatedProfile?.resumeSizeBytes ?? file?.size ?? null,
            hasResume: Boolean(updatedProfile?.hasResume ?? true),
          }
        : prev
    );
    return updatedProfile;
  }, []);

  const deleteStudentResume = useCallback(async (memberId) => {
    const activeUser = currentUserRef.current;
    if (!activeUser || activeUser.role !== 'student') {
      throw new Error('Only signed-in student accounts can delete a resume.');
    }
    if (memberId && activeUser.id !== memberId) {
      throw new Error('Forbidden: only the logged-in profile owner can delete a resume.');
    }
    const updatedProfile = await deleteStudentResumeApi();
    setCurrentUser((prev) =>
      prev
        ? {
            ...prev,
            resumeUrl: '',
            resumeName: '',
            resumeFileName: '',
            resumeSizeBytes: null,
            hasResume: false,
          }
        : prev
    );
    return updatedProfile;
  }, []);

  const updateStudentResumeSharing = useCallback(async (allowAlumniAccess) => {
    const activeUser = currentUserRef.current;
    if (!activeUser || activeUser.role !== 'student') {
      throw new Error('Only signed-in student accounts can update resume sharing.');
    }
    const res = await updateStudentResumeSharingApi(allowAlumniAccess);
    const saved = Boolean(res?.allowAlumniAccess);
    setCurrentUser((prev) => (prev ? { ...prev, allowAlumniResumeAccess: saved } : prev));
    return res;
  }, []);

  const updateStudentProfessionalLinks = useCallback(
    async (memberId, payload) => {
      const activeUser = currentUserRef.current;
      if (!activeUser) {
        throw new Error('Sign in required to update Professional Links.');
      }
      if (activeUser.id !== memberId) {
        throw new Error(
          'Forbidden: only the logged-in profile owner can modify Professional Links.'
        );
      }

      const nextLinkedin = normalizeHttpUrl(payload?.linkedinUrl);
      const nextGithub =
        payload?.githubUrl !== undefined
          ? normalizeHttpUrl(payload.githubUrl)
          : normalizeHttpUrl(activeUser.githubUrl);
      const nextPortfolio = normalizeHttpUrl(payload?.portfolioUrl);

      const linkedinError = validateLinkedInUrl(nextLinkedin);
      if (linkedinError) {
        throw new Error(linkedinError);
      }

      const githubError = validateGitHubUrl(nextGithub);
      if (githubError) {
        throw new Error(githubError);
      }

      const portfolioError = validatePortfolioUrl(nextPortfolio);
      if (portfolioError) {
        throw new Error(portfolioError);
      }

      const merged = {
        ...activeUser,
        linkedinUrl: nextLinkedin,
        githubUrl: nextGithub,
        portfolioUrl: nextPortfolio,
      };

      if (activeUser.role === 'alumni') {
        await updateAlumniProfileApi(buildAlumniUpdateRequest(merged));
      } else if (activeUser.role === 'student') {
        await updateStudentProfileApi(buildStudentUpdateRequest(merged));
      } else {
        throw new Error('Professional Links editing is supported only for Student and Alumni accounts.');
      }

      const refreshed = await hydrateUserFromBackend(null);
      return {
        linkedinUrl: refreshed?.linkedinUrl ?? nextLinkedin,
        githubUrl: refreshed?.githubUrl ?? nextGithub,
        portfolioUrl: refreshed?.portfolioUrl ?? nextPortfolio,
      };
    },
    [hydrateUserFromBackend]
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

  const fetchHackathonById = useCallback(async (hackathonId) => {
    if (!hackathonId || typeof hackathonId !== 'string') return null;
    const activeUser = currentUserRef.current;
    if (activeUser?.role !== 'student') return null;
    const hackathon = await getHackathonDetailsApi(activeUser.role, hackathonId);
    setHackathons((previous) => {
      const exists = previous.some((item) => item.id === hackathon.id);
      return exists
        ? previous.map((item) => (item.id === hackathon.id ? hackathon : item))
        : [hackathon, ...previous];
    });
    return hackathon;
  }, []);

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
      return newUpdate;
    },
    [setCommunityUpdates]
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
      return newPost;
    },
    [setAlumniPosts]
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
      setAlumniPosts((prev) =>
        prev.map((post) => (post.id === postId ? toggleItemLike(post, actorId) : post))
      );
    },
    [currentUser?.id, setAlumniPosts]
  );

  const addAlumniPostComment = useCallback(
    (postId, commentText) => {
      const trimmed = String(commentText || '').trim();
      if (!postId || !trimmed) return null;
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
      return newComment;
    },
    [currentUser, setAlumniPosts]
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

  const fetchProjectById = useCallback(async (projectId) => {
    const activeUser = currentUserRef.current;
    if (!projectId || !activeUser) return null;
    try {
      const project = await getProjectDetailsApi(projectId, activeUser.id);
      if (project) {
        setProjects((prev) => {
          const rest = prev.filter((item) => item.id !== project.id);
          return [project, ...rest];
        });
      }
      return project;
    } catch (error) {
      setProjectError(error?.message || 'Unable to load this project.');
      return null;
    }
  }, []);

  const addProject = useCallback(
    async (projectInput) => {
      const activeUser = currentUserRef.current;
      if (!activeUser) throw new Error('Authentication required.');
      const created = await createProjectApi(projectInput, alumni, activeUser.id);
      setProjects((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      return created;
    },
    [alumni]
  );

  const likeProject = useCallback(
    async (projectId) => {
      const activeUser = currentUserRef.current;
      if (!activeUser) throw new Error('Authentication required.');
      const response = await toggleProjectLikeApi(projectId);
      setProjects((prev) =>
        prev.map((project) =>
          project.id === projectId
            ? {
                ...project,
                likesCount: Number(response.likesCount || 0),
                likedBy: response.liked ? [activeUser.id] : [],
              }
            : project
        )
      );
      return response;
    },
    []
  );

  const joinProjectAsAlumni = useCallback(
    async (projectId, roleType = 'Mentored by') => {
      const activeUser = currentUserRef.current;
      if (!activeUser || activeUser.role !== 'alumni' || !projectId) return null;
      const updated = await upsertProjectAlumniSupportApi(projectId, roleType);
      setProjects((prev) =>
        prev.map((project) => (project.id === projectId ? updated : project))
      );
      return (
        updated.alumniSupport.find((entry) => entry.id === activeUser.id) || null
      );
    },
    []
  );

  const leaveProjectAsAlumni = useCallback(
    async (projectId) => {
      const activeUser = currentUserRef.current;
      if (!activeUser || activeUser.role !== 'alumni' || !projectId) return;
      await removeProjectAlumniSupportApi(projectId);
      setProjects((prev) =>
        prev.map((project) =>
          project.id === projectId
            ? {
                ...project,
                alumniSupport: (project.alumniSupport || []).filter(
                  (entry) => entry.id !== activeUser.id
                ),
              }
            : project
        )
      );
    },
    []
  );

  const updateProject = useCallback(
    async (projectId, projectInput) => {
      const activeUser = currentUserRef.current;
      if (!activeUser) throw new Error('Authentication required.');
      const updated = await updateProjectApi(projectId, projectInput, alumni, activeUser.id);
      setProjects((prev) =>
        prev.map((project) => (project.id === projectId ? updated : project))
      );
      return updated;
    },
    [alumni]
  );

  const deleteProject = useCallback(
    async (projectId) => {
      await deleteProjectApi(projectId);
      setProjects((prev) => prev.filter((project) => project.id !== projectId));
    },
    []
  );

  const addQuestion = useCallback(
    async (questionInput) => {
      if (currentUser?.role !== 'student') return null;
      const created = await createQuestionApi(questionInput);
      setQuestions((prev) => [created, ...prev]);
      return created;
    },
    [currentUser?.role]
  );

  const updateQuestion = useCallback(async (questionId, questionInput) => {
    const updated = await updateQuestionApi(questionId, questionInput);
    setQuestions((prev) => prev.map((question) => (
      question.id === questionId ? updated : question
    )));
    return updated;
  }, []);

  const deleteQuestion = useCallback(async (questionId) => {
    await deleteQuestionApi(questionId);
    setQuestions((prev) => prev.filter((question) => question.id !== questionId));
    setQuestionPage((prev) => {
      const totalElements = Math.max(0, prev.totalElements - 1);
      return {
        ...prev,
        totalElements,
        totalPages: Math.ceil(totalElements / Math.max(1, prev.size)),
      };
    });
  }, []);

  const upvoteQuestion = useCallback(async (questionId) => {
    const response = await toggleQuestionUpvoteApi(questionId);
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === questionId
          ? { ...q, upvotes: response.upvotesCount, upvotedByViewer: response.upvoted }
          : q
      )
    );
    return response;
  }, []);

  const addAnswer = useCallback(
    async (questionId, answerText) => {
      const created = await addQuestionAnswerApi(questionId, answerText);
      const answer = {
        id: created.id,
        authorId: created.authorUserId || '',
        author: created.authorName || '',
        authorRole: created.authorRoleLabel || '',
        authorAvatar: created.authorAvatarUrl || '',
        body: created.body || '',
        createdAt: created.createdAt || '',
        updatedAt: created.updatedAt || '',
        canDelete: Boolean(created.canDelete),
      };
      setQuestions((prev) =>
        prev.map((q) =>
          q.id === questionId ? { ...q, answers: [...(q.answers || []), answer] } : q
        )
      );
      return answer;
    },
    []
  );

  const deleteQuestionAnswer = useCallback(async (questionId, answerId) => {
    await deleteQuestionAnswerApi(questionId, answerId);
    setQuestions((prev) => prev.map((question) => (
      question.id === questionId
        ? { ...question, answers: question.answers.filter((answer) => answer.id !== answerId) }
        : question
    )));
  }, []);

  const createHackathonTeamPost = useCallback(async (input) => {
    const activeUser = currentUserRef.current;
    const created = await createTeamPostApi(activeUser?.role, input);
    await refreshHackathons();
    return created;
  }, [refreshHackathons]);

  const requestToJoinHackathonTeam = useCallback(async (teamPostId, message = '') => {
    const activeUser = currentUserRef.current;
    const request = await requestToJoinApi(activeUser?.role, teamPostId, message);
    await refreshHackathons();
    return request;
  }, [refreshHackathons]);

  const fetchHackathonTeamJoinRequests = useCallback(async (teamPostId) => {
    const activeUser = currentUserRef.current;
    return listTeamJoinRequestsApi(activeUser?.role, teamPostId);
  }, []);

  const reviewHackathonTeamJoinRequest = useCallback(async (requestId, status) => {
    const activeUser = currentUserRef.current;
    const updated = await reviewJoinRequestApi(activeUser?.role, requestId, status);
    await refreshHackathons();
    return updated;
  }, [refreshHackathons]);

  const closeHackathonTeamPost = useCallback(async (teamPostId) => {
    const activeUser = currentUserRef.current;
    const closed = await closeTeamPostApi(activeUser?.role, teamPostId);
    await refreshHackathons();
    return closed;
  }, [refreshHackathons]);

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

  const recordAdminActivity = useCallback(() => null, []);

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
    [setCommunityRequests, recordAdminActivity]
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
        )}).`,
      });

      return newAnnouncement;
    },
    [setOfficialAnnouncements, recordAdminActivity]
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

  const visibleOfficialAnnouncements = useMemo(
    () => getVisibleOfficialAnnouncementsForUser(officialAnnouncements, currentUser),
    [officialAnnouncements, currentUser]
  );

  const value = useMemo(
    () => ({
      currentUser,
      authSession,
      authLoading,
      loginMember,
      loginAdmin,
      registerMember,
      refreshCurrentUser,
      logout,
      updateCurrentUserProfile,
      uploadProfileAvatar,
      addProfileCertificate,
      deleteProfileCertificate,
      addProfileExperience,
      deleteProfileExperience,
      uploadStudentResume,
      deleteStudentResume,
      updateStudentResumeSharing,
      updateStudentProfessionalLinks,
      updateProfessionalLinks: updateStudentProfessionalLinks,
      alumni: activeAlumni,
      students: activeStudents,
      communities: activeCommunities,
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
      projectLoading,
      projectError,
      refreshProjects,
      fetchProjectById,
      addProject,
      updateProject,
      likeProject,
      joinProjectAsAlumni,
      leaveProjectAsAlumni,
      deleteProject,
      questions,
      questionLoading,
      questionError,
      questionPage,
      refreshQuestions,
      addQuestion,
      updateQuestion,
      deleteQuestion,
      upvoteQuestion,
      addAnswer,
      deleteQuestionAnswer,
      hackathons,
      hackathonLoading,
      hackathonError,
      refreshHackathons,
      fetchHackathonById,
      teamPosts,
      myTeamPosts,
      myJoinRequests,
      teamPostPage,
      createHackathonTeamPost,
      requestToJoinHackathonTeam,
      fetchHackathonTeamJoinRequests,
      reviewHackathonTeamJoinRequest,
      closeHackathonTeamPost,
      toggleTeammateStatus,
    }),
    [
      currentUser,
      authSession,
      authLoading,
      loginMember,
      loginAdmin,
      registerMember,
      refreshCurrentUser,
      logout,
      updateCurrentUserProfile,
      uploadProfileAvatar,
      addProfileCertificate,
      deleteProfileCertificate,
      addProfileExperience,
      deleteProfileExperience,
      uploadStudentResume,
      deleteStudentResume,
      updateStudentResumeSharing,
      updateStudentProfessionalLinks,
      activeAlumni,
      activeStudents,
      activeCommunities,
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
      projectLoading,
      projectError,
      refreshProjects,
      fetchProjectById,
      addProject,
      updateProject,
      likeProject,
      joinProjectAsAlumni,
      leaveProjectAsAlumni,
      deleteProject,
      questions,
      questionLoading,
      questionError,
      questionPage,
      refreshQuestions,
      addQuestion,
      updateQuestion,
      deleteQuestion,
      upvoteQuestion,
      addAnswer,
      deleteQuestionAnswer,
      hackathons,
      hackathonLoading,
      hackathonError,
      refreshHackathons,
      fetchHackathonById,
      teamPosts,
      myTeamPosts,
      myJoinRequests,
      teamPostPage,
      createHackathonTeamPost,
      requestToJoinHackathonTeam,
      fetchHackathonTeamJoinRequests,
      reviewHackathonTeamJoinRequest,
      closeHackathonTeamPost,
      toggleTeammateStatus,
    ]
  );

  return (
    <AppDataContext.Provider value={value}>
      <NotificationProvider currentUser={currentUser} authSession={authSession}>
        <ConnectionProvider currentUser={currentUser}>{children}</ConnectionProvider>
      </NotificationProvider>
    </AppDataContext.Provider>
  );
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) {
    throw new Error('useAppData must be used within an AppDataProvider');
  }
  return ctx;
}
