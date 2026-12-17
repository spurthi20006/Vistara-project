import { useState, useRef, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { CopyButton } from '../components/CopyButton';
import { ProfessionalLinksSection } from '../components/ProfessionalLinksSection';
import { VisibilitySelector } from '../components/VisibilitySelector';
import { AlumniPostInteractions } from '../components/AlumniPostInteractions';
import { AlumniPostTagPicker, PostHashtags } from '../components/AlumniPostTagPicker';
import { AlumniVerificationBadge } from '../components/AlumniVerificationBadge';
import { CommunityDashboard } from '../components/community/CommunityDashboard';
import {
  ALUMNI_VERIFICATION_STATUS,
  normalizeAlumniVerificationStatus,
} from '../utils/alumniVerification';
import { useAppData, getVisibilityBadgeLabel } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import * as feedService from '../services/feedService';
import {
  formatLastUpdated,
  getLocalTodayIso,
  isDeadlineExpired,
  isTeammateRequestActive,
} from '../utils/dateFormat';
import {
  normalizeHttpUrl,
  validateLinkedInUrl,
  validateGitHubUrl,
  validatePortfolioUrl,
} from '../utils/professionalLinks';
import {
  getBranches,
  resolveBranchCode,
  resolveTeammateBranchCodes,
  sanitizeAvatarUrl,
} from '../services/profileService';
import {
  STORAGE_LIMITS,
  formatFileSize,
  getCertificateDownloadUrl,
  getStudentResumeDownloadUrl,
  openFreshSignedDownload,
  uploadStorageFile,
  validateClientFile,
} from '../services/storageService';
import { CAMPUS_BRANCHES } from '../data/mockData';
import './ProfileDetailPage.css';

const AVATAR_PRESETS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&h=256&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=256&h=256&q=80',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=256&h=256&q=80',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=256&h=256&q=80',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=256&h=256&q=80',
  'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=256&h=256&q=80',
];

const STUDENT_YEAR_OPTIONS = [
  '1st Year B.E',
  '2nd Year B.E',
  '3rd Year B.E',
  '4th Year B.E',
  'M.Tech',
  'Ph.D.',
];

function buildFormFromUser(user, branches = []) {
  const alumniRole = user?.role === 'alumni';
  const branchCode = resolveBranchCode(user?.branchCode || user?.department || '', branches);
  return {
    name: user?.name || '',
    email: user?.email || '',
    avatar:
      user?.avatar ||
      (alumniRole ? '/images/avatar-1.webp' : '/images/avatar-5.webp'),
    jobRole: user?.jobRole || '',
    company: user?.company || '',
    location: user?.location || '',
    graduationYear:
      user?.graduationYear !== undefined && user?.graduationYear !== null
        ? String(user.graduationYear)
        : '',
    yearOrBatch:
      user?.yearOrBatch ||
      user?.year ||
      (user?.graduationYear ? `Class of ${user.graduationYear}` : ''),
    usn: user?.usn || '',
    branchCode,
    department: user?.department || '',
    githubUrl: user?.githubUrl || '',
    linkedinUrl: user?.linkedinUrl || '',
    portfolioUrl: user?.portfolioUrl || '',
    resumeUrl: user?.resumeUrl || '',
    resumeName: user?.resumeName || '',
    resumeSize: Number(user?.resumeSize || 0),
    interestsText: Array.isArray(user?.interests) ? user.interests.join(', ') : '',
    mentorshipTopicsText: Array.isArray(user?.mentorshipTopics)
      ? user.mentorshipTopics.join(', ')
      : '',
    lookingForTeam: Boolean(user?.lookingForTeam),
    preferredTrack: user?.preferredTrack || '',
    teammateDeadline: user?.teammateDeadline || '',
    teammateNote: user?.teammateNote || '',
    teammateVisibility: user?.teammateVisibility || 'public',
    teammateDepartments: resolveTeammateBranchCodes(
      Array.isArray(user?.teammateDepartments) ? user.teammateDepartments : [],
      branches
    ),
    bio: user?.bio || '',
  };
}

export function MyProfilePage() {
  const { currentUser } = useAppData();
  if (currentUser?.role === 'community') {
    return <CommunityDashboard />;
  }
  return <MemberProfilePage />;
}

function MemberProfilePage() {
  const {
    currentUser,
    refreshCurrentUser,
    updateCurrentUserProfile,
    uploadProfileAvatar,
    addProfileCertificate,
    deleteProfileCertificate,
    addProfileExperience,
    deleteProfileExperience,
    uploadStudentResume,
    deleteStudentResume,
    updateStudentResumeSharing,
  } = useAppData();
  const { showToast } = useToast();

  const isAlumni = currentUser?.role === 'alumni';
  const isStudent = currentUser?.role === 'student';
  const [myAlumniPosts, setMyAlumniPosts] = useState([]);
  const [alumniPostsError, setAlumniPostsError] = useState('');
  const alumniVerificationStatus = isAlumni
    ? normalizeAlumniVerificationStatus(currentUser)
    : null;

  const [branches, setBranches] = useState([]);
  const [branchesLoading, setBranchesLoading] = useState(true);
  const [branchesError, setBranchesError] = useState('');
  const branchesList = branches.length > 0 ? branches : CAMPUS_BRANCHES;

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [formState, setFormState] = useState(() => buildFormFromUser(currentUser, []));
  const [errors, setErrors] = useState({});
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [isLoadingLinks, setIsLoadingLinks] = useState(true);

  const [skillsList, setSkillsList] = useState(() =>
    Array.isArray(currentUser?.skills) ? currentUser.skills : []
  );
  const [skillInput, setSkillInput] = useState('');

  // Student: Certificates & Experience staged draft state
  const [certificates, setCertificates] = useState(() =>
    Array.isArray(currentUser?.certificates) ? currentUser.certificates : []
  );
  const [removedCertIds, setRemovedCertIds] = useState([]);
  const [showAddCert, setShowAddCert] = useState(false);
  const [newCert, setNewCert] = useState({
    title: '',
    issuer: '',
    url: '',
    issueDate: '',
    storagePath: '',
    fileName: '',
    mimeType: '',
    sizeBytes: null,
  });
  const [avatarUpload, setAvatarUpload] = useState({ inProgress: false, progress: 0, error: '' });
  const [resumeUpload, setResumeUpload] = useState({ inProgress: false, progress: 0, error: '' });
  const [resumeSharingState, setResumeSharingState] = useState({ inProgress: false, error: '' });
  const [certUpload, setCertUpload] = useState({ inProgress: false, progress: 0, error: '' });

  const [experiences, setExperiences] = useState(() =>
    Array.isArray(currentUser?.experiences) ? currentUser.experiences : []
  );
  const [removedExpIds, setRemovedExpIds] = useState([]);
  const [showAddExp, setShowAddExp] = useState(false);
  const [newExp, setNewExp] = useState({
    role: '',
    company: '',
    duration: '',
    description: '',
  });

  // Student: Ask / Search for Teammates modal with mandatory deadline
  const [isTeammateModalOpen, setIsTeammateModalOpen] = useState(false);
  const [isTeammateSaving, setIsTeammateSaving] = useState(false);
  const [teammateForm, setTeammateForm] = useState({
    domain: currentUser?.preferredTrack || '',
    note: currentUser?.teammateNote || '',
    deadline: currentUser?.teammateDeadline || '',
    visibility: currentUser?.teammateVisibility || 'public',
    departments: Array.isArray(currentUser?.teammateDepartments)
      ? currentUser.teammateDepartments
      : [],
  });
  const [teammateError, setTeammateError] = useState('');

  // Alumni: + Post state with media attachments (photo, video, file)
  const [isAlumniPostOpen, setIsAlumniPostOpen] = useState(false);
  const [editingAlumniPostId, setEditingAlumniPostId] = useState(null);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState(null);
  const [alumniPostForm, setAlumniPostForm] = useState({
    title: '',
    category: 'Mentorship',
    tags: [],
    content: '',
    linkUrl: '',
    schedule: '',
    photoUrl: '',
    videoUrl: '',
    fileAttachment: null,
    isPinned: false,
  });

  const refs = {
    name: useRef(null),
    email: useRef(null),
    jobRole: useRef(null),
    company: useRef(null),
    usn: useRef(null),
    branchCode: useRef(null),
    graduationYear: useRef(null),
    linkedinUrl: useRef(null),
    githubUrl: useRef(null),
    portfolioUrl: useRef(null),
    teammateDeadline: useRef(null),
    bio: useRef(null),
  };

  useEffect(() => {
    const timer = window.setTimeout(() => setIsLoadingLinks(false), 220);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    let active = true;
    setBranchesLoading(true);
    getBranches()
      .then((list) => {
        if (!active) return;
        setBranches(Array.isArray(list) ? list : []);
        setBranchesError('');
      })
      .catch(() => {
        if (!active) return;
        setBranchesError(
          'Could not refresh campus branches from server; showing fallback options.'
        );
      })
      .finally(() => {
        if (active) setBranchesLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Keep draft synchronized with currentUser when not actively editing
  useEffect(() => {
    if (!isEditing && currentUser) {
      setFormState(buildFormFromUser(currentUser, branches));
      setSkillsList(Array.isArray(currentUser.skills) ? currentUser.skills : []);
      setCertificates(
        Array.isArray(currentUser.certificates) ? currentUser.certificates : []
      );
      setExperiences(
        Array.isArray(currentUser.experiences) ? currentUser.experiences : []
      );
      setRemovedCertIds([]);
      setRemovedExpIds([]);
    }
  }, [currentUser, branches, isEditing]);

  const refreshMyAlumniPosts = useCallback(async () => {
    if (!isAlumni || !currentUser?.id) {
      setMyAlumniPosts([]);
      return;
    }

    setAlumniPostsError('');
    try {
      const page = await feedService.getFeed({ postType: 'ALUMNI_POST', page: 0, size: 100 });
      setMyAlumniPosts(
        (page?.content || [])
          .filter((post) => post.authorUserId === currentUser.id)
          .map((post) => feedService.mapPostResponseToUi(post, currentUser.id))
      );
    } catch (err) {
      setMyAlumniPosts([]);
      setAlumniPostsError(err?.message || 'Unable to load your Alumni posts.');
    }
  }, [currentUser?.id, isAlumni]);

  useEffect(() => {
    refreshMyAlumniPosts();
  }, [refreshMyAlumniPosts]);

  if (!currentUser) {
    return (
      <section className="page-section">
        <PageMeta
          title="Sign In Required"
          description="Sign in to view and edit your Vistara member profile."
        />
        <div className="container profile-detail-container">
          <div className="card">
            <h1>Sign in to view your profile</h1>
            <p className="card-muted">
              Sign in with your student or alumni account to view and edit your profile details.
            </p>
            <div className="card-actions-row">
              <Link to="/login" className="btn btn-primary">
                Go to Login
              </Link>
              <Link to="/register" className="btn btn-outline">
                Create Account
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const handleEnterEditMode = () => {
    setFormState(buildFormFromUser(currentUser, branchesList));
    setSkillsList(Array.isArray(currentUser.skills) ? currentUser.skills : []);
    setCertificates(
      Array.isArray(currentUser.certificates) ? currentUser.certificates : []
    );
    setExperiences(
      Array.isArray(currentUser.experiences) ? currentUser.experiences : []
    );
    setRemovedCertIds([]);
    setRemovedExpIds([]);
    setSkillInput('');
    setShowAddCert(false);
    setShowAddExp(false);
    setShowAvatarPicker(false);
    setSaveError('');
    setErrors({});
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setFormState(buildFormFromUser(currentUser, branchesList));
    setSkillsList(Array.isArray(currentUser.skills) ? currentUser.skills : []);
    setCertificates(
      Array.isArray(currentUser.certificates) ? currentUser.certificates : []
    );
    setExperiences(
      Array.isArray(currentUser.experiences) ? currentUser.experiences : []
    );
    setRemovedCertIds([]);
    setRemovedExpIds([]);
    setSkillInput('');
    setShowAddCert(false);
    setShowAddExp(false);
    setShowAvatarPicker(false);
    setSaveError('');
    setErrors({});
    setIsEditing(false);
  };

  const validateProfile = () => {
    const nextErrors = {};

    if (formState.name.trim().length < 2) {
      nextErrors.name = 'Enter your full name (at least 2 characters).';
    } else if (formState.name.trim().length > 150) {
      nextErrors.name = 'Full name must be at most 150 characters.';
    }

    if (!formState.branchCode) {
      nextErrors.branchCode = 'Select a valid branch.';
    }

    if (formState.usn.trim() && !/^[A-Za-z0-9]{5,20}$/.test(formState.usn.trim())) {
      nextErrors.usn =
        'Enter a valid USN (5-20 letters/digits without hyphens, e.g. 1IP22CS042).';
    }

    if (formState.bio.trim().length > 2000) {
      nextErrors.bio = 'Bio must be at most 2000 characters.';
    }

    const liErr = validateLinkedInUrl(formState.linkedinUrl);
    if (liErr) nextErrors.linkedinUrl = liErr;
    const ghErr = validateGitHubUrl(formState.githubUrl);
    if (ghErr) nextErrors.githubUrl = ghErr;
    const portErr = validatePortfolioUrl(formState.portfolioUrl);
    if (portErr) nextErrors.portfolioUrl = portErr;

    if (isAlumni) {
      if (!formState.jobRole.trim()) {
        nextErrors.jobRole = 'Job role is mandatory for alumni mentors.';
      }
      if (!formState.company.trim()) {
        nextErrors.company = 'Company is mandatory for alumni mentors.';
      }
      const gradNum = Number.parseInt(formState.graduationYear.trim(), 10);
      if (
        !formState.graduationYear.trim() ||
        !/^\d{4}$/.test(formState.graduationYear.trim()) ||
        gradNum < 1970 ||
        gradNum > 2100
      ) {
        nextErrors.graduationYear = 'Enter a valid 4-digit graduation year (1970-2100).';
      }
    } else {
      if (formState.graduationYear.trim()) {
        const gradNum = Number.parseInt(formState.graduationYear.trim(), 10);
        if (
          !/^\d{4}$/.test(formState.graduationYear.trim()) ||
          gradNum < 2000 ||
          gradNum > 2100
        ) {
          nextErrors.graduationYear = 'Enter a valid graduation year (2000-2100).';
        }
      }
      if (formState.lookingForTeam) {
        if (!formState.teammateDeadline) {
          nextErrors.teammateDeadline = 'Mention a deadline for your teammate search.';
        } else if (isDeadlineExpired(formState.teammateDeadline)) {
          nextErrors.teammateDeadline = 'Deadline must be today or a future date.';
        }
        if (
          formState.teammateVisibility === 'department' &&
          (!Array.isArray(formState.teammateDepartments) ||
            formState.teammateDepartments.length === 0)
        ) {
          nextErrors.teammateVisibility =
            'Select at least one department for department-specific visibility.';
        }
      }
    }

    return nextErrors;
  };

  const handleSaveProfile = async (event) => {
    event.preventDefault();
    if (isSaving) return;

    const validationErrors = validateProfile();
    setErrors(validationErrors);
    setSaveError('');

    const keys = Object.keys(validationErrors);
    if (keys.length > 0) {
      const firstKey = keys[0];
      refs[firstKey]?.current?.focus();
      showToast({
        type: 'error',
        title: 'Profile not saved',
        message: 'Correct the highlighted fields before saving changes.',
      });
      return;
    }

    const parsedInterests = formState.interestsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const parsedTopics = formState.mentorshipTopicsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const selectedBranch = branchesList.find((b) => b.code === formState.branchCode);
    const trimmedGradYear = formState.graduationYear.trim();
    const parsedGradYear = trimmedGradYear ? Number.parseInt(trimmedGradYear, 10) : null;

    setIsSaving(true);
    try {
      await updateCurrentUserProfile(
        {
          name: formState.name.trim(),
          avatar: sanitizeAvatarUrl(formState.avatar),
          jobRole: formState.jobRole.trim(),
          company: formState.company.trim(),
          location: formState.location.trim(),
          graduationYear: parsedGradYear,
          academicYear: !isAlumni ? formState.yearOrBatch.trim() : undefined,
          yearOrBatch: !isAlumni ? formState.yearOrBatch.trim() : undefined,
          usn: formState.usn.trim().toUpperCase(),
          branchCode: formState.branchCode,
          department: selectedBranch?.name || formState.department || formState.branchCode,
          githubUrl: normalizeHttpUrl(formState.githubUrl),
          linkedinUrl: normalizeHttpUrl(formState.linkedinUrl),
          portfolioUrl: normalizeHttpUrl(formState.portfolioUrl),
          skills: skillsList,
          interests: parsedInterests,
          mentorshipTopics: parsedTopics,
          lookingForTeam: Boolean(formState.lookingForTeam),
          preferredTrack: formState.preferredTrack.trim(),
          teammateDeadline: formState.lookingForTeam ? formState.teammateDeadline : '',
          teammateNote: formState.lookingForTeam ? formState.teammateNote.trim() : '',
          teammateVisibility: formState.lookingForTeam ? formState.teammateVisibility : 'public',
          teammateDepartments:
            formState.lookingForTeam && formState.teammateVisibility === 'department'
              ? formState.teammateDepartments
              : [],
          bio: formState.bio.trim(),
        },
        branchesList
      );

      if (isStudent) {
        let pendingDeletedCerts = [...removedCertIds];
        for (const certId of removedCertIds) {
          await deleteProfileCertificate(certId);
          pendingDeletedCerts = pendingDeletedCerts.filter((id) => id !== certId);
          setRemovedCertIds(pendingDeletedCerts);
        }

        let pendingDeletedExps = [...removedExpIds];
        for (const expId of removedExpIds) {
          await deleteProfileExperience(expId);
          pendingDeletedExps = pendingDeletedExps.filter((id) => id !== expId);
          setRemovedExpIds(pendingDeletedExps);
        }

        let updatedCerts = [...certificates];
        for (const cert of certificates) {
          if (!String(cert.id || '').startsWith('draft-')) continue;
          const created = await addProfileCertificate(cert);
          updatedCerts = updatedCerts.map((c) => (c.id === cert.id ? created : c));
          setCertificates(updatedCerts);
        }

        let updatedExps = [...experiences];
        for (const exp of experiences) {
          if (!String(exp.id || '').startsWith('draft-')) continue;
          const created = await addProfileExperience(exp);
          updatedExps = updatedExps.map((e) => (e.id === exp.id ? created : e));
          setExperiences(updatedExps);
        }

        await refreshCurrentUser();
      }

      setErrors({});
      setSaveError('');
      setShowAddCert(false);
      setShowAddExp(false);
      setShowAvatarPicker(false);
      setIsEditing(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast({
        type: 'success',
        title: 'Profile updated',
        message: 'Your changes have been saved to your profile.',
      });
    } catch (err) {
      const backendFieldMap = {
        fullName: 'name',
        branchCode: 'branchCode',
        graduationYear: 'graduationYear',
        jobRole: 'jobRole',
        company: 'company',
        usn: 'usn',
        bio: 'bio',
        linkedinUrl: 'linkedinUrl',
        githubUrl: 'githubUrl',
        portfolioUrl: 'portfolioUrl',
        teammateDeadline: 'teammateDeadline',
        teammateBranches: 'teammateVisibility',
      };
      const mappedFieldErrors = {};
      if (err?.fieldErrors && typeof err.fieldErrors === 'object') {
        for (const [k, msg] of Object.entries(err.fieldErrors)) {
          mappedFieldErrors[backendFieldMap[k] || k] = msg;
        }
      }
      if (Object.keys(mappedFieldErrors).length > 0) {
        setErrors(mappedFieldErrors);
      }
      const message = err?.message || 'Unable to save profile changes. Please try again.';
      setSaveError(message);
      showToast({
        type: 'error',
        title: 'Profile save failed',
        message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const openTeammateModal = () => {
    const active = isTeammateRequestActive(currentUser);
    const defaultCode = resolveBranchCode(
      currentUser?.branchCode || currentUser?.department || '',
      branchesList
    );
    setTeammateForm({
      domain: currentUser?.preferredTrack || '',
      note: active ? currentUser?.teammateNote || '' : '',
      deadline: active ? currentUser?.teammateDeadline || '' : '',
      visibility: active ? currentUser?.teammateVisibility || 'public' : 'public',
      departments:
        active && Array.isArray(currentUser?.teammateDepartments)
          ? resolveTeammateBranchCodes(currentUser.teammateDepartments, branchesList)
          : defaultCode
            ? [defaultCode]
            : [],
    });
    setTeammateError('');
    setIsTeammateModalOpen(true);
  };

  const handleSaveTeammateRequest = async (e) => {
    e.preventDefault();
    if (isTeammateSaving) return;

    if (!teammateForm.deadline) {
      setTeammateError('Please mention a deadline for your teammate search.');
      return;
    }
    if (isDeadlineExpired(teammateForm.deadline)) {
      setTeammateError('Deadline must be today or a future date.');
      return;
    }
    if (
      teammateForm.visibility === 'department' &&
      (!Array.isArray(teammateForm.departments) || teammateForm.departments.length === 0)
    ) {
      setTeammateError('Please select at least one department for department-specific visibility.');
      return;
    }

    setIsTeammateSaving(true);
    setTeammateError('');
    try {
      await updateCurrentUserProfile(
        {
          lookingForTeam: true,
          preferredTrack: teammateForm.domain.trim(),
          teammateNote: teammateForm.note.trim(),
          teammateDeadline: teammateForm.deadline,
          teammateVisibility: teammateForm.visibility || 'public',
          teammateDepartments:
            teammateForm.visibility === 'department'
              ? resolveTeammateBranchCodes(teammateForm.departments, branchesList)
              : [],
        },
        branchesList
      );
      setIsTeammateModalOpen(false);
      showToast({
        type: 'success',
        title: 'Teammate request posted',
        message: `Visible (${getVisibilityBadgeLabel(
          teammateForm.visibility,
          teammateForm.departments
        )}) until ${formatLastUpdated(teammateForm.deadline)}.`,
      });
    } catch (err) {
      const msg = err?.message || 'Unable to save teammate request.';
      setTeammateError(msg);
      showToast({ type: 'error', title: 'Save failed', message: msg });
    } finally {
      setIsTeammateSaving(false);
    }
  };

  const handleClearTeammateRequest = async () => {
    if (isTeammateSaving) return;
    setIsTeammateSaving(true);
    setTeammateError('');
    try {
      await updateCurrentUserProfile(
        {
          lookingForTeam: false,
          preferredTrack: '',
          teammateDeadline: '',
          teammateNote: '',
          teammateVisibility: 'public',
          teammateDepartments: [],
        },
        branchesList
      );
      setIsTeammateModalOpen(false);
      showToast({
        type: 'info',
        title: 'Teammate request removed',
        message: 'Your teammate search request is no longer visible.',
      });
    } catch (err) {
      const msg = err?.message || 'Unable to clear teammate request.';
      setTeammateError(msg);
      showToast({ type: 'error', title: 'Update failed', message: msg });
    } finally {
      setIsTeammateSaving(false);
    }
  };

  const handleAddCertificate = (e) => {
    e.preventDefault();
    if (!newCert.title.trim()) {
      showToast({ type: 'error', title: 'Missing title', message: 'Enter certificate title.' });
      return;
    }
    if (!newCert.issuer.trim()) {
      showToast({
        type: 'error',
        title: 'Missing issuer',
        message: 'Enter issuing organization.',
      });
      return;
    }
    if (newCert.issueDate.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(newCert.issueDate.trim())) {
      showToast({
        type: 'error',
        title: 'Invalid date',
        message: 'Issue date must be in YYYY-MM-DD format.',
      });
      return;
    }
    const createdCert = {
      id: `draft-cert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: newCert.title.trim(),
      issuer: newCert.issuer.trim(),
      url: newCert.url.trim(),
      credentialUrl: newCert.url.trim(),
      storagePath: newCert.storagePath || '',
      hasFile: Boolean(newCert.storagePath),
      fileName: newCert.fileName || '',
      mimeType: newCert.mimeType || '',
      sizeBytes: newCert.sizeBytes ?? null,
      issueDate: newCert.issueDate.trim(),
    };
    setCertificates((prev) => [...prev, createdCert]);
    setNewCert({
      title: '',
      issuer: '',
      url: '',
      issueDate: '',
      storagePath: '',
      fileName: '',
      mimeType: '',
      sizeBytes: null,
    });
    setCertUpload({ inProgress: false, progress: 0, error: '' });
    setShowAddCert(false);
  };

  const handleAvatarFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || avatarUpload.inProgress) return;
    const errMsg = validateClientFile(file, 'AVATAR');
    if (errMsg) {
      setAvatarUpload({ inProgress: false, progress: 0, error: errMsg });
      showToast({ type: 'error', title: 'Invalid profile image', message: errMsg });
      return;
    }
    setAvatarUpload({ inProgress: true, progress: 0, error: '' });
    try {
      const result = await uploadProfileAvatar(file, {
        onProgress: (pct) => setAvatarUpload((prev) => ({ ...prev, progress: pct })),
      });
      if (result?.avatarUrl) {
        setFormState((prev) => ({ ...prev, avatar: result.avatarUrl }));
        await refreshCurrentUser();
      }
      setAvatarUpload({ inProgress: false, progress: 100, error: '' });
      showToast({ type: 'success', title: 'Profile photo updated', message: 'Your new avatar is live.' });
    } catch (err) {
      const msg = err?.message || 'Unable to upload profile photo.';
      setAvatarUpload({ inProgress: false, progress: 0, error: msg });
      showToast({ type: 'error', title: 'Avatar upload failed', message: msg });
    }
  };

  const handleResumeFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || resumeUpload.inProgress || !currentUser?.id) return;
    const errMsg = validateClientFile(file, 'RESUME');
    if (errMsg) {
      setResumeUpload({ inProgress: false, progress: 0, error: errMsg });
      showToast({ type: 'error', title: 'Invalid resume file', message: errMsg });
      return;
    }
    setResumeUpload({ inProgress: true, progress: 0, error: '' });
    try {
      await uploadStudentResume(currentUser.id, file, {
        onProgress: (pct) => setResumeUpload((prev) => ({ ...prev, progress: pct })),
      });
      setResumeUpload({ inProgress: false, progress: 100, error: '' });
      showToast({ type: 'success', title: 'Resume uploaded', message: `${file.name} saved privately.` });
    } catch (err) {
      const msg = err?.message || 'Unable to upload resume.';
      setResumeUpload({ inProgress: false, progress: 0, error: msg });
      showToast({ type: 'error', title: 'Resume upload failed', message: msg });
    }
  };

  const handleViewOwnResume = async () => {
    if (!currentUser?.id) return;
    try {
      await openFreshSignedDownload(() => getStudentResumeDownloadUrl(currentUser.id));
    } catch (err) {
      showToast({ type: 'error', title: 'Unable to open resume', message: err?.message || 'Please try again.' });
    }
  };

  const handleDeleteOwnResume = async () => {
    if (!currentUser?.id || resumeUpload.inProgress) return;
    setResumeUpload({ inProgress: true, progress: 0, error: '' });
    try {
      await deleteStudentResume(currentUser.id);
      setResumeUpload({ inProgress: false, progress: 0, error: '' });
      showToast({ type: 'info', title: 'Resume deleted', message: 'Your resume PDF was removed.' });
    } catch (err) {
      const msg = err?.message || 'Unable to delete resume.';
      setResumeUpload({ inProgress: false, progress: 0, error: msg });
      showToast({ type: 'error', title: 'Delete failed', message: msg });
    }
  };

  const handleToggleResumeSharing = async (event) => {
    if (!isStudent || resumeSharingState.inProgress) return;
    const nextValue = Boolean(event.target.checked);
    setResumeSharingState({ inProgress: true, error: '' });
    try {
      await updateStudentResumeSharing(nextValue);
      setResumeSharingState({ inProgress: false, error: '' });
      showToast({
        type: 'success',
        title: nextValue ? 'Resume sharing enabled' : 'Resume sharing disabled',
        message: nextValue
          ? 'Approved Alumni can now view and download your resume.'
          : 'Your resume is now private to you and Administrators.',
      });
    } catch (err) {
      const msg = err?.message || 'Unable to update resume sharing preference.';
      setResumeSharingState({ inProgress: false, error: msg });
      showToast({ type: 'error', title: 'Update failed', message: msg });
    }
  };

  const handleCertFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || certUpload.inProgress) return;
    const errMsg = validateClientFile(file, 'CERTIFICATE');
    if (errMsg) {
      setCertUpload({ inProgress: false, progress: 0, error: errMsg });
      showToast({ type: 'error', title: 'Invalid certificate file', message: errMsg });
      return;
    }
    setCertUpload({ inProgress: true, progress: 0, error: '' });
    try {
      const uploaded = await uploadStorageFile('CERTIFICATE', file, {
        onProgress: (pct) => setCertUpload((prev) => ({ ...prev, progress: pct })),
      });
      setNewCert((prev) => ({
        ...prev,
        storagePath: uploaded.storagePath,
        fileName: uploaded.originalFileName || file.name,
        mimeType: uploaded.mimeType || file.type,
        sizeBytes: uploaded.sizeBytes ?? file.size,
      }));
      setCertUpload({ inProgress: false, progress: 100, error: '' });
      showToast({ type: 'success', title: 'Certificate file attached', message: 'Click Add to Draft and Save Profile to persist.' });
    } catch (err) {
      const msg = err?.message || 'Unable to upload certificate file.';
      setCertUpload({ inProgress: false, progress: 0, error: msg });
      showToast({ type: 'error', title: 'Certificate upload failed', message: msg });
    }
  };

  const handleViewCertificateFile = async (certId) => {
    if (!currentUser?.id || !certId) return;
    try {
      await openFreshSignedDownload(() => getCertificateDownloadUrl(currentUser.id, certId));
    } catch (err) {
      showToast({ type: 'error', title: 'Unable to open certificate', message: err?.message || 'Please try again.' });
    }
  };

  const handleRemoveCertificate = (certId) => {
    if (certId && !String(certId).startsWith('draft-')) {
      setRemovedCertIds((prev) => (prev.includes(certId) ? prev : [...prev, certId]));
    }
    setCertificates((prev) => prev.filter((c) => c.id !== certId));
  };

  const handleAddExperience = (e) => {
    e.preventDefault();
    if (!newExp.role.trim() || !newExp.company.trim()) {
      showToast({ type: 'error', title: 'Missing fields', message: 'Enter role and company.' });
      return;
    }
    const createdExp = {
      id: `draft-exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: newExp.role.trim(),
      roleTitle: newExp.role.trim(),
      company: newExp.company.trim(),
      duration: newExp.duration.trim(),
      durationLabel: newExp.duration.trim(),
      description: newExp.description.trim(),
    };
    setExperiences((prev) => [...prev, createdExp]);
    setNewExp({ role: '', company: '', duration: '', description: '' });
    setShowAddExp(false);
  };

  const handleRemoveExperience = (expId) => {
    if (expId && !String(expId).startsWith('draft-')) {
      setRemovedExpIds((prev) => (prev.includes(expId) ? prev : [...prev, expId]));
    }
    setExperiences((prev) => prev.filter((e) => e.id !== expId));
  };

  const handleAddSkill = (skill) => {
    const trimmed = (skill || '').trim();
    if (!trimmed) return;
    if (skillsList.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      showToast({
        type: 'info',
        title: 'Skill already added',
        message: `"${trimmed}" is already added.`,
      });
      return;
    }
    setSkillsList((prev) => [...prev, trimmed]);
  };

  const handleRemoveSkill = (skillToRemove) => {
    setSkillsList((prev) => prev.filter((s) => s.toLowerCase() !== skillToRemove.toLowerCase()));
  };

  const handleSkillKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (skillInput.trim()) {
        handleAddSkill(skillInput.trim());
        setSkillInput('');
      }
    }
  };

  const handlePostPhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const errMsg = validateClientFile(file, 'FEED_IMAGE');
    if (errMsg) {
      showToast({ type: 'error', title: 'Invalid image', message: errMsg });
      return;
    }
    try {
      const res = await uploadStorageFile('FEED_IMAGE', file);
      setAlumniPostForm((prev) => ({
        ...prev,
        photoUrl: res.url,
        photoAttachments: [
          ...(Array.isArray(prev.photoAttachments) ? prev.photoAttachments : []),
          {
            url: res.url,
            storagePath: res.storagePath,
            fileName: res.originalFileName || file.name,
            mimeType: res.mimeType || file.type,
            sizeBytes: res.sizeBytes ?? file.size,
          },
        ],
      }));
    } catch (err) {
      showToast({ type: 'error', title: 'Image upload failed', message: err?.message || 'Unable to upload image.' });
    }
  };

  const handlePostVideoUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const errMsg = validateClientFile(file, 'VIDEO');
    if (errMsg) {
      showToast({ type: 'error', title: 'Invalid video', message: errMsg });
      return;
    }
    try {
      const res = await uploadStorageFile('VIDEO', file);
      setAlumniPostForm((prev) => ({
        ...prev,
        videoUrl: res.url,
        videoAttachment: {
          url: res.url,
          storagePath: res.storagePath,
          fileName: res.originalFileName || file.name,
          mimeType: res.mimeType || file.type,
          sizeBytes: res.sizeBytes ?? file.size,
        },
      }));
    } catch (err) {
      showToast({ type: 'error', title: 'Video upload failed', message: err?.message || 'Unable to upload video.' });
    }
  };

  const handlePostFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const sizeStr =
      file.size > 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.round(file.size / 1024)} KB`;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setAlumniPostForm((prev) => ({
        ...prev,
        fileAttachment: {
          name: file.name,
          size: sizeStr,
          url: ev.target?.result,
        },
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleOpenEditAlumniPost = (post) => {
    setEditingAlumniPostId(post.id);
    setAlumniPostForm({
      title: post.title || '',
      category: post.category || 'Mentorship',
      tags: Array.isArray(post.tags) ? post.tags : [],
      content: post.content || '',
      linkUrl: post.linkUrl || '',
      schedule: post.schedule || '',
      photoUrl: post.photoUrl || '',
      videoUrl: post.videoUrl || '',
      fileAttachment: post.fileAttachment || null,
      isPinned: Boolean(post.isPinned),
    });
    setIsAlumniPostOpen(true);
  };

  const handlePublishAlumniPost = async (e) => {
    e.preventDefault();
    if (!alumniPostForm.title.trim() || !alumniPostForm.content.trim()) {
      showToast({
        type: 'error',
        title: 'Incomplete Post',
        message: 'Please provide both title and content for your announcement.',
      });
      return;
    }
    const payload = {
      title: alumniPostForm.title,
      category: alumniPostForm.tags[0] || alumniPostForm.category || 'Alumni Post',
      tags: alumniPostForm.tags,
      content: alumniPostForm.content,
      linkUrl: alumniPostForm.linkUrl,
      schedule: alumniPostForm.schedule,
      photoUrl: alumniPostForm.photoUrl,
      videoUrl: alumniPostForm.videoUrl,
      fileAttachment: alumniPostForm.fileAttachment,
      isPinned: Boolean(alumniPostForm.isPinned),
    };
    try {
      if (editingAlumniPostId) {
        await feedService.updatePost(editingAlumniPostId, payload);
        showToast({
          type: 'success',
          title: 'Post Updated',
          message: 'Your alumni post changes are now live on the Campus Feed.',
        });
      } else {
        await feedService.createAlumniPost(payload);
        showToast({
          type: 'success',
          title: 'Post Published!',
          message: 'Your alumni broadcast post is now live on the Campus Feed.',
        });
      }
      await refreshMyAlumniPosts();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Unable to save post',
        message: err?.message || 'Please try again.',
      });
      return;
    }
    setEditingAlumniPostId(null);
    setAlumniPostForm({
      title: '',
      category: 'Mentorship',
      tags: [],
      content: '',
      linkUrl: '',
      schedule: '',
      photoUrl: '',
      videoUrl: '',
      fileAttachment: null,
      isPinned: false,
    });
    setIsAlumniPostOpen(false);
  };

  const errorEntries = Object.entries(errors);
  const displayAvatar =
    currentUser.avatar || (isAlumni ? '/images/avatar-1.webp' : '/images/avatar-5.webp');
  const displayYearOrBatch =
    currentUser.yearOrBatch ||
    currentUser.year ||
    (currentUser.graduationYear ? `Class of ${currentUser.graduationYear}` : currentUser.roleLabel);
  const displaySkills = Array.isArray(currentUser.skills) ? currentUser.skills : [];
  const displayInterests = Array.isArray(currentUser.interests) ? currentUser.interests : [];
  const displayTopics = Array.isArray(currentUser.mentorshipTopics)
    ? currentUser.mentorshipTopics
    : [];
  const displayCerts = Array.isArray(currentUser.certificates) ? currentUser.certificates : [];
  const displayExps = Array.isArray(currentUser.experiences) ? currentUser.experiences : [];

  return (
    <section className="page-section">
      <PageMeta
        title="My Profile"
        description="View and edit your Vistara campus profile, personal details, skills, and links."
      />
      <div className="container profile-detail-container">
        <h1 className="sr-only">My Profile</h1>

        <div className="profile-toolbar no-print">
          {isEditing ? (
            <>
              <h2 className="profile-subcard-title">Edit Profile</h2>
              <div className="profile-toolbar-actions">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={handleCancelEdit}
                  disabled={isSaving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="my-profile-form"
                  className="btn btn-primary btn-sm"
                  disabled={isSaving}
                >
                  {isSaving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </>
          ) : (
            <div className="profile-toolbar-actions">
              {isAlumni ? (
                <button
                  type="button"
                  className="btn btn-outline btn-sm btn-alumni-post"
                  onClick={() => setIsAlumniPostOpen(true)}
                  aria-label="Create alumni broadcast post"
                >
                  + Post
                </button>
              ) : isStudent ? (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={openTeammateModal}
                >
                  {isTeammateRequestActive(currentUser)
                    ? 'Update Teammate Search'
                    : '+ Ask for Teammates'}
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleEnterEditMode}
              >
                Edit Profile
              </button>
            </div>
          )}
        </div>

        <article className="card profile-panel">
          {!isEditing ? (
            <>
              {/* VIEW MODE */}
              <header className="profile-hero-header">
                <img
                  src={displayAvatar}
                  alt={`${currentUser.name} profile portrait`}
                  width="96"
                  height="96"
                  className="profile-detail-avatar"
                  onError={(e) => {
                    e.currentTarget.src =
                      'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&h=256&q=80';
                  }}
                />
                <div className="profile-hero-info">
                  <div className="detail-badges-row">
                    <span className="tag">{currentUser.roleLabel}</span>
                    {displayYearOrBatch && <span className="tag">{displayYearOrBatch}</span>}
                    {isAlumni && (
                      <AlumniVerificationBadge record={currentUser} showNonApproved />
                    )}
                  </div>
                  <h2 className="profile-detail-name">{currentUser.name}</h2>
                  <p className="profile-detail-sub">
                    {isAlumni
                      ? [
                          currentUser.jobRole && currentUser.company
                            ? `${currentUser.jobRole} at ${currentUser.company}`
                            : currentUser.jobRole || currentUser.company,
                          currentUser.location,
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : currentUser.department}
                  </p>
                  {isAlumni && currentUser.department && (
                    <p className="profile-batch">{currentUser.department}</p>
                  )}
                </div>
              </header>

              {isAlumni && alumniVerificationStatus !== ALUMNI_VERIFICATION_STATUS.APPROVED && (
                <div
                  className={
                    alumniVerificationStatus === ALUMNI_VERIFICATION_STATUS.REJECTED
                      ? 'error-summary'
                      : 'utm-notice'
                  }
                  role="status"
                >
                  {alumniVerificationStatus === ALUMNI_VERIFICATION_STATUS.REJECTED ? (
                    <>
                      <h3>Alumni Verification Rejected</h3>
                      <p style={{ margin: 0 }}>
                        Your alumni verification application was marked{' '}
                        <strong>REJECTED</strong>
                        {currentUser?.verificationNote || currentUser?.verificationReason
                          ? `: ${currentUser.verificationNote || currentUser.verificationReason}`
                          : ' by an administrator.'}
                      </p>
                    </>
                  ) : (
                    <>
                      <strong>Verification Pending:</strong> Your alumni profile is awaiting
                      administrator approval before displaying the Verified Alumni badge.
                    </>
                  )}
                </div>
              )}

              {currentUser.bio && (
                <section aria-labelledby="view-bio-heading">
                  <h3 id="view-bio-heading" className="section-subheading">
                    Overview
                  </h3>
                  <p className="card-muted">{currentUser.bio}</p>
                </section>
              )}

              <section aria-labelledby="view-details-heading">
                <h3 id="view-details-heading" className="section-subheading">
                  Personal &amp; Academic Details
                </h3>
                <div className="profile-info-grid">
                  {currentUser.email && (
                    <div className="profile-info-item">
                      <span className="profile-info-label">University Email</span>
                      <div className="profile-info-value-row">
                        <a
                          href={`mailto:${currentUser.email}`}
                          className="profile-info-value"
                        >
                          {currentUser.email}
                        </a>
                        <CopyButton text={currentUser.email} label="Copy email address" />
                      </div>
                    </div>
                  )}
                  {currentUser.usn && (
                    <div className="profile-info-item">
                      <span className="profile-info-label">USN</span>
                      <span className="profile-info-value">{currentUser.usn}</span>
                    </div>
                  )}
                  {currentUser.department && (
                    <div className="profile-info-item">
                      <span className="profile-info-label">Branch / Department</span>
                      <span className="profile-info-value">{currentUser.department}</span>
                    </div>
                  )}
                  {displayYearOrBatch && (
                    <div className="profile-info-item">
                      <span className="profile-info-label">
                        {isAlumni ? 'Graduating Batch' : 'Academic Year'}
                      </span>
                      <span className="profile-info-value">{displayYearOrBatch}</span>
                    </div>
                  )}
                  {isAlumni && currentUser.location && (
                    <div className="profile-info-item">
                      <span className="profile-info-label">Location</span>
                      <span className="profile-info-value">{currentUser.location}</span>
                    </div>
                  )}
                </div>
              </section>

              <section aria-labelledby="view-skills-heading">
                <h3 id="view-skills-heading" className="section-subheading">
                  Skills &amp; Focus Areas
                </h3>
                {displaySkills.length > 0 ? (
                  <div className="tag-list skill-pills-display">
                    {displaySkills.map((skill) => (
                      <span key={skill} className="skill-dark-pill">
                        <span className="skill-pill-text">{skill}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="empty-subtext">
                    No skills listed yet. Click &ldquo;Edit Profile&rdquo; to add your skills.
                  </p>
                )}
              </section>

              {!isAlumni && displayInterests.length > 0 && (
                <section aria-labelledby="view-interests-heading">
                  <h3 id="view-interests-heading" className="section-subheading">
                    Research &amp; Project Interests
                  </h3>
                  <ul className="detail-list">
                    {displayInterests.map((interest) => (
                      <li key={interest}>{interest}</li>
                    ))}
                  </ul>
                </section>
              )}

              {isAlumni && displayTopics.length > 0 && (
                <section aria-labelledby="view-topics-heading">
                  <h3 id="view-topics-heading" className="section-subheading">
                    Mentorship Topics
                  </h3>
                  <ul className="detail-list">
                    {displayTopics.map((topic) => (
                      <li key={topic}>{topic}</li>
                    ))}
                  </ul>
                </section>
              )}

              {!isAlumni && isTeammateRequestActive(currentUser) && (
                <section aria-labelledby="view-hackathon-status-heading">
                  <h3 id="view-hackathon-status-heading" className="section-subheading">
                    Looking for Teammates
                  </h3>
                  <div className="hackathon-status-card">
                    <div className="status-info">
                      <div className="tag-list">
                        <span className="tag badge-success">
                          🟢 Looking for Teammates
                        </span>
                        <span className="tag">
                          {getVisibilityBadgeLabel(
                            currentUser.teammateVisibility,
                            currentUser.teammateDepartments
                          )}
                        </span>
                      </div>
                      <p>
                        Domain:{' '}
                        <strong>{currentUser.preferredTrack || 'Campus Sustainability'}</strong>
                      </p>
                      {currentUser.teammateNote && (
                        <p className="card-muted">{currentUser.teammateNote}</p>
                      )}
                      <p>
                        <strong>Deadline:</strong>{' '}
                        {formatLastUpdated(currentUser.teammateDeadline)}
                      </p>
                    </div>
                  </div>
                </section>
              )}

              {!isAlumni && (
                <section aria-labelledby="view-certs-heading">
                  <h3 id="view-certs-heading" className="section-subheading">
                    Certificates &amp; Verified Credentials ({displayCerts.length})
                  </h3>
                  {displayCerts.length === 0 ? (
                    <p className="empty-subtext">
                      No certificates added yet. Click &ldquo;Edit Profile&rdquo; to add
                      credentials.
                    </p>
                  ) : (
                    <div className="profile-cert-grid">
                      {displayCerts.map((cert) => (
                        <div key={cert.id} className="profile-cert-card">
                          <div className="profile-cert-header">
                            <div className="profile-cert-badge" aria-hidden="true">
                              🏅
                            </div>
                            <div>
                              <h4 className="profile-cert-title">{cert.title}</h4>
                              <p className="profile-cert-issuer">
                                {cert.issuer} {cert.issueDate && `· ${cert.issueDate}`}
                              </p>
                            </div>
                          </div>
                          {cert.url && (
                            <div className="profile-cert-link-box">
                              <a
                                href={cert.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="profile-cert-link"
                              >
                                Verify Credential ↗
                              </a>
                              <CopyButton text={cert.url} label="Copy Credential URL" />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {!isAlumni && (
                <section aria-labelledby="view-exp-heading">
                  <h3 id="view-exp-heading" className="section-subheading">
                    Experience &amp; Internships ({displayExps.length})
                  </h3>
                  {displayExps.length === 0 ? (
                    <p className="empty-subtext">
                      No experience listed yet. Click &ldquo;Edit Profile&rdquo; to add
                      internships or roles.
                    </p>
                  ) : (
                    <div className="profile-exp-timeline">
                      {displayExps.map((exp) => (
                        <div key={exp.id} className="profile-exp-card">
                          <div className="profile-exp-header">
                            <div>
                              <h4 className="profile-exp-role">{exp.role}</h4>
                              <p className="profile-exp-company">
                                <strong>{exp.company}</strong>
                              </p>
                            </div>
                            <span className="tag profile-exp-duration">{exp.duration}</span>
                          </div>
                          {exp.description && <p className="profile-exp-desc">{exp.description}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {isAlumni && (
                <div className="profile-edit-subcard alumni-posts-subcard">
                  <div className="profile-subcard-header">
                    <div>
                      <h3 className="profile-subcard-title">
                        My Published Alumni Posts ({myAlumniPosts.length})
                      </h3>
                      <p className="card-muted">
                        Broadcast session invites, AMA dates, job referrals, or career guidance to
                        students.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm btn-alumni-post"
                      onClick={() => {
                        setEditingAlumniPostId(null);
                        setAlumniPostForm({
                          title: '',
                          category: 'Mentorship',
                          tags: [],
                          content: '',
                          linkUrl: '',
                          schedule: '',
                          photoUrl: '',
                          videoUrl: '',
                          fileAttachment: null,
                          isPinned: false,
                        });
                        setIsAlumniPostOpen(true);
                      }}
                    >
                      + Post
                    </button>
                  </div>

                  {alumniPostsError ? (
                    <div className="card-muted" role="alert">
                      <p>{alumniPostsError}</p>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={refreshMyAlumniPosts}
                      >
                        Retry
                      </button>
                    </div>
                  ) : myAlumniPosts.length === 0 ? (
                    <p className="empty-subtext">
                      You haven&apos;t published any alumni posts yet. Click &quot;+ Post&quot; to
                      share guidance or an AMA on the Campus Live Feed.
                    </p>
                  ) : (
                    <div className="alumni-posts-list">
                      {myAlumniPosts.map((post) => (
                        <div key={post.id} className="alumni-profile-post-card">
                          <div className="post-header-line">
                            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
                              <span className="tag">{post.category}</span>
                              {post.isPinned && <span className="tag feed-pin-pill">📌 Pinned</span>}
                            </div>
                            <span className="card-muted">{post.createdAt}</span>
                          </div>
                          <h4 className="post-title">{post.title}</h4>
                          <p className="post-content">{post.content}</p>
                          <PostHashtags tags={post.tags} />
                          {post.photoUrl && (
                            <div className="post-media-photo-wrap">
                              <img
                                src={post.photoUrl}
                                alt="Post attachment"
                                className="post-media-photo"
                                loading="lazy"
                              />
                            </div>
                          )}
                          {post.videoUrl && (
                            <div className="post-media-video-wrap">
                              <video
                                src={post.videoUrl}
                                controls
                                className="post-media-video"
                                preload="metadata"
                              />
                            </div>
                          )}
                          {post.fileAttachment && (
                            <div className="post-file-attachment-card">
                              <div className="file-info">
                                <span className="file-icon" aria-hidden="true">
                                  📄
                                </span>
                                <div>
                                  <span className="file-name">{post.fileAttachment.name}</span>
                                  {post.fileAttachment.size && (
                                    <span className="file-size">
                                      {' '}
                                      ({post.fileAttachment.size})
                                    </span>
                                  )}
                                </div>
                              </div>
                              {post.fileAttachment.url && (
                                <a
                                  href={post.fileAttachment.url}
                                  download={post.fileAttachment.name}
                                  className="btn btn-outline btn-sm file-download-btn"
                                >
                                  Download File 📥
                                </a>
                              )}
                            </div>
                          )}
                          {post.schedule && (
                            <div className="post-schedule-badge">🗓️ {post.schedule}</div>
                          )}
                          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginTop: '0.6rem', marginBottom: '0.4rem' }}>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={async () => {
                                try {
                                  const updated = await feedService.togglePin(post.id);
                                  await refreshMyAlumniPosts();
                                showToast({
                                  type: 'success',
                                  title: updated.pinned ? 'Post Pinned' : 'Post Unpinned',
                                  message: updated.pinned
                                    ? `"${post.title}" pinned on the feed.`
                                    : `"${post.title}" unpinned.`,
                                });
                                } catch (err) {
                                  showToast({
                                    type: 'error',
                                    title: 'Unable to update pin',
                                    message: err?.message || 'Please try again.',
                                  });
                                }
                              }}
                            >
                              {post.isPinned ? 'Unpin' : '📌 Pin'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => handleOpenEditAlumniPost(post)}
                            >
                              Edit
                            </button>
                            {confirmDeletePostId === post.id ? (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={async () => {
                                    try {
                                      await feedService.deletePost(post.id);
                                      await refreshMyAlumniPosts();
                                    setConfirmDeletePostId(null);
                                    showToast({
                                      type: 'info',
                                      title: 'Post Deleted',
                                      message: `Removed "${post.title}".`,
                                    });
                                    } catch (err) {
                                      showToast({
                                        type: 'error',
                                        title: 'Unable to delete post',
                                        message: err?.message || 'Please try again.',
                                      });
                                    }
                                  }}
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  onClick={() => setConfirmDeletePostId(null)}
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => setConfirmDeletePostId(post.id)}
                              >
                                Delete
                              </button>
                            )}
                          </div>
                          <AlumniPostInteractions
                            post={post}
                            onChange={refreshMyAlumniPosts}
                            extraActions={
                              post.linkUrl ? (
                                <a
                                  href={post.linkUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="btn btn-outline btn-sm"
                                >
                                  Open Resource Link ↗
                                </a>
                              ) : null
                            }
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <ProfessionalLinksSection
                profile={currentUser}
                isOwner={true}
                allowEdit={false}
                showResume={isStudent}
                isLoading={isLoadingLinks}
              />
            </>
          ) : (
            /* EDIT MODE */
            <form
              id="my-profile-form"
              className="form-stack no-print"
              onSubmit={handleSaveProfile}
              noValidate
            >
              {saveError && (
                <div className="error-summary" role="alert">
                  <h3>Unable to save profile</h3>
                  <p style={{ margin: 0 }}>{saveError}</p>
                </div>
              )}

              {errorEntries.length > 0 && (
                <div className="error-summary" role="alert">
                  <h3>Please fix {errorEntries.length} error(s):</h3>
                  <ul>
                    {errorEntries.map(([field, msg]) => (
                      <li key={field}>{msg}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Profile Photo */}
              <div className="profile-photo-editor-card">
                <div className="profile-photo-preview-wrap">
                  <img
                    src={formState.avatar}
                    alt={`${formState.name || 'User'} profile portrait`}
                    className="profile-photo-avatar-lg"
                    onError={(e) => {
                      e.currentTarget.src =
                        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&h=256&q=80';
                    }}
                  />
                  <div className="profile-photo-meta">
                    <h3 className="profile-photo-title">Profile Picture</h3>
                    <p className="card-muted">
                      Upload a custom profile photo ({STORAGE_LIMITS.AVATAR.description}) or choose a preset avatar.
                    </p>
                    <div className="profile-photo-actions">
                      <label className={`btn btn-outline btn-sm ${avatarUpload.inProgress ? 'is-disabled' : ''}`}>
                        <span>
                          {avatarUpload.inProgress
                            ? `Uploading… ${avatarUpload.progress}%`
                            : '📷 Upload Photo'}
                        </span>
                        <input
                          type="file"
                          accept={STORAGE_LIMITS.AVATAR.accept}
                          className="sr-only"
                          disabled={avatarUpload.inProgress}
                          onChange={handleAvatarFileChange}
                        />
                      </label>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setShowAvatarPicker(!showAvatarPicker)}
                      >
                        {showAvatarPicker ? 'Hide Presets' : 'Choose Preset Avatar'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() =>
                          setFormState((prev) => ({
                            ...prev,
                            avatar: isAlumni ? AVATAR_PRESETS[1] : AVATAR_PRESETS[0],
                          }))
                        }
                      >
                        Reset Default
                      </button>
                    </div>
                  </div>
                </div>

                {showAvatarPicker && (
                  <div className="avatar-presets-grid">
                    <p className="avatar-presets-label">Click an avatar preset to apply:</p>
                    <div className="avatar-presets-list">
                      {AVATAR_PRESETS.map((preset, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className={`avatar-preset-btn ${
                            formState.avatar === preset ? 'selected' : ''
                          }`}
                          onClick={() => setFormState({ ...formState, avatar: preset })}
                          aria-label={`Select avatar preset ${idx + 1}`}
                        >
                          <img src={preset} alt="" width="48" height="48" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {isAlumni && (
                <div className="two-col-grid">
                  <div className="form-field">
                    <label htmlFor="prof-role" className="form-label">
                      Job Role <span className="field-required">*</span>
                    </label>
                    <input
                      ref={refs.jobRole}
                      id="prof-role"
                      type="text"
                      className={`form-input ${errors.jobRole ? 'input-invalid' : ''}`}
                      value={formState.jobRole}
                      onChange={(e) => setFormState({ ...formState, jobRole: e.target.value })}
                      aria-invalid={Boolean(errors.jobRole)}
                      aria-describedby={errors.jobRole ? 'prof-role-err' : undefined}
                      placeholder="e.g. Senior Backend Engineer"
                      required
                    />
                    {errors.jobRole && (
                      <span id="prof-role-err" className="field-error">
                        {errors.jobRole}
                      </span>
                    )}
                  </div>

                  <div className="form-field">
                    <label htmlFor="prof-company" className="form-label">
                      Company / Organization <span className="field-required">*</span>
                    </label>
                    <input
                      ref={refs.company}
                      id="prof-company"
                      type="text"
                      className={`form-input ${errors.company ? 'input-invalid' : ''}`}
                      value={formState.company}
                      onChange={(e) => setFormState({ ...formState, company: e.target.value })}
                      aria-invalid={Boolean(errors.company)}
                      aria-describedby={errors.company ? 'prof-company-err' : undefined}
                      placeholder="e.g. Razorpay, Qualcomm, Atlassian"
                      required
                    />
                    {errors.company && (
                      <span id="prof-company-err" className="field-error">
                        {errors.company}
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className="two-col-grid">
                <div className="form-field">
                  <label htmlFor="prof-name" className="form-label">
                    Full Name <span className="field-required">*</span>
                  </label>
                  <input
                    ref={refs.name}
                    id="prof-name"
                    type="text"
                    className={`form-input ${errors.name ? 'input-invalid' : ''}`}
                    value={formState.name}
                    onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                    aria-invalid={Boolean(errors.name)}
                    aria-describedby={errors.name ? 'prof-name-err' : undefined}
                  />
                  {errors.name && (
                    <span id="prof-name-err" className="field-error">
                      {errors.name}
                    </span>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="prof-email" className="form-label">
                    University Email
                  </label>
                  <input
                    ref={refs.email}
                    id="prof-email"
                    type="email"
                    className="form-input"
                    value={formState.email}
                    disabled
                    readOnly
                    aria-readonly="true"
                    aria-describedby="prof-email-help"
                  />
                  <span id="prof-email-help" className="card-muted" style={{ fontSize: '0.8rem' }}>
                    Linked to your authentication account and cannot be changed here.
                  </span>
                </div>
              </div>

              <div className="two-col-grid">
                <div className="form-field">
                  <label htmlFor="prof-usn" className="form-label">
                    USN <span className="field-optional">(Optional)</span>
                  </label>
                  <input
                    ref={refs.usn}
                    id="prof-usn"
                    type="text"
                    className={`form-input ${errors.usn ? 'input-invalid' : ''}`}
                    value={formState.usn}
                    onChange={(e) => setFormState({ ...formState, usn: e.target.value })}
                    aria-invalid={Boolean(errors.usn)}
                    aria-describedby={errors.usn ? 'prof-usn-err' : undefined}
                    placeholder="e.g. 1IP22CS042"
                  />
                  {errors.usn && (
                    <span id="prof-usn-err" className="field-error">
                      {errors.usn}
                    </span>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="prof-dept" className="form-label">
                    Branch / Department ({branchesList.length} Branches){' '}
                    <span className="field-required">*</span>
                  </label>
                  <select
                    ref={refs.branchCode}
                    id="prof-dept"
                    className={`form-select ${errors.branchCode ? 'input-invalid' : ''}`}
                    value={formState.branchCode}
                    disabled={branchesLoading && branchesList.length === 0}
                    aria-invalid={Boolean(errors.branchCode)}
                    aria-describedby={errors.branchCode ? 'prof-dept-err' : undefined}
                    onChange={(e) => {
                      const code = e.target.value;
                      const found = branchesList.find((b) => b.code === code);
                      setFormState({
                        ...formState,
                        branchCode: code,
                        department: found?.name || code,
                      });
                    }}
                  >
                    <option value="">Select your branch</option>
                    {branchesList.map((branch) => (
                      <option key={branch.code} value={branch.code}>
                        {branch.label || `${branch.code} — ${branch.name}`}
                      </option>
                    ))}
                    {formState.branchCode &&
                      !branchesList.some((b) => b.code === formState.branchCode) && (
                        <option value={formState.branchCode}>{formState.branchCode}</option>
                      )}
                  </select>
                  {branchesError && (
                    <span className="card-muted" style={{ fontSize: '0.8rem' }}>
                      {branchesError}
                    </span>
                  )}
                  {errors.branchCode && (
                    <span id="prof-dept-err" className="field-error">
                      {errors.branchCode}
                    </span>
                  )}
                </div>
              </div>

              {isAlumni ? (
                <div className="two-col-grid">
                  <div className="form-field">
                    <label htmlFor="prof-location" className="form-label">
                      Location <span className="field-optional">(Optional)</span>
                    </label>
                    <input
                      id="prof-location"
                      type="text"
                      className="form-input"
                      placeholder="e.g. Bengaluru, Karnataka"
                      value={formState.location}
                      onChange={(e) => setFormState({ ...formState, location: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="prof-grad-year" className="form-label">
                      Graduation Year <span className="field-required">*</span>
                    </label>
                    <input
                      ref={refs.graduationYear}
                      id="prof-grad-year"
                      type="text"
                      inputMode="numeric"
                      className={`form-input ${errors.graduationYear ? 'input-invalid' : ''}`}
                      placeholder="e.g. 2020"
                      value={formState.graduationYear}
                      onChange={(e) =>
                        setFormState({ ...formState, graduationYear: e.target.value })
                      }
                      aria-invalid={Boolean(errors.graduationYear)}
                      aria-describedby={errors.graduationYear ? 'prof-grad-year-err' : undefined}
                      required
                    />
                    {errors.graduationYear && (
                      <span id="prof-grad-year-err" className="field-error">
                        {errors.graduationYear}
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="two-col-grid">
                  <div className="form-field">
                    <label htmlFor="prof-year" className="form-label">
                      Academic Year
                    </label>
                    <select
                      id="prof-year"
                      className="form-select"
                      value={formState.yearOrBatch}
                      onChange={(e) => setFormState({ ...formState, yearOrBatch: e.target.value })}
                    >
                      {STUDENT_YEAR_OPTIONS.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                      {formState.yearOrBatch &&
                        !STUDENT_YEAR_OPTIONS.includes(formState.yearOrBatch) && (
                          <option value={formState.yearOrBatch}>{formState.yearOrBatch}</option>
                        )}
                    </select>
                  </div>

                  <div className="form-field">
                    <label htmlFor="prof-pref-track" className="form-label">
                      Preferred Domain
                    </label>
                    <input
                      id="prof-pref-track"
                      type="text"
                      className="form-input"
                      placeholder="e.g. Campus Sustainability, Healthcare, EdTech"
                      value={formState.preferredTrack}
                      onChange={(e) =>
                        setFormState({ ...formState, preferredTrack: e.target.value })
                      }
                    />
                  </div>
                </div>
              )}

              {!isAlumni && (
                <div className="profile-edit-subcard">
                  <div className="form-field">
                    <label className="profile-checkbox-row">
                      <input
                        type="checkbox"
                        checked={formState.lookingForTeam}
                        onChange={(e) =>
                          setFormState({ ...formState, lookingForTeam: e.target.checked })
                        }
                      />
                      <span>Looking for Hackathon Teammates</span>
                    </label>
                  </div>

                  {formState.lookingForTeam && (
                    <div className="two-col-grid">
                      <div className="form-field">
                        <label htmlFor="prof-teammate-deadline" className="form-label">
                          Teammate Search Deadline <span className="field-required">*</span>
                        </label>
                        <input
                          ref={refs.teammateDeadline}
                          id="prof-teammate-deadline"
                          type="date"
                          min={getLocalTodayIso()}
                          className={`form-input ${errors.teammateDeadline ? 'input-invalid' : ''}`}
                          value={formState.teammateDeadline}
                          onChange={(e) =>
                            setFormState({ ...formState, teammateDeadline: e.target.value })
                          }
                          aria-invalid={Boolean(errors.teammateDeadline)}
                          aria-describedby={
                            errors.teammateDeadline ? 'prof-teammate-deadline-err' : undefined
                          }
                        />
                        {formState.teammateDeadline &&
                          isDeadlineExpired(formState.teammateDeadline) && (
                            <span className="field-error">
                              Previous deadline has passed—your teammate request is hidden until you set a future deadline.
                            </span>
                          )}
                        {errors.teammateDeadline && (
                          <span id="prof-teammate-deadline-err" className="field-error">
                            {errors.teammateDeadline}
                          </span>
                        )}
                      </div>

                      <div className="form-field">
                        <label htmlFor="prof-teammate-note" className="form-label">
                          Looking For (Skills / Role Note)
                        </label>
                        <input
                          id="prof-teammate-note"
                          type="text"
                          className="form-input"
                          placeholder="e.g. Need React UI or ESP32 hardware teammate"
                          value={formState.teammateNote}
                          onChange={(e) =>
                            setFormState({ ...formState, teammateNote: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  )}

                  {formState.lookingForTeam && (
                    <VisibilitySelector
                      idPrefix="prof-tm-vis"
                      label="Teammate Search Visibility"
                      visibility={formState.teammateVisibility}
                      onVisibilityChange={(val) =>
                        setFormState((prev) => ({ ...prev, teammateVisibility: val }))
                      }
                      targetDepartments={formState.teammateDepartments}
                      onDepartmentsChange={(depts) =>
                        setFormState((prev) => ({ ...prev, teammateDepartments: depts }))
                      }
                      defaultDepartment={formState.branchCode || currentUser?.branchCode || ''}
                      branches={branchesList}
                      valueKey="code"
                      error={errors.teammateVisibility}
                    />
                  )}
                </div>
              )}

              <div className="profile-edit-subcard">
                <div className="profile-subcard-header">
                  <div>
                    <h3 className="profile-subcard-title">Professional Links</h3>
                    <p className="card-muted">
                      {isAlumni
                        ? 'Update your LinkedIn, GitHub, and portfolio links.'
                        : 'Update your LinkedIn, GitHub, resume, and portfolio links.'}
                    </p>
                  </div>
                </div>
                <div className="two-col-grid">
                  <div className="form-field">
                    <label htmlFor="prof-linkedin" className="form-label">
                      LinkedIn Profile URL{' '}
                      <span className="field-optional">(Optional)</span>
                    </label>
                    <input
                      ref={refs.linkedinUrl}
                      id="prof-linkedin"
                      type="text"
                      inputMode="url"
                      className={`form-input ${errors.linkedinUrl ? 'input-invalid' : ''}`}
                      placeholder="https://www.linkedin.com/in/your-handle"
                      value={formState.linkedinUrl}
                      onChange={(e) =>
                        setFormState({ ...formState, linkedinUrl: e.target.value })
                      }
                      aria-invalid={Boolean(errors.linkedinUrl)}
                      aria-describedby={errors.linkedinUrl ? 'prof-linkedin-err' : undefined}
                    />
                    {errors.linkedinUrl && (
                      <span id="prof-linkedin-err" className="field-error">
                        {errors.linkedinUrl}
                      </span>
                    )}
                  </div>

                  <div className="form-field">
                    <label htmlFor="prof-github" className="form-label">
                      GitHub URL <span className="field-optional">(Optional)</span>
                    </label>
                    <input
                      ref={refs.githubUrl}
                      id="prof-github"
                      type="text"
                      inputMode="url"
                      className={`form-input ${errors.githubUrl ? 'input-invalid' : ''}`}
                      placeholder="https://github.com/your-handle"
                      value={formState.githubUrl}
                      onChange={(e) => setFormState({ ...formState, githubUrl: e.target.value })}
                      aria-invalid={Boolean(errors.githubUrl)}
                      aria-describedby={errors.githubUrl ? 'prof-github-err' : undefined}
                    />
                    {errors.githubUrl && (
                      <span id="prof-github-err" className="field-error">
                        {errors.githubUrl}
                      </span>
                    )}
                  </div>
                </div>

                <div className="form-field">
                  <label htmlFor="prof-portfolio" className="form-label">
                    Portfolio URL <span className="field-optional">(Optional)</span>
                  </label>
                  <input
                    ref={refs.portfolioUrl}
                    id="prof-portfolio"
                    type="text"
                    inputMode="url"
                    className={`form-input ${errors.portfolioUrl ? 'input-invalid' : ''}`}
                    placeholder="https://yourportfolio.dev"
                    value={formState.portfolioUrl}
                    onChange={(e) =>
                      setFormState({ ...formState, portfolioUrl: e.target.value })
                    }
                    aria-invalid={Boolean(errors.portfolioUrl)}
                    aria-describedby={errors.portfolioUrl ? 'prof-port-err' : undefined}
                  />
                  {errors.portfolioUrl && (
                    <span id="prof-port-err" className="field-error">
                      {errors.portfolioUrl}
                    </span>
                  )}
                </div>

                {!isAlumni && (
                  <div className="form-field">
                    <span className="form-label">Resume (PDF Upload)</span>
                    <div className="pro-resume-box">
                      <div className="pro-resume-btn-row" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                        <label className={`btn btn-outline btn-sm ${resumeUpload.inProgress ? 'is-disabled' : ''}`}>
                          <span>
                            {resumeUpload.inProgress
                              ? `Uploading… ${resumeUpload.progress}%`
                              : currentUser?.hasResume || currentUser?.resumeFileName
                              ? 'Replace Resume PDF'
                              : 'Upload Resume PDF'}
                          </span>
                          <input
                            type="file"
                            accept={STORAGE_LIMITS.RESUME.accept}
                            className="sr-only"
                            disabled={resumeUpload.inProgress}
                            onChange={handleResumeFileChange}
                          />
                        </label>
                        {(currentUser?.hasResume || currentUser?.resumeFileName) && (
                          <>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              disabled={resumeUpload.inProgress}
                              onClick={() => void handleViewOwnResume()}
                            >
                              View Resume
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              disabled={resumeUpload.inProgress}
                              onClick={() => void handleDeleteOwnResume()}
                            >
                              Delete Resume
                            </button>
                          </>
                        )}
                      </div>
                      {(currentUser?.hasResume || currentUser?.resumeFileName) ? (
                        <span className="pro-links-helper" style={{ display: 'block', marginTop: '0.35rem' }}>
                          Stored privately: <strong>{currentUser.resumeFileName || 'Resume.pdf'}</strong>
                          {currentUser.resumeSizeBytes ? ` (${formatFileSize(currentUser.resumeSizeBytes)})` : ''}
                        </span>
                      ) : (
                        <span className="pro-links-helper" style={{ display: 'block', marginTop: '0.35rem' }}>
                          {STORAGE_LIMITS.RESUME.description}. Stored privately. Accessible to you, Administrators, and verified Alumni if sharing is enabled.
                        </span>
                      )}
                      {isStudent && (
                        <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-color)' }}>
                          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', cursor: resumeSharingState.inProgress ? 'wait' : 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={Boolean(currentUser?.allowAlumniResumeAccess)}
                              disabled={resumeSharingState.inProgress}
                              onChange={handleToggleResumeSharing}
                              style={{ marginTop: '0.2rem' }}
                            />
                            <span>
                              <strong style={{ display: 'block', fontSize: '0.9rem' }}>
                                Allow verified Alumni to view and download my resume
                              </strong>
                              <span className="pro-links-helper" style={{ display: 'block' }}>
                                When enabled, Alumni whose accounts have been approved can view and download your resume.
                              </span>
                            </span>
                          </label>
                          {resumeSharingState.inProgress && (
                            <span className="pro-links-helper" role="status" style={{ display: 'block', marginTop: '0.25rem' }}>
                              Saving resume sharing preference…
                            </span>
                          )}
                          {!(currentUser?.hasResume || currentUser?.resumeFileName) && (
                            <span className="pro-links-helper" style={{ display: 'block', marginTop: '0.25rem' }}>
                              You have not uploaded a resume yet. This setting will take effect when a resume is available.
                            </span>
                          )}
                          {resumeSharingState.error && (
                            <span className="field-error" role="alert" style={{ display: 'block', marginTop: '0.25rem' }}>
                              {resumeSharingState.error}
                            </span>
                          )}
                        </div>
                      )}
                      {resumeUpload.error && (
                        <span className="field-error" role="alert" style={{ display: 'block', marginTop: '0.35rem' }}>
                          {resumeUpload.error}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Skills Pill Chips */}
              <div className="form-field skills-pill-container" id="profile-skills-section">
                <label htmlFor="prof-skill-input" className="form-label">
                  Skills &amp; Focus Areas{' '}
                  {isAlumni && <span className="field-optional">(Optional)</span>}
                </label>
                <p className="card-muted skill-help-text">
                  Type any skill (e.g. <strong>java</strong>, <strong>spring boot</strong>,{' '}
                  <strong>redis</strong>) and press Enter to add.
                </p>

                <div className="skill-input-row">
                  <input
                    id="prof-skill-input"
                    type="text"
                    className="form-input"
                    placeholder="e.g. java, spring boot, redis..."
                    value={skillInput}
                    onChange={(e) => setSkillInput(e.target.value)}
                    onKeyDown={handleSkillKeyDown}
                  />
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      if (skillInput.trim()) {
                        handleAddSkill(skillInput.trim());
                        setSkillInput('');
                      }
                    }}
                  >
                    + Add Skill
                  </button>
                </div>

                <div className="skill-pills-display" aria-label="Selected skills">
                  {skillsList.map((skill) => (
                    <span key={skill} className="skill-dark-pill">
                      <span className="skill-pill-text">{skill}</span>
                      <button
                        type="button"
                        className="skill-pill-remove"
                        onClick={() => handleRemoveSkill(skill)}
                        aria-label={`Remove skill ${skill}`}
                        title={`Remove ${skill}`}
                      >
                        &times;
                      </button>
                    </span>
                  ))}
                  {skillsList.length === 0 && (
                    <span className="card-muted empty-skills-note">
                      No skills added yet. Type above or click recommendations below.
                    </span>
                  )}
                </div>

                <div className="quick-skills-wrap">
                  <span className="quick-skills-label">Quick Add:</span>
                  {(isAlumni
                    ? [
                        'java',
                        'spring boot',
                        'redis',
                        'microservices',
                        'kubernetes',
                        'aws',
                        'system design',
                        'kafka',
                      ]
                    : [
                        'java',
                        'spring boot',
                        'redis',
                        'python',
                        'react',
                        'node.js',
                        'docker',
                        'sql',
                        'git',
                        'c++',
                      ]
                  ).map((rec) => (
                    <button
                      key={rec}
                      type="button"
                      className="quick-skill-chip"
                      onClick={() => handleAddSkill(rec)}
                    >
                      + {rec}
                    </button>
                  ))}
                </div>
              </div>

              {isAlumni ? (
                <div className="form-field">
                  <label htmlFor="prof-topics" className="form-label">
                    Mentorship Topics (comma-separated){' '}
                    <span className="field-optional">(Optional)</span>
                  </label>
                  <input
                    id="prof-topics"
                    type="text"
                    className="form-input"
                    placeholder="e.g. System Design Reviews, Backend Internships"
                    value={formState.mentorshipTopicsText}
                    onChange={(e) =>
                      setFormState({ ...formState, mentorshipTopicsText: e.target.value })
                    }
                  />
                </div>
              ) : (
                <div className="form-field">
                  <label htmlFor="prof-interests" className="form-label">
                    Research &amp; Project Interests (comma-separated){' '}
                    <span className="field-optional">(Optional)</span>
                  </label>
                  <input
                    id="prof-interests"
                    type="text"
                    className="form-input"
                    placeholder="e.g. Developer Tooling, Campus Transit Systems, Hackathons"
                    value={formState.interestsText}
                    onChange={(e) => setFormState({ ...formState, interestsText: e.target.value })}
                  />
                </div>
              )}

              <div className="form-field">
                <label htmlFor="prof-bio" className="form-label">
                  Bio {isAlumni && <span className="field-optional">(Optional)</span>}
                </label>
                <textarea
                  ref={refs.bio}
                  id="prof-bio"
                  className={`form-textarea ${errors.bio ? 'input-invalid' : ''}`}
                  value={formState.bio}
                  onChange={(e) => setFormState({ ...formState, bio: e.target.value })}
                  aria-invalid={Boolean(errors.bio)}
                  aria-describedby={errors.bio ? 'prof-bio-err' : undefined}
                />
                {errors.bio && (
                  <span id="prof-bio-err" className="field-error">
                    {errors.bio}
                  </span>
                )}
              </div>

              {/* Student Only: Certificates */}
              {!isAlumni && (
                <div className="profile-edit-subcard" id="certificates-section">
                  <div className="profile-subcard-header">
                    <div>
                      <h3 className="profile-subcard-title">
                        Certificates &amp; Verified Credentials ({certificates.length})
                      </h3>
                      <p className="card-muted">
                        Add or remove verified certificates (saved when you click Save).
                      </p>
                    </div>
                    {!showAddCert && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setShowAddCert(true)}
                      >
                        + Add Certificate
                      </button>
                    )}
                  </div>

                  {showAddCert && (
                    <div className="inline-add-box">
                      <h4>Add New Certificate &amp; Link</h4>
                      <div className="form-field">
                        <label htmlFor="cert-new-title" className="form-label">
                          Certificate Title *
                        </label>
                        <input
                          id="cert-new-title"
                          type="text"
                          className="form-input"
                          placeholder="e.g. AWS Certified Solutions Architect"
                          value={newCert.title}
                          onChange={(e) => setNewCert({ ...newCert, title: e.target.value })}
                        />
                      </div>
                      <div className="two-col-grid">
                        <div className="form-field">
                          <label htmlFor="cert-new-issuer" className="form-label">
                            Issuing Organization *
                          </label>
                          <input
                            id="cert-new-issuer"
                            type="text"
                            className="form-input"
                            placeholder="e.g. Amazon Web Services, Meta, Coursera"
                            value={newCert.issuer}
                            onChange={(e) => setNewCert({ ...newCert, issuer: e.target.value })}
                          />
                        </div>
                        <div className="form-field">
                          <label htmlFor="cert-new-date" className="form-label">
                            Issue Date <span className="field-optional">(Optional)</span>
                          </label>
                          <input
                            id="cert-new-date"
                            type="date"
                            className="form-input"
                            value={newCert.issueDate}
                            onChange={(e) => setNewCert({ ...newCert, issueDate: e.target.value })}
                          />
                        </div>
                      </div>
                      <div className="form-field">
                        <label htmlFor="cert-new-url" className="form-label">
                          Certificate Verification Link (URL)
                        </label>
                        <input
                          id="cert-new-url"
                          type="url"
                          className="form-input"
                          placeholder="https://coursera.org/verify/..."
                          value={newCert.url}
                          onChange={(e) => setNewCert({ ...newCert, url: e.target.value })}
                        />
                      </div>
                      <div className="form-field">
                        <span className="form-label">Upload Certificate File (Optional)</span>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                          <label className={`btn btn-outline btn-sm ${certUpload.inProgress ? 'is-disabled' : ''}`}>
                            <span>
                              {certUpload.inProgress
                                ? `Uploading… ${certUpload.progress}%`
                                : newCert.fileName
                                ? 'Replace File'
                                : 'Upload Certificate File'}
                            </span>
                            <input
                              type="file"
                              accept={STORAGE_LIMITS.CERTIFICATE.accept}
                              className="sr-only"
                              disabled={certUpload.inProgress}
                              onChange={handleCertFileChange}
                            />
                          </label>
                          {newCert.fileName && (
                            <span className="card-muted" style={{ margin: 0 }}>
                              {newCert.fileName}
                              {newCert.sizeBytes ? ` (${formatFileSize(newCert.sizeBytes)})` : ''}
                            </span>
                          )}
                        </div>
                        <span className="card-muted" style={{ display: 'block', marginTop: '0.25rem' }}>
                          {STORAGE_LIMITS.CERTIFICATE.description}. Stored privately.
                        </span>
                        {certUpload.error && (
                          <span className="field-error" role="alert" style={{ display: 'block', marginTop: '0.25rem' }}>
                            {certUpload.error}
                          </span>
                        )}
                      </div>
                      <div className="card-actions-row">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            setShowAddCert(false);
                            setNewCert({
                              title: '',
                              issuer: '',
                              url: '',
                              issueDate: '',
                              storagePath: '',
                              fileName: '',
                              mimeType: '',
                              sizeBytes: null,
                            });
                            setCertUpload({ inProgress: false, progress: 0, error: '' });
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={handleAddCertificate}
                        >
                          Add to Draft
                        </button>
                      </div>
                    </div>
                  )}

                  {certificates.length === 0 ? (
                    <p className="empty-subtext">
                      No certificates added yet. Click &quot;+ Add Certificate&quot; to add one.
                    </p>
                  ) : (
                    <div className="cert-items-grid">
                      {certificates.map((cert) => (
                        <div key={cert.id} className="cert-item-card">
                          <div className="cert-item-top">
                            <div>
                              <h4 className="cert-title">{cert.title}</h4>
                              <p className="cert-meta">
                                {cert.issuer} {cert.issueDate && `· ${cert.issueDate}`}
                              </p>
                            </div>
                            <button
                              type="button"
                              className="btn-icon-delete"
                              onClick={() => handleRemoveCertificate(cert.id)}
                              aria-label={`Remove certificate ${cert.title}`}
                              title="Remove certificate"
                            >
                              &times;
                            </button>
                          </div>
                          {(cert.url || cert.hasFile) && (
                            <div className="cert-link-row" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
                              {cert.url && (
                                <a
                                  href={cert.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="cert-link-text"
                                >
                                  🔗 {cert.url}
                                </a>
                              )}
                              {cert.hasFile && !String(cert.id).startsWith('draft-') && (
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  onClick={() => void handleViewCertificateFile(cert.id)}
                                >
                                  📄 View {cert.fileName || 'Certificate'}
                                </button>
                              )}
                              {cert.hasFile && String(cert.id).startsWith('draft-') && (
                                <span className="card-muted" style={{ margin: 0 }}>
                                  📄 {cert.fileName || 'Certificate'} (save profile to finalize)
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Student Only: Experience & Internships */}
              {!isAlumni && (
                <div className="profile-edit-subcard" id="experience-section">
                  <div className="profile-subcard-header">
                    <div>
                      <h3 className="profile-subcard-title">
                        Experience &amp; Internships ({experiences.length})
                      </h3>
                      <p className="card-muted">
                        Add or remove internships and club roles (saved when you click Save).
                      </p>
                    </div>
                    {!showAddExp && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setShowAddExp(true)}
                      >
                        + Add Experience
                      </button>
                    )}
                  </div>

                  {showAddExp && (
                    <div className="inline-add-box">
                      <h4>Add Experience / Internship</h4>
                      <div className="two-col-grid">
                        <div className="form-field">
                          <label htmlFor="exp-new-role" className="form-label">
                            Role / Title *
                          </label>
                          <input
                            id="exp-new-role"
                            type="text"
                            className="form-input"
                            placeholder="e.g. Backend Engineering Intern"
                            value={newExp.role}
                            onChange={(e) => setNewExp({ ...newExp, role: e.target.value })}
                          />
                        </div>
                        <div className="form-field">
                          <label htmlFor="exp-new-company" className="form-label">
                            Company / Organization *
                          </label>
                          <input
                            id="exp-new-company"
                            type="text"
                            className="form-input"
                            placeholder="e.g. BIET Transit Labs"
                            value={newExp.company}
                            onChange={(e) => setNewExp({ ...newExp, company: e.target.value })}
                          />
                        </div>
                      </div>
                      <div className="form-field">
                        <label htmlFor="exp-new-dur" className="form-label">
                          Duration / Period
                        </label>
                        <input
                          id="exp-new-dur"
                          type="text"
                          className="form-input"
                          placeholder="e.g. June 2026 - August 2026"
                          value={newExp.duration}
                          onChange={(e) => setNewExp({ ...newExp, duration: e.target.value })}
                        />
                      </div>
                      <div className="form-field">
                        <label htmlFor="exp-new-desc" className="form-label">
                          Description &amp; Key Contributions
                        </label>
                        <textarea
                          id="exp-new-desc"
                          className="form-textarea"
                          rows={3}
                          placeholder="Describe your responsibilities, tech stack, and impact..."
                          value={newExp.description}
                          onChange={(e) => setNewExp({ ...newExp, description: e.target.value })}
                        />
                      </div>
                      <div className="card-actions-row">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            setShowAddExp(false);
                            setNewExp({ role: '', company: '', duration: '', description: '' });
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={handleAddExperience}
                        >
                          Add to Draft
                        </button>
                      </div>
                    </div>
                  )}

                  {experiences.length === 0 ? (
                    <p className="empty-subtext">
                      No experience listed yet. Click &quot;+ Add Experience&quot; to add one.
                    </p>
                  ) : (
                    <div className="exp-items-stack">
                      {experiences.map((exp) => (
                        <div key={exp.id} className="exp-item-card">
                          <div className="exp-item-top">
                            <div>
                              <h4 className="exp-role">{exp.role}</h4>
                              <p className="exp-company">
                                <strong>{exp.company}</strong> · <span>{exp.duration}</span>
                              </p>
                            </div>
                            <button
                              type="button"
                              className="btn-icon-delete"
                              onClick={() => handleRemoveExperience(exp.id)}
                              aria-label={`Remove experience ${exp.role}`}
                              title="Remove experience"
                            >
                              &times;
                            </button>
                          </div>
                          {exp.description && <p className="exp-desc">{exp.description}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="profile-edit-actions-bar">
                <button type="submit" className="btn btn-primary" disabled={isSaving}>
                  {isSaving ? 'Saving...' : 'Save'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={handleCancelEdit}
                  disabled={isSaving}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <footer className="last-updated">
            Last updated: {formatLastUpdated(currentUser.updatedAt)}
          </footer>
        </article>
      </div>

      {/* Student Only: Ask / Search for Teammates Modal */}
      {!isAlumni && isTeammateModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-teammate-title"
        >
          <div className="modal-content card">
            <div className="modal-header">
              <h3 id="modal-teammate-title">Ask / Search for Teammates</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setIsTeammateModalOpen(false)}
                aria-label="Close modal"
                disabled={isTeammateSaving}
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleSaveTeammateRequest} className="modal-form" noValidate>
              <div className="form-group">
                <label htmlFor="tm-domain" className="form-label">
                  Domain
                </label>
                <input
                  id="tm-domain"
                  type="text"
                  className="form-input"
                  placeholder="e.g. Campus Sustainability, Healthcare, EdTech"
                  value={teammateForm.domain}
                  onChange={(e) =>
                    setTeammateForm({ ...teammateForm, domain: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label htmlFor="tm-note" className="form-label">
                  Teammates / Skills Needed
                </label>
                <textarea
                  id="tm-note"
                  className="form-textarea"
                  rows={3}
                  placeholder="Describe the role or skills you are looking for (e.g. React frontend, ML, IoT)..."
                  value={teammateForm.note}
                  onChange={(e) =>
                    setTeammateForm({ ...teammateForm, note: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label htmlFor="tm-deadline" className="form-label">
                  Deadline *
                </label>
                <input
                  id="tm-deadline"
                  type="date"
                  min={getLocalTodayIso()}
                  required
                  className={`form-input ${teammateError ? 'input-invalid' : ''}`}
                  value={teammateForm.deadline}
                  onChange={(e) => {
                    setTeammateForm({ ...teammateForm, deadline: e.target.value });
                    if (teammateError) setTeammateError('');
                  }}
                />
                <p className="card-muted" style={{ fontSize: '0.82rem', marginTop: '0.35rem' }}>
                  After this deadline date passes, your teammate request will automatically stop being visible on your student profile.
                </p>
              </div>

              <VisibilitySelector
                idPrefix="tm-modal-vis"
                label="Post Visibility (Who can see this teammate request)"
                visibility={teammateForm.visibility}
                onVisibilityChange={(val) => {
                  setTeammateForm((prev) => ({ ...prev, visibility: val }));
                  if (teammateError) setTeammateError('');
                }}
                targetDepartments={teammateForm.departments}
                onDepartmentsChange={(depts) => {
                  setTeammateForm((prev) => ({ ...prev, departments: depts }));
                  if (teammateError && depts.length > 0) setTeammateError('');
                }}
                defaultDepartment={currentUser?.branchCode || ''}
                branches={branchesList}
                valueKey="code"
              />

              {teammateError && (
                <span className="field-error" role="alert">
                  {teammateError}
                </span>
              )}

              <div className="modal-actions">
                {isTeammateRequestActive(currentUser) && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={handleClearTeammateRequest}
                    disabled={isTeammateSaving}
                  >
                    Stop Searching
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setIsTeammateModalOpen(false)}
                  disabled={isTeammateSaving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isTeammateSaving}>
                  {isTeammateSaving ? 'Saving...' : 'Save Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Alumni Post Composer Modal */}
      {isAlumni && isAlumniPostOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-prof-post-title"
        >
          <div className="modal-content card">
            <div className="modal-header">
              <h3 id="modal-prof-post-title">
                {editingAlumniPostId ? 'Edit Alumni Post' : 'Publish Alumni Announcement / Post'}
              </h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => {
                  setIsAlumniPostOpen(false);
                  setEditingAlumniPostId(null);
                }}
                aria-label="Close modal"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handlePublishAlumniPost} className="modal-form">
              <div className="form-group">
                <label htmlFor="alumni-prof-title" className="form-label">
                  Post Title *
                </label>
                <input
                  id="alumni-prof-title"
                  type="text"
                  className="form-input"
                  required
                  placeholder="e.g. System Design AMA or Intern Referrals"
                  value={alumniPostForm.title}
                  onChange={(e) =>
                    setAlumniPostForm({ ...alumniPostForm, title: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label htmlFor="alumni-prof-time" className="form-label">
                  Session / Date (Optional)
                </label>
                <input
                  id="alumni-prof-time"
                  type="text"
                  className="form-input"
                  placeholder="e.g. Saturday · 6:00 PM"
                  value={alumniPostForm.schedule}
                  onChange={(e) =>
                    setAlumniPostForm({ ...alumniPostForm, schedule: e.target.value })
                  }
                />
              </div>

              <AlumniPostTagPicker
                selectedTags={alumniPostForm.tags}
                onChange={(nextTags) =>
                  setAlumniPostForm((prev) => ({ ...prev, tags: nextTags }))
                }
              />

              <div className="form-group">
                <label htmlFor="alumni-prof-link" className="form-label">
                  External URL / Resource Link (Optional)
                </label>
                <input
                  id="alumni-prof-link"
                  type="url"
                  className="form-input"
                  placeholder="https://..."
                  value={alumniPostForm.linkUrl}
                  onChange={(e) =>
                    setAlumniPostForm({ ...alumniPostForm, linkUrl: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label htmlFor="alumni-prof-content" className="form-label">
                  Post Message Content *
                </label>
                <textarea
                  id="alumni-prof-content"
                  className="form-textarea"
                  rows={4}
                  required
                  placeholder="Share details, open roles, advice, or agenda for students..."
                  value={alumniPostForm.content}
                  onChange={(e) =>
                    setAlumniPostForm({ ...alumniPostForm, content: e.target.value })
                  }
                />
              </div>

              <div className="post-attachments-editor">
                <label className="form-label">
                  Attach Media (Photos, Videos, or Files)
                </label>
                <div className="attachment-button-row">
                  <label className="btn btn-outline btn-sm attachment-upload-btn">
                    <span>📷 Add Photo</span>
                    <input
                      type="file"
                      accept={STORAGE_LIMITS.FEED_IMAGE.accept}
                      className="sr-only"
                      onChange={handlePostPhotoUpload}
                    />
                  </label>
                  <label className="btn btn-outline btn-sm attachment-upload-btn">
                    <span>🎥 Add Video</span>
                    <input
                      type="file"
                      accept={STORAGE_LIMITS.VIDEO.accept}
                      className="sr-only"
                      onChange={handlePostVideoUpload}
                    />
                  </label>
                  <label className="btn btn-outline btn-sm attachment-upload-btn">
                    <span>📎 Attach File / PDF</span>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.zip,.ppt,.pptx,.txt"
                      className="sr-only"
                      onChange={handlePostFileUpload}
                    />
                  </label>
                </div>

                {alumniPostForm.photoUrl && (
                  <div className="attachment-preview-card">
                    <div className="preview-top">
                      <span className="preview-tag">📷 Photo Attached</span>
                      <button
                        type="button"
                        className="btn-icon-clear"
                        onClick={() => setAlumniPostForm((p) => ({ ...p, photoUrl: '' }))}
                        aria-label="Remove attached photo"
                      >
                        &times;
                      </button>
                    </div>
                    <img
                      src={alumniPostForm.photoUrl}
                      alt="Attachment preview"
                      className="attachment-thumb"
                    />
                  </div>
                )}

                {alumniPostForm.videoUrl && (
                  <div className="attachment-preview-card">
                    <div className="preview-top">
                      <span className="preview-tag">🎥 Video Attached</span>
                      <button
                        type="button"
                        className="btn-icon-clear"
                        onClick={() => setAlumniPostForm((p) => ({ ...p, videoUrl: '' }))}
                        aria-label="Remove attached video"
                      >
                        &times;
                      </button>
                    </div>
                    <video
                      src={alumniPostForm.videoUrl}
                      controls
                      className="attachment-video-preview"
                    />
                  </div>
                )}

                {alumniPostForm.fileAttachment && (
                  <div className="attachment-preview-card file-preview-card">
                    <div className="preview-top">
                      <div className="file-preview-info">
                        <span className="file-icon" aria-hidden="true">
                          📄
                        </span>
                        <div>
                          <strong>{alumniPostForm.fileAttachment.name}</strong>
                          <span className="file-size-pill">
                            {' '}
                            ({alumniPostForm.fileAttachment.size})
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-icon-clear"
                        onClick={() =>
                          setAlumniPostForm((p) => ({ ...p, fileAttachment: null }))
                        }
                        aria-label="Remove attached file"
                      >
                        &times;
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <label className="feed-pin-checkbox">
                <input
                  type="checkbox"
                  checked={Boolean(alumniPostForm.isPinned)}
                  onChange={(e) =>
                    setAlumniPostForm({ ...alumniPostForm, isPinned: e.target.checked })
                  }
                />
                <span>Pin this alumni post</span>
              </label>

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    setIsAlumniPostOpen(false);
                    setEditingAlumniPostId(null);
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingAlumniPostId ? 'Save Changes' : 'Publish to Campus Feed'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
