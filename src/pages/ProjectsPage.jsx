import { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { SkeletonCard } from '../components/Skeleton';
import { CopyButton } from '../components/CopyButton';
import { ConfirmModal } from '../components/ConfirmModal';
import { ProjectLikeButton } from '../components/ProjectLikeButton';
import { ProjectVideoPlayer } from '../components/ProjectVideoPlayer';
import {
  ProjectAlumniSupport,
  ALUMNI_PROJECT_ROLES,
} from '../components/ProjectAlumniSupport';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import { normalizeHttpUrl } from '../utils/professionalLinks';
import {
  STORAGE_LIMITS,
  deleteStorageObject,
  uploadStorageFile,
  validateClientFile,
} from '../services/storageService';
import './ProjectsPage.css';

const EMPTY_PROJECT_FORM = {
  title: '',
  domain: '',
  summary: '',
  description: '',
  techStack: '',
  githubUrl: '',
  deploymentUrl: '',
  thumbnail: '',
  thumbnailStoragePath: '',
  videoUrl: '',
  videoStoragePath: '',
  screenshots: [],
  alumniSupport: [],
};

export function ProjectsPage() {
  const {
    currentUser,
    alumni,
    projects,
    projectLoading,
    projectError,
    refreshProjects,
    addProject,
    updateProject,
    deleteProject,
  } = useAppData();
  const isAlumni = currentUser?.role === 'alumni';
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [domainFilter, setDomainFilter] = useState('All');
  const [showPublishForm, setShowPublishForm] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState(null);
  const [submitMode, setSubmitMode] = useState('create');
  const [formData, setFormData] = useState(EMPTY_PROJECT_FORM);
  const [draftSupportRole, setDraftSupportRole] = useState('Mentored by');
  const [draftAlumniName, setDraftAlumniName] = useState('');
  const [errors, setErrors] = useState({});
  const [submitSuccess, setSubmitSuccess] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const screenshotInputRef = useRef(null);
  const videoInputRef = useRef(null);
  const publishPanelRef = useRef(null);

  useEffect(() => {
    void refreshProjects();
  }, [refreshProjects]);

  const fieldRefs = {
    title: useRef(null),
    domain: useRef(null),
    summary: useRef(null),
    description: useRef(null),
    techStack: useRef(null),
    githubUrl: useRef(null),
    deploymentUrl: useRef(null),
    videoUrl: useRef(null),
  };

  const populateFormForEdit = (project) => {
    setFormData({
      title: project.title || '',
      domain: project.domain || '',
      summary: project.summary || '',
      description: project.description || '',
      techStack: Array.isArray(project.techStack) ? project.techStack.join(', ') : '',
      githubUrl: project.githubUrl || '',
      deploymentUrl: project.deploymentUrl || '',
      thumbnail: project.thumbnail || '',
      thumbnailStoragePath: '',
      videoUrl: project.videoUrl || '',
      videoStoragePath: '',
      screenshots: Array.isArray(project.screenshots) ? project.screenshots : [],
      alumniSupport: Array.isArray(project.alumniSupport) ? project.alumniSupport : [],
    });
    setEditingProjectId(project.id);
    setDraftAlumniName('');
    setDraftSupportRole('Mentored by');
    setErrors({});
    setSubmitSuccess(null);
    setShowPublishForm(true);
    window.setTimeout(() => {
      publishPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  useEffect(() => {
    const editId = searchParams.get('edit');
    if (!editId) return;
    const target = projects.find((p) => p.id === editId);
    if (target && currentUser && target.ownerId === currentUser.id) {
      populateFormForEdit(target);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('edit');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, projects, currentUser, setSearchParams]);

  const domains = useMemo(
    () => ['All', ...Array.from(new Set(projects.map((p) => p.domain)))],
    [projects]
  );

  const visibleProjects = useMemo(() => {
    if (domainFilter === 'All') return projects;
    return projects.filter((p) => p.domain === domainFilter);
  }, [projects, domainFilter]);

  const [mediaUploadState, setMediaUploadState] = useState({ inProgress: false, progress: 0, label: '', error: '' });
  const [unsavedProjectPaths, setUnsavedProjectPaths] = useState([]);
  const galleryInputRef = useRef(null);

  const validateForm = () => {
    const nextErrors = {};
    if (formData.title.trim().length < 3) {
      nextErrors.title = 'Enter a project title with at least 3 characters.';
    }
    if (formData.domain.trim().length < 2) {
      nextErrors.domain = 'Enter a project domain (at least 2 characters).';
    }
    if (formData.summary.trim().length < 12) {
      nextErrors.summary = 'Provide a one-sentence summary (at least 12 characters).';
    }
    if (formData.description.trim().length < 20) {
      nextErrors.description = 'Describe what your project solves (at least 20 characters).';
    }
    if (!formData.techStack.trim()) {
      nextErrors.techStack = 'List at least one technology (comma-separated).';
    }
    if (!/^https?:\/\/.+/i.test(formData.githubUrl.trim())) {
      nextErrors.githubUrl = 'Enter a valid GitHub URL starting with https:// or http://.';
    }
    if (!/^https?:\/\/.+/i.test(formData.deploymentUrl.trim())) {
      nextErrors.deploymentUrl = 'Enter a valid deployment URL starting with https:// or http://.';
    }
    const rawVideo = String(formData.videoUrl || '').trim();
    if (rawVideo && !rawVideo.startsWith('data:video/')) {
      const normalizedVideo = normalizeHttpUrl(rawVideo);
      try {
        const parsed = new URL(normalizedVideo);
        if (
          (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
          !parsed.hostname.includes('.')
        ) {
          nextErrors.videoUrl =
            'Enter a valid demo video URL (e.g., https://youtu.be/... or YouTube unlisted link).';
        }
      } catch {
        nextErrors.videoUrl =
          'Enter a valid demo video URL (e.g., https://youtu.be/... or YouTube unlisted link).';
      }
    }
    return nextErrors;
  };

  const buildAlumniSupportEntry = (rawName, roleType) => {
    const trimmedName = (rawName || '').trim();
    if (!trimmedName) return null;
    const matchedAlumni = (alumni || []).find(
      (a) => a.name.toLowerCase() === trimmedName.toLowerCase()
    );
    return {
      id: matchedAlumni ? matchedAlumni.id : '',
      name: matchedAlumni ? matchedAlumni.name : trimmedName,
      roleType: roleType || 'Mentored by',
      company: matchedAlumni ? matchedAlumni.company || '' : '',
      jobRole: matchedAlumni ? matchedAlumni.role || '' : '',
      joinedAt: new Date().toISOString().slice(0, 10),
    };
  };

  const handleAddSupportEntry = () => {
    const entry = buildAlumniSupportEntry(draftAlumniName, draftSupportRole);
    if (!entry) return;
    const duplicate = formData.alumniSupport.some(
      (item) =>
        item.name.toLowerCase() === entry.name.toLowerCase() && item.roleType === entry.roleType
    );
    if (!duplicate) {
      setFormData((prev) => ({
        ...prev,
        alumniSupport: [...prev.alumniSupport, entry],
      }));
    }
    setDraftAlumniName('');
  };

  const handleRemoveSupportEntry = (indexToRemove) => {
    setFormData((prev) => ({
      ...prev,
      alumniSupport: prev.alumniSupport.filter((_, idx) => idx !== indexToRemove),
    }));
  };

  const handlePublishSubmit = async (event) => {
    event.preventDefault();
    const validationErrors = validateForm();
    setErrors(validationErrors);

    const errorKeys = Object.keys(validationErrors);
    if (errorKeys.length > 0) {
      const firstKey = errorKeys[0];
      if (fieldRefs[firstKey]?.current) {
        fieldRefs[firstKey].current.focus();
      }
      showToast({
        type: 'error',
        title: 'Project submission incomplete',
        message: 'Review the highlighted fields before publishing.',
      });
      return;
    }

    const pendingEntry = !isAlumni
      ? buildAlumniSupportEntry(draftAlumniName, draftSupportRole)
      : null;
    const finalSupportList = isAlumni
      ? []
      : pendingEntry
      ? [
          ...formData.alumniSupport.filter(
            (item) =>
              !(
                item.name.toLowerCase() === pendingEntry.name.toLowerCase() &&
                item.roleType === pendingEntry.roleType
              )
          ),
          pendingEntry,
        ]
      : formData.alumniSupport;

    const rawVideo = String(formData.videoUrl || '').trim();
    const normalizedVideoUrl = rawVideo
      ? rawVideo.startsWith('data:video/')
        ? rawVideo
        : normalizeHttpUrl(rawVideo)
      : '';

    if (editingProjectId) {
      try {
        const updated = await updateProject(editingProjectId, {
          ...formData,
          videoUrl: normalizedVideoUrl,
          alumniSupport: finalSupportList,
        });
        setSubmitMode('edit');
        setSubmitSuccess(updated);
        setUnsavedProjectPaths([]);
        setMediaUploadState({ inProgress: false, progress: 0, label: '', error: '' });
        setEditingProjectId(null);
        setFormData(EMPTY_PROJECT_FORM);
        setDraftAlumniName('');
        setDraftSupportRole('Mentored by');
        setErrors({});
        showToast({
          type: 'success',
          title: 'Project updated',
          message: `"${formData.title.trim()}" has been updated.`,
        });
      } catch (error) {
        for (const p of unsavedProjectPaths) {
          void deleteStorageObject('vistara-public', p);
        }
        setUnsavedProjectPaths([]);
        showToast({
          type: 'error',
          title: 'Unable to update project',
          message: error?.message || 'The project could not be updated.',
        });
      }
      return;
    }

    try {
      const created = await addProject({
        ...formData,
        videoUrl: normalizedVideoUrl,
        alumniSupport: finalSupportList,
      });
      setSubmitMode('create');
      setSubmitSuccess(created);
      setUnsavedProjectPaths([]);
      setMediaUploadState({ inProgress: false, progress: 0, label: '', error: '' });
      setFormData(EMPTY_PROJECT_FORM);
      setDraftAlumniName('');
      setDraftSupportRole('Mentored by');
      setErrors({});
      showToast({
        type: 'success',
        title: 'Project published',
        message: `"${created.title}" is now live in the campus showcase.`,
      });
    } catch (error) {
      for (const p of unsavedProjectPaths) {
        void deleteStorageObject('vistara-public', p);
      }
      setUnsavedProjectPaths([]);
      showToast({
        type: 'error',
        title: 'Unable to publish project',
        message: error?.message || 'The project could not be published.',
      });
    }
  };

  const handleScreenshotUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || mediaUploadState.inProgress) return;
    const errMsg = validateClientFile(file, 'PROJECT_THUMBNAIL');
    if (errMsg) {
      setMediaUploadState({ inProgress: false, progress: 0, label: '', error: errMsg });
      showToast({ type: 'error', title: 'Invalid thumbnail', message: errMsg });
      return;
    }
    setMediaUploadState({ inProgress: true, progress: 0, label: 'Uploading thumbnail…', error: '' });
    try {
      const res = await uploadStorageFile('PROJECT_THUMBNAIL', file, {
        onProgress: (pct) => setMediaUploadState((prev) => ({ ...prev, progress: pct })),
      });
      if (res.storagePath) {
        setUnsavedProjectPaths((prev) => [...prev, res.storagePath]);
      }
      setFormData((prev) => ({
        ...prev,
        thumbnail: res.url,
        thumbnailStoragePath: res.storagePath,
      }));
      setMediaUploadState({ inProgress: false, progress: 100, label: '', error: '' });
    } catch (err) {
      const msg = err?.message || 'Unable to upload thumbnail.';
      setMediaUploadState({ inProgress: false, progress: 0, label: '', error: msg });
      showToast({ type: 'error', title: 'Thumbnail upload failed', message: msg });
    }
  };

  const handleGalleryScreenshotsUpload = async (e) => {
    const files = Array.from(e.target.files || []).filter(Boolean);
    e.target.value = '';
    if (files.length === 0 || mediaUploadState.inProgress) return;
    for (const file of files) {
      const errMsg = validateClientFile(file, 'PROJECT_SCREENSHOT');
      if (errMsg) {
        setMediaUploadState({ inProgress: false, progress: 0, label: '', error: errMsg });
        showToast({ type: 'error', title: 'Invalid screenshot', message: errMsg });
        return;
      }
    }
    setMediaUploadState({ inProgress: true, progress: 0, label: `Uploading ${files.length} screenshot(s)…`, error: '' });
    try {
      const uploaded = [];
      for (let i = 0; i < files.length; i += 1) {
        const res = await uploadStorageFile('PROJECT_SCREENSHOT', files[i], {
          onProgress: (pct) => {
            const overall = Math.round(((i + pct / 100) / files.length) * 100);
            setMediaUploadState((prev) => ({ ...prev, progress: overall }));
          },
        });
        uploaded.push({
          url: res.url,
          storagePath: res.storagePath,
          fileName: res.originalFileName || files[i].name,
          mimeType: res.mimeType || files[i].type,
          sizeBytes: res.sizeBytes ?? files[i].size,
        });
      }
      setUnsavedProjectPaths((prev) => [...prev, ...uploaded.map((u) => u.storagePath).filter(Boolean)]);
      setFormData((prev) => ({
        ...prev,
        screenshots: [...(Array.isArray(prev.screenshots) ? prev.screenshots : []), ...uploaded],
      }));
      setMediaUploadState({ inProgress: false, progress: 100, label: '', error: '' });
    } catch (err) {
      const msg = err?.message || 'Unable to upload screenshots.';
      setMediaUploadState({ inProgress: false, progress: 0, label: '', error: msg });
      showToast({ type: 'error', title: 'Screenshot upload failed', message: msg });
    }
  };

  const handleVideoUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || mediaUploadState.inProgress) return;
    const errMsg = validateClientFile(file, 'VIDEO');
    if (errMsg) {
      setMediaUploadState({ inProgress: false, progress: 0, label: '', error: errMsg });
      showToast({ type: 'error', title: 'Invalid video', message: errMsg });
      return;
    }
    setMediaUploadState({ inProgress: true, progress: 0, label: 'Uploading demo video…', error: '' });
    try {
      const res = await uploadStorageFile('VIDEO', file, {
        onProgress: (pct) => setMediaUploadState((prev) => ({ ...prev, progress: pct })),
      });
      if (res.storagePath) {
        setUnsavedProjectPaths((prev) => [...prev, res.storagePath]);
      }
      setFormData((prev) => ({
        ...prev,
        videoUrl: res.url,
        videoStoragePath: res.storagePath,
      }));
      setMediaUploadState({ inProgress: false, progress: 100, label: '', error: '' });
    } catch (err) {
      const msg = err?.message || 'Unable to upload demo video.';
      setMediaUploadState({ inProgress: false, progress: 0, label: '', error: msg });
      showToast({ type: 'error', title: 'Video upload failed', message: msg });
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    if (!currentUser || currentUser.id !== pendingDelete.ownerId) {
      showToast({
        type: 'error',
        title: 'Action not allowed',
        message: 'Only the project creator can delete this project.',
      });
      setPendingDelete(null);
      return;
    }
    try {
      await deleteProject(pendingDelete.id);
      showToast({
        type: 'info',
        title: 'Project deleted',
        message: `"${pendingDelete.title}" was removed from the showcase.`,
      });
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Unable to delete project',
        message: error?.message || 'The project could not be deleted.',
      });
    } finally {
      setPendingDelete(null);
    }
  };

  const errorEntries = Object.entries(errors);

  return (
    <section className="page-section">
      <PageMeta
        title="Student Projects"
        description="Explore student-built campus software, IoT hardware, and AI tools with source repositories and live deployments."
      />
      <div className="container">
        <h1 className="sr-only">Student Projects</h1>

        <div className="filter-bar-toolbar">
          <div className="filter-bar" role="group" aria-label="Filter projects by domain">
            {domains.map((domain) => (
              <button
                key={domain}
                type="button"
                className={`btn btn-sm ${domainFilter === domain ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setDomainFilter(domain)}
                aria-pressed={domainFilter === domain}
              >
                {domain}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              if (showPublishForm) {
                setShowPublishForm(false);
                setEditingProjectId(null);
                setFormData(EMPTY_PROJECT_FORM);
                setDraftAlumniName('');
                setErrors({});
              } else {
                setEditingProjectId(null);
                setFormData(EMPTY_PROJECT_FORM);
                setDraftAlumniName('');
                setErrors({});
                setShowPublishForm(true);
              }
              setSubmitSuccess(null);
            }}
          >
            {showPublishForm
              ? editingProjectId
                ? 'Close Edit Form'
                : 'Close Publish Form'
              : 'Publish a Project'}
          </button>
        </div>

        {showPublishForm && (
          <section
            ref={publishPanelRef}
            className="card publish-panel"
            aria-labelledby="publish-project-heading"
          >
            <h2 id="publish-project-heading">
              {editingProjectId ? 'Edit Campus Project' : 'Publish New Campus Project'}
            </h2>
            {submitSuccess ? (
              <div className="form-success-card" role="status">
                <h3>
                  {submitMode === 'edit'
                    ? 'Project Updated Successfully'
                    : 'Project Published Successfully'}
                </h3>
                <p>
                  <strong>{submitSuccess.title}</strong>{' '}
                  {submitMode === 'edit' ? 'has been updated' : 'has been added to the showcase'} under{' '}
                  {submitSuccess.domain}.
                </p>
                <div className="card-actions-row">
                  <Link to={`/projects/${submitSuccess.id}`} className="btn btn-primary">
                    View Project Page
                  </Link>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => {
                      setSubmitSuccess(null);
                      setShowPublishForm(false);
                    }}
                  >
                    Continue Browsing
                  </button>
                </div>
              </div>
            ) : (
              <form className="form-stack" onSubmit={handlePublishSubmit} noValidate>
                {errorEntries.length > 0 && (
                  <div className="error-summary" role="alert">
                    <h3>Please fix {errorEntries.length} form error(s):</h3>
                    <ul>
                      {errorEntries.map(([field, msg]) => (
                        <li key={field}>{msg}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="two-col-grid">
                  <div className="form-field">
                    <label htmlFor="proj-title" className="form-label">
                      Project Title
                    </label>
                    <input
                      ref={fieldRefs.title}
                      id="proj-title"
                      type="text"
                      className={`form-input ${errors.title ? 'input-invalid' : ''}`}
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      aria-invalid={Boolean(errors.title)}
                      aria-describedby={errors.title ? 'proj-title-err' : undefined}
                      placeholder="Campus Library Seat Tracker"
                    />
                    {errors.title && (
                      <span id="proj-title-err" className="field-error">
                        {errors.title}
                      </span>
                    )}
                  </div>

                  <div className="form-field">
                    <label htmlFor="proj-domain" className="form-label">
                      Domain
                    </label>
                    <input
                      ref={fieldRefs.domain}
                      id="proj-domain"
                      type="text"
                      className={`form-input ${errors.domain ? 'input-invalid' : ''}`}
                      value={formData.domain}
                      onChange={(e) => setFormData({ ...formData, domain: e.target.value })}
                      aria-invalid={Boolean(errors.domain)}
                      aria-describedby={errors.domain ? 'proj-domain-err' : undefined}
                      placeholder="e.g. Campus Utility, IoT & Hardware, EdTech & AI"
                    />
                    {errors.domain && (
                      <span id="proj-domain-err" className="field-error">
                        {errors.domain}
                      </span>
                    )}
                  </div>
                </div>

                <div className="form-field">
                  <label htmlFor="proj-summary" className="form-label">
                    Short Summary
                  </label>
                  <input
                    ref={fieldRefs.summary}
                    id="proj-summary"
                    type="text"
                    className={`form-input ${errors.summary ? 'input-invalid' : ''}`}
                    value={formData.summary}
                    onChange={(e) => setFormData({ ...formData, summary: e.target.value })}
                    aria-invalid={Boolean(errors.summary)}
                    aria-describedby={errors.summary ? 'proj-summary-err' : undefined}
                    placeholder="Live occupancy counters for quiet reading rooms."
                  />
                  {errors.summary && (
                    <span id="proj-summary-err" className="field-error">
                      {errors.summary}
                    </span>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="proj-description" className="form-label">
                    Detailed Description
                  </label>
                  <textarea
                    ref={fieldRefs.description}
                    id="proj-description"
                    className={`form-textarea ${errors.description ? 'input-invalid' : ''}`}
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    aria-invalid={Boolean(errors.description)}
                    aria-describedby={errors.description ? 'proj-desc-err' : undefined}
                    placeholder="Explain the campus problem, architecture, and outcomes..."
                  />
                  {errors.description && (
                    <span id="proj-desc-err" className="field-error">
                      {errors.description}
                    </span>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="proj-stack" className="form-label">
                    Tech Stack (comma-separated)
                  </label>
                  <input
                    ref={fieldRefs.techStack}
                    id="proj-stack"
                    type="text"
                    className={`form-input ${errors.techStack ? 'input-invalid' : ''}`}
                    value={formData.techStack}
                    onChange={(e) => setFormData({ ...formData, techStack: e.target.value })}
                    aria-invalid={Boolean(errors.techStack)}
                    aria-describedby={errors.techStack ? 'proj-stack-err' : undefined}
                    placeholder="React, Node.js, PostgreSQL"
                  />
                  {errors.techStack && (
                    <span id="proj-stack-err" className="field-error">
                      {errors.techStack}
                    </span>
                  )}
                </div>

                <div className="two-col-grid">
                  <div className="form-field">
                    <label htmlFor="proj-github" className="form-label">
                      GitHub Repository URL
                    </label>
                    <input
                      ref={fieldRefs.githubUrl}
                      id="proj-github"
                      type="url"
                      className={`form-input ${errors.githubUrl ? 'input-invalid' : ''}`}
                      value={formData.githubUrl}
                      onChange={(e) => setFormData({ ...formData, githubUrl: e.target.value })}
                      aria-invalid={Boolean(errors.githubUrl)}
                      aria-describedby={errors.githubUrl ? 'proj-github-err' : undefined}
                      placeholder="https://github.com/vistara/library-seats"
                    />
                    {errors.githubUrl && (
                      <span id="proj-github-err" className="field-error">
                        {errors.githubUrl}
                      </span>
                    )}
                  </div>

                  <div className="form-field">
                    <label htmlFor="proj-deploy" className="form-label">
                      Live Deployment URL
                    </label>
                    <input
                      ref={fieldRefs.deploymentUrl}
                      id="proj-deploy"
                      type="url"
                      className={`form-input ${errors.deploymentUrl ? 'input-invalid' : ''}`}
                      value={formData.deploymentUrl}
                      onChange={(e) => setFormData({ ...formData, deploymentUrl: e.target.value })}
                      aria-invalid={Boolean(errors.deploymentUrl)}
                      aria-describedby={errors.deploymentUrl ? 'proj-deploy-err' : undefined}
                      placeholder="https://seats.vistara.edu.in"
                    />
                    {errors.deploymentUrl && (
                      <span id="proj-deploy-err" className="field-error">
                        {errors.deploymentUrl}
                      </span>
                    )}
                  </div>
                </div>

                {!isAlumni && (
                <div className="form-field">
                  <span className="form-label">
                    Alumni Support — Mentored by / Guided by / Funded by{' '}
                    <span className="field-optional">(Optional)</span>
                  </span>
                  <p className="field-hint" style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>
                    Credit any alumni mentor, guide, or funder supporting this project. Alumni can also join your project directly after it is published.
                  </p>
                  <div className="project-join-role-pills" role="group" aria-label="Alumni support role" style={{ marginBottom: '0.6rem' }}>
                    {ALUMNI_PROJECT_ROLES.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`btn btn-sm ${draftSupportRole === opt.value ? 'btn-primary' : 'btn-outline'}`}
                        aria-pressed={draftSupportRole === opt.value}
                        onClick={() => setDraftSupportRole(opt.value)}
                      >
                        <span aria-hidden="true">{opt.icon}</span> {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="skill-input-row">
                    <input
                      id="proj-alumni-support-name"
                      type="text"
                      list="vistara-alumni-names"
                      className="form-input"
                      placeholder="Select or type alumni name (e.g. Aarav Mehta)"
                      value={draftAlumniName}
                      onChange={(e) => setDraftAlumniName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddSupportEntry();
                        }
                      }}
                    />
                    <datalist id="vistara-alumni-names">
                      {(alumni || []).map((person) => (
                        <option key={person.id} value={person.name}>
                          {person.role} · {person.company}
                        </option>
                      ))}
                    </datalist>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={handleAddSupportEntry}
                    >
                      + Add
                    </button>
                  </div>
                  {formData.alumniSupport.length > 0 && (
                    <div className="project-support-badges" style={{ marginTop: '0.6rem' }}>
                      {formData.alumniSupport.map((entry, idx) => (
                        <span
                          key={`${entry.name}-${entry.roleType}-${idx}`}
                          className="project-support-badge"
                        >
                          <span>
                            {entry.roleType} <strong>{entry.name}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveSupportEntry(idx)}
                            aria-label={`Remove ${entry.roleType} ${entry.name}`}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: 'inherit',
                              cursor: 'pointer',
                              fontWeight: 700,
                              padding: '0 0.15rem',
                            }}
                          >
                            &times;
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                )}

                <div className="form-field">
                  <label className="form-label">
                    Project Screenshot (optional)
                  </label>
                  <p className="field-hint" style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>
                    Upload a screenshot of your project. If not provided, the card will show without an image.
                  </p>
                  {formData.thumbnail ? (
                    <div className="screenshot-preview-wrap">
                      <img
                        src={formData.thumbnail}
                        alt="Project screenshot preview"
                        className="screenshot-preview-img"
                      />
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => {
                          if (formData.thumbnailStoragePath && unsavedProjectPaths.includes(formData.thumbnailStoragePath)) {
                            void deleteStorageObject('vistara-public', formData.thumbnailStoragePath);
                            setUnsavedProjectPaths((p) => p.filter((x) => x !== formData.thumbnailStoragePath));
                          }
                          setFormData((prev) => ({ ...prev, thumbnail: '', thumbnailStoragePath: '' }));
                          if (screenshotInputRef.current) screenshotInputRef.current.value = '';
                        }}
                      >
                        ✕ Remove Thumbnail
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-outline screenshot-upload-btn"
                      disabled={mediaUploadState.inProgress}
                      onClick={() => screenshotInputRef.current?.click()}
                    >
                      📷 Upload Thumbnail ({STORAGE_LIMITS.PROJECT_THUMBNAIL.description})
                    </button>
                  )}
                  <input
                    ref={screenshotInputRef}
                    type="file"
                    accept={STORAGE_LIMITS.PROJECT_THUMBNAIL.accept}
                    style={{ display: 'none' }}
                    onChange={handleScreenshotUpload}
                  />
                </div>

                <div className="form-field">
                  <span className="form-label">
                    Project Screenshots / Gallery <span className="field-optional">(optional, multiple)</span>
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={mediaUploadState.inProgress}
                      onClick={() => galleryInputRef.current?.click()}
                    >
                      🖼️ Upload Screenshots ({STORAGE_LIMITS.PROJECT_SCREENSHOT.description})
                    </button>
                    <input
                      ref={galleryInputRef}
                      type="file"
                      multiple
                      accept={STORAGE_LIMITS.PROJECT_SCREENSHOT.accept}
                      style={{ display: 'none' }}
                      onChange={handleGalleryScreenshotsUpload}
                    />
                  </div>
                  {mediaUploadState.inProgress && (
                    <p className="field-hint" role="status" style={{ marginTop: '0.35rem' }}>
                      {mediaUploadState.label} {mediaUploadState.progress}%
                    </p>
                  )}
                  {mediaUploadState.error && (
                    <span className="field-error" role="alert" style={{ display: 'block', marginTop: '0.35rem' }}>
                      {mediaUploadState.error}
                    </span>
                  )}
                  {Array.isArray(formData.screenshots) && formData.screenshots.length > 0 && (
                    <div style={{ display: 'grid', gap: '0.5rem', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', marginTop: '0.5rem' }}>
                      {formData.screenshots.map((shot, idx) => (
                        <div key={`proj-shot-${idx}`} className="screenshot-preview-wrap">
                          <img
                            src={shot.url}
                            alt={shot.fileName || `Screenshot ${idx + 1}`}
                            className="screenshot-preview-img"
                          />
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              if (shot.storagePath && unsavedProjectPaths.includes(shot.storagePath)) {
                                void deleteStorageObject('vistara-public', shot.storagePath);
                                setUnsavedProjectPaths((p) => p.filter((x) => x !== shot.storagePath));
                              }
                              setFormData((prev) => ({
                                ...prev,
                                screenshots: prev.screenshots.filter((_, sIdx) => sIdx !== idx),
                              }));
                            }}
                          >
                            ✕ Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="proj-video-url" className="form-label">
                    Project Demo Video / Link <span className="field-optional">(optional)</span>
                  </label>
                  <p
                    className="field-hint"
                    style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}
                  >
                    Upload a video file or paste a video link such as a YouTube unlisted URL.
                  </p>
                  <div className="project-video-controls">
                    <div className="skill-input-row">
                      <input
                        ref={fieldRefs.videoUrl}
                        id="proj-video-url"
                        type="text"
                        inputMode="url"
                        className={`form-input ${errors.videoUrl ? 'input-invalid' : ''}`}
                        placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/... (e.g. YouTube unlisted link)"
                        value={
                          formData.videoUrl && !formData.videoUrl.startsWith('data:video/')
                            ? formData.videoUrl
                            : ''
                        }
                        onChange={(e) =>
                          setFormData((prev) => ({ ...prev, videoUrl: e.target.value }))
                        }
                        aria-invalid={Boolean(errors.videoUrl)}
                        aria-describedby={errors.videoUrl ? 'proj-video-err' : undefined}
                      />
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => videoInputRef.current?.click()}
                      >
                        🎥 Upload Video
                      </button>
                    </div>
                    {errors.videoUrl && (
                      <span id="proj-video-err" className="field-error">
                        {errors.videoUrl}
                      </span>
                    )}
                    <input
                      ref={videoInputRef}
                      type="file"
                      accept={STORAGE_LIMITS.VIDEO.accept}
                      style={{ display: 'none' }}
                      onChange={handleVideoUpload}
                    />
                    {formData.videoUrl && !errors.videoUrl && (
                      <div className="screenshot-preview-wrap">
                        <ProjectVideoPlayer
                          videoUrl={formData.videoUrl}
                          title={formData.title || 'Project video preview'}
                          compact
                        />
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            if (formData.videoStoragePath && unsavedProjectPaths.includes(formData.videoStoragePath)) {
                              void deleteStorageObject('vistara-public', formData.videoStoragePath);
                              setUnsavedProjectPaths((p) => p.filter((x) => x !== formData.videoStoragePath));
                            }
                            setFormData((prev) => ({ ...prev, videoUrl: '', videoStoragePath: '' }));
                            if (videoInputRef.current) videoInputRef.current.value = '';
                          }}
                        >
                          ✕ Remove Video
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="card-actions-row">
                  <button type="submit" className="btn btn-primary">
                    {editingProjectId ? 'Save Changes' : 'Publish Project'}
                  </button>
                  {editingProjectId && (
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => {
                        setEditingProjectId(null);
                        setFormData(EMPTY_PROJECT_FORM);
                        setDraftAlumniName('');
                        setErrors({});
                        setShowPublishForm(false);
                      }}
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>
              </form>
            )}
          </section>
        )}

        {projectLoading ? (
          <div className="card-grid" role="status" aria-label="Loading projects">
            <SkeletonCard hasImage />
            <SkeletonCard hasImage />
            <SkeletonCard hasImage />
          </div>
        ) : projectError ? (
          <div className="card" role="alert">
            <h2>Unable to load projects</h2>
            <p className="card-muted">{projectError}</p>
            <button type="button" className="btn btn-primary" onClick={refreshProjects}>
              Try Again
            </button>
          </div>
        ) : visibleProjects.length === 0 ? (
          <div className="card">
            <h2>No projects in this category yet</h2>
            <p className="card-muted">
              Select All domains above or publish a new project using the button at the top.
            </p>
          </div>
        ) : (
          <div className="card-grid">
            {visibleProjects.map((project) => (
              <article key={project.id} className="card card-interactive">
                {project.thumbnail && (
                  <img
                    src={project.thumbnail}
                    alt={`${project.title} preview`}
                    width="640"
                    height="400"
                    loading="lazy"
                    className="project-card-thumb"
                  />
                )}
                {project.videoUrl && (
                  <ProjectVideoPlayer
                    videoUrl={project.videoUrl}
                    title={`${project.title} demo video`}
                    compact
                  />
                )}
                <div className="project-domain-row">
                  <span className="project-domain-label">Domain</span>
                  <span className="tag">{project.domain || 'General'}</span>
                </div>
                <h2 className="card-heading">
                  <Link to={`/projects/${project.id}`}>{project.title}</Link>
                </h2>
                <p className="card-muted">{project.summary}</p>
                <div className="tag-list">
                  {project.techStack.map((tech) => (
                    <span key={tech} className="tag">
                      {tech}
                    </span>
                  ))}
                </div>
                <div className="project-links-compact">
                  <div className="link-row">
                    <a href={project.githubUrl} target="_blank" rel="noopener noreferrer">
                      GitHub Repo
                    </a>
                    <CopyButton text={project.githubUrl} label="Copy GitHub URL" />
                  </div>
                  <div className="link-row">
                    <a href={project.deploymentUrl} target="_blank" rel="noopener noreferrer">
                      Live Demo
                    </a>
                    <CopyButton text={project.deploymentUrl} label="Copy deployment URL" />
                  </div>
                </div>
                <ProjectAlumniSupport project={project} compact />
                <div className="card-actions-row">
                  <ProjectLikeButton project={project} />
                  <Link to={`/projects/${project.id}`} className="btn btn-primary btn-sm">
                    Inspect Project
                  </Link>
                  {currentUser && project.ownerId && currentUser.id === project.ownerId && (
                    <>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => populateFormForEdit(project)}
                      >
                        Edit Project
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setPendingDelete(project)}
                      >
                        Delete Project
                      </button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={Boolean(pendingDelete)}
        title="Delete project?"
        message={
          pendingDelete
            ? `Permanently delete "${pendingDelete.title}" from the Vistara showcase? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Project"
        cancelLabel="Keep Project"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </section>
  );
}
