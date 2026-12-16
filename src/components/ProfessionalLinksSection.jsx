import { useState, useEffect, useRef } from 'react';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import {
  normalizeHttpUrl,
  validateLinkedInUrl,
  validateGitHubUrl,
  validatePortfolioUrl,
  validateResumeUrl,
  validateResumeFile,
  formatFileSize,
  dataUrlToBlobUrl,
} from '../utils/professionalLinks';
import './ProfessionalLinksSection.css';

function LinkedInIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77Z" />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2A10 10 0 0 0 2 12c0 4.42 2.87 8.17 6.84 9.5.5.08.66-.23.66-.5v-1.69c-2.77.6-3.36-1.34-3.36-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.87 1.52 2.34 1.07 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.92 0-1.11.38-2 1.03-2.71-.1-.25-.45-1.29.1-2.64 0 0 .84-.27 2.75 1.02.79-.22 1.65-.33 2.5-.33.85 0 1.71.11 2.5.33 1.91-1.29 2.75-1.02 2.75-1.02.55 1.35.2 2.39.1 2.64.65.71 1.03 1.6 1.03 2.71 0 3.82-2.34 4.66-4.57 4.91.36.31.69.92.69 1.85V21c0 .27.16.59.67.5C19.14 20.16 22 16.42 22 12A10 10 0 0 0 12 2Z" />
    </svg>
  );
}

function ResumeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="8" y1="13" x2="16" y2="13" />
      <line x1="8" y1="17" x2="13" y2="17" />
    </svg>
  );
}

function PortfolioIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </svg>
  );
}

export function ProfessionalLinksSection({
  profile,
  isOwner = false,
  allowEdit = true,
  showResume = true,
  isLoading = false,
  onSaved,
}) {
  const { updateProfessionalLinks, uploadStudentResume } = useAppData();
  const { showToast } = useToast();

  const savedLinkedin = (profile?.linkedinUrl || '').trim();
  const savedGithub = (profile?.githubUrl || '').trim();
  const savedPortfolio = (profile?.portfolioUrl || '').trim();
  const savedResumeUrl = (profile?.resumeUrl || '').trim();
  const savedResumeName = (profile?.resumeName || '').trim();
  const savedResumeSize = Number(profile?.resumeSize || 0);
  const isSavedResumeExternal = /^https?:\/\//i.test(savedResumeUrl);

  const [isEditing, setIsEditing] = useState(false);
  const [draftLinkedin, setDraftLinkedin] = useState(savedLinkedin);
  const [draftGithub, setDraftGithub] = useState(savedGithub);
  const [draftPortfolio, setDraftPortfolio] = useState(savedPortfolio);
  const [resumeMode, setResumeMode] = useState(isSavedResumeExternal ? 'url' : 'file');
  const [draftResumeExternalUrl, setDraftResumeExternalUrl] = useState(
    isSavedResumeExternal ? savedResumeUrl : ''
  );
  const [draftResume, setDraftResume] = useState({
    url: isSavedResumeExternal ? '' : savedResumeUrl,
    name: isSavedResumeExternal ? '' : savedResumeName,
    size: isSavedResumeExternal ? 0 : savedResumeSize,
  });

  const [touched, setTouched] = useState({
    linkedin: false,
    github: false,
    portfolio: false,
    resumeUrl: false,
  });
  const [uploadState, setUploadState] = useState({
    inProgress: false,
    progress: 0,
    fileName: '',
    fileSize: 0,
    error: '',
    lastFile: null,
  });
  const [saveState, setSaveState] = useState({ inProgress: false, error: '' });

  const fileInputRef = useRef(null);
  const linkedinInputRef = useRef(null);
  const githubInputRef = useRef(null);
  const portfolioInputRef = useRef(null);
  const resumeUrlInputRef = useRef(null);

  const resetDraftsFromSaved = () => {
    const ext = /^https?:\/\//i.test(savedResumeUrl);
    setDraftLinkedin(savedLinkedin);
    setDraftGithub(savedGithub);
    setDraftPortfolio(savedPortfolio);
    setResumeMode(ext ? 'url' : 'file');
    setDraftResumeExternalUrl(ext ? savedResumeUrl : '');
    setDraftResume({
      url: ext ? '' : savedResumeUrl,
      name: ext ? '' : savedResumeName,
      size: ext ? 0 : savedResumeSize,
    });
  };

  // Sync drafts when profile changes outside edit mode
  useEffect(() => {
    if (!isEditing) {
      resetDraftsFromSaved();
    }
  }, [
    savedLinkedin,
    savedGithub,
    savedPortfolio,
    savedResumeUrl,
    savedResumeName,
    savedResumeSize,
    isEditing,
  ]);

  // Convert data URLs to Blob URLs so opening in a new tab works reliably across browsers
  const activeFileUrl = isEditing ? draftResume.url : (isSavedResumeExternal ? '' : savedResumeUrl);
  const [blobPreviewUrl, setBlobPreviewUrl] = useState(null);

  useEffect(() => {
    if (!activeFileUrl || !activeFileUrl.startsWith('data:')) {
      setBlobPreviewUrl(null);
      return undefined;
    }
    const created = dataUrlToBlobUrl(activeFileUrl);
    setBlobPreviewUrl(created);
    return () => {
      if (created) URL.revokeObjectURL(created);
    };
  }, [activeFileUrl]);

  const fileResumeHref = blobPreviewUrl || activeFileUrl;
  const activeFileName = isEditing ? draftResume.name : savedResumeName;
  const isPdfResume =
    (activeFileName || '').toLowerCase().endsWith('.pdf') ||
    activeFileUrl.startsWith('data:application/pdf');

  const linkedinError = validateLinkedInUrl(draftLinkedin);
  const githubError = validateGitHubUrl(draftGithub);
  const portfolioError = validatePortfolioUrl(draftPortfolio);
  const resumeUrlError =
    showResume && resumeMode === 'url' ? validateResumeUrl(draftResumeExternalUrl) : '';

  const showLinkedinError = Boolean(
    linkedinError && (touched.linkedin || draftLinkedin.trim().length > 0)
  );
  const showGithubError = Boolean(
    githubError && (touched.github || draftGithub.trim().length > 0)
  );
  const showPortfolioError = Boolean(
    portfolioError && (touched.portfolio || draftPortfolio.trim().length > 0)
  );
  const showResumeUrlError = Boolean(
    showResume &&
      resumeUrlError &&
      (touched.resumeUrl || draftResumeExternalUrl.trim().length > 0)
  );

  const effectiveResumeUrl = showResume
    ? resumeMode === 'url'
      ? normalizeHttpUrl(draftResumeExternalUrl)
      : draftResume.url
    : '';
  const effectiveResumeName = showResume && resumeMode !== 'url' ? draftResume.name : '';
  const effectiveResumeSize = showResume && resumeMode !== 'url' ? draftResume.size : 0;

  const isDirty =
    normalizeHttpUrl(draftLinkedin) !== normalizeHttpUrl(savedLinkedin) ||
    normalizeHttpUrl(draftGithub) !== normalizeHttpUrl(savedGithub) ||
    normalizeHttpUrl(draftPortfolio) !== normalizeHttpUrl(savedPortfolio);

  const canSave =
    isOwner &&
    isEditing &&
    isDirty &&
    !linkedinError &&
    !githubError &&
    !portfolioError &&
    !saveState.inProgress;

  const hasSavedAny = Boolean(
    savedLinkedin || savedGithub || (showResume && savedResumeUrl) || savedPortfolio
  );

  // Read-only viewers see nothing if the student hasn't filled in any Professional Links
  if (!isOwner && !isLoading && !hasSavedAny) {
    return null;
  }

  const startEdit = () => {
    if (!isOwner) return;
    resetDraftsFromSaved();
    setTouched({ linkedin: false, github: false, portfolio: false, resumeUrl: false });
    setUploadState({
      inProgress: false,
      progress: 0,
      fileName: '',
      fileSize: 0,
      error: '',
      lastFile: null,
    });
    setSaveState({ inProgress: false, error: '' });
    setIsEditing(true);
  };

  const handleCancel = () => {
    resetDraftsFromSaved();
    setUploadState({
      inProgress: false,
      progress: 0,
      fileName: '',
      fileSize: 0,
      error: '',
      lastFile: null,
    });
    setSaveState({ inProgress: false, error: '' });
    setIsEditing(false);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!isOwner || !profile?.id) return;

    setTouched({ linkedin: true, github: true, portfolio: true, resumeUrl: false });
    if (linkedinError) {
      linkedinInputRef.current?.focus();
      return;
    }
    if (githubError) {
      githubInputRef.current?.focus();
      return;
    }
    if (portfolioError) {
      portfolioInputRef.current?.focus();
      return;
    }
    if (!canSave) return;

    setSaveState({ inProgress: true, error: '' });
    try {
      const updated = await updateProfessionalLinks(profile.id, {
        linkedinUrl: normalizeHttpUrl(draftLinkedin),
        githubUrl: normalizeHttpUrl(draftGithub),
        portfolioUrl: normalizeHttpUrl(draftPortfolio),
      });
      setSaveState({ inProgress: false, error: '' });
      setIsEditing(false);
      if (onSaved) onSaved(updated);
      showToast({
        type: 'success',
        title: 'Professional Links saved',
        message: 'Your LinkedIn, GitHub, and portfolio links are now up to date.',
      });
    } catch (err) {
      const message = err?.message || 'Unable to save Professional Links. Please try again.';
      setSaveState({ inProgress: false, error: message });
      showToast({
        type: 'error',
        title: 'Save failed',
        message,
      });
    }
  };

  return (
    <section
      className="profile-edit-subcard pro-links-subcard no-print"
      aria-labelledby="professional-links-heading"
    >
      <div className="profile-subcard-header">
        <div>
          <h2 id="professional-links-heading" className="profile-subcard-title">
            Professional Links
          </h2>
          {isOwner && (
            <p className="card-muted">
              {showResume
                ? 'Share your LinkedIn, GitHub, resume, and portfolio with recruiters and hackathon organizers.'
                : 'Share your LinkedIn, GitHub, and portfolio links with students and peers.'}
            </p>
          )}
        </div>
        {isOwner && allowEdit && !isLoading && !isEditing && (
          <button type="button" className="btn btn-outline btn-sm" onClick={startEdit}>
            Edit
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="pro-links-skeleton" role="status" aria-label="Loading professional links">
          <span className="sr-only">Loading professional links...</span>
          <div className="skeleton-box pro-links-skeleton-btn" aria-hidden="true" />
          <div className="skeleton-box pro-links-skeleton-btn" aria-hidden="true" />
          <div className="skeleton-box pro-links-skeleton-btn" aria-hidden="true" />
        </div>
      ) : isOwner && isEditing ? (
        <form className="pro-links-edit-form" onSubmit={handleSave} noValidate>
          {saveState.error && (
            <div className="error-summary" role="alert">
              <p style={{ margin: 0, fontWeight: 600 }}>{saveState.error}</p>
            </div>
          )}

          <div className="two-col-grid">
            <div className="form-field">
              <label htmlFor="pro-linkedin-url" className="form-label">
                LinkedIn Profile URL
              </label>
              <input
                ref={linkedinInputRef}
                id="pro-linkedin-url"
                type="text"
                inputMode="url"
                className={`form-input ${showLinkedinError ? 'input-invalid' : ''}`}
                placeholder="https://www.linkedin.com/in/your-handle"
                value={draftLinkedin}
                onChange={(e) => setDraftLinkedin(e.target.value)}
                onBlur={() => setTouched((prev) => ({ ...prev, linkedin: true }))}
                aria-invalid={showLinkedinError}
                aria-describedby={showLinkedinError ? 'pro-linkedin-err' : 'pro-linkedin-hint'}
              />
              <p id="pro-linkedin-hint" className="pro-links-helper">
                Must be a full URL containing <code>linkedin.com/in/</code>.
              </p>
              {showLinkedinError && (
                <span id="pro-linkedin-err" className="field-error" role="alert">
                  {linkedinError}
                </span>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="pro-github-url" className="form-label">
                GitHub URL
              </label>
              <input
                ref={githubInputRef}
                id="pro-github-url"
                type="text"
                inputMode="url"
                className={`form-input ${showGithubError ? 'input-invalid' : ''}`}
                placeholder="https://github.com/your-handle"
                value={draftGithub}
                onChange={(e) => setDraftGithub(e.target.value)}
                onBlur={() => setTouched((prev) => ({ ...prev, github: true }))}
                aria-invalid={showGithubError}
                aria-describedby={showGithubError ? 'pro-github-err' : 'pro-github-hint'}
              />
              <p id="pro-github-hint" className="pro-links-helper">
                Full URL starting with <code>https://</code> or <code>http://</code>.
              </p>
              {showGithubError && (
                <span id="pro-github-err" className="field-error" role="alert">
                  {githubError}
                </span>
              )}
            </div>
          </div>

          {showResume && (
          <div className="form-field">
            <span className="form-label" id="pro-resume-label">
              Resume (PDF Upload)
            </span>
            <div className="pro-resume-box" aria-labelledby="pro-resume-label">
              <div className="pro-resume-btn-row">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled
                  aria-disabled="true"
                >
                  Upload Resume (Coming Soon)
                </button>
                <span className="pro-links-helper">
                  Resume file storage is deferred and will be enabled in a future phase. You can still share a link in your Portfolio URL below.
                </span>
              </div>
            </div>
          </div>
          )}

          <div className="form-field">
            <label htmlFor="pro-portfolio-url" className="form-label">
              Portfolio Link <span className="field-optional">(Optional)</span>
            </label>
            <input
              ref={portfolioInputRef}
              id="pro-portfolio-url"
              type="text"
              inputMode="url"
              className={`form-input ${showPortfolioError ? 'input-invalid' : ''}`}
              placeholder="https://yourportfolio.dev"
              value={draftPortfolio}
              onChange={(e) => setDraftPortfolio(e.target.value)}
              onBlur={() => setTouched((prev) => ({ ...prev, portfolio: true }))}
              aria-invalid={showPortfolioError}
              aria-describedby={showPortfolioError ? 'pro-portfolio-err' : 'pro-portfolio-hint'}
            />
            <p id="pro-portfolio-hint" className="pro-links-helper">
              {showResume
                ? 'You can provide a resume (file or URL), a portfolio link, or both.'
                : 'Full URL starting with https:// or http:// (or your custom domain).'}
            </p>
            {showPortfolioError && (
              <span id="pro-portfolio-err" className="field-error" role="alert">
                {portfolioError}
              </span>
            )}
          </div>

          <div className="pro-links-footer-actions">
            <button type="submit" className="btn btn-primary btn-sm" disabled={!canSave}>
              {saveState.inProgress ? 'Saving...' : 'Save'}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleCancel}
              disabled={saveState.inProgress}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : hasSavedAny ? (
        <div className="pro-links-actions-grid">
          {savedLinkedin && (
            <a
              href={normalizeHttpUrl(savedLinkedin)}
              target="_blank"
              rel="noopener noreferrer"
              className="pro-link-btn"
            >
              <LinkedInIcon />
              <span>LinkedIn</span>
            </a>
          )}
          {savedGithub && (
            <a
              href={normalizeHttpUrl(savedGithub)}
              target="_blank"
              rel="noopener noreferrer"
              className="pro-link-btn"
            >
              <GitHubIcon />
              <span>GitHub</span>
            </a>
          )}
          {showResume && savedResumeUrl && (
            <a
              href={isSavedResumeExternal ? savedResumeUrl : fileResumeHref}
              target="_blank"
              rel="noopener noreferrer"
              download={
                isSavedResumeExternal || isPdfResume
                  ? undefined
                  : (savedResumeName || 'resume')
              }
              className="pro-link-btn"
            >
              <ResumeIcon />
              <span>Resume</span>
              {!isSavedResumeExternal && (savedResumeName || savedResumeSize > 0) && (
                <span className="pro-link-meta">
                  ({[savedResumeName, formatFileSize(savedResumeSize)].filter(Boolean).join(' · ')})
                </span>
              )}
            </a>
          )}
          {savedPortfolio && (
            <a
              href={normalizeHttpUrl(savedPortfolio)}
              target="_blank"
              rel="noopener noreferrer"
              className="pro-link-btn"
            >
              <PortfolioIcon />
              <span>Portfolio</span>
            </a>
          )}
        </div>
      ) : (
        isOwner && (
          <p className="empty-subtext">
            {showResume
              ? 'Add your LinkedIn, GitHub, resume, and portfolio to stand out to recruiters and hackathon organizers.'
              : 'Add your LinkedIn, GitHub, and portfolio links so students and peers can connect with you.'}
          </p>
        )
      )}
    </section>
  );
}
