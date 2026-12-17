import { useState, useEffect, useCallback } from 'react';
import { useParams, useLocation, useNavigate, Link } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { CopyButton } from '../components/CopyButton';
import { ConfirmModal } from '../components/ConfirmModal';
import { ProfessionalLinksSection } from '../components/ProfessionalLinksSection';
import { AlumniPostInteractions } from '../components/AlumniPostInteractions';
import { PostHashtags } from '../components/AlumniPostTagPicker';
import { AlumniVerificationBadge } from '../components/AlumniVerificationBadge';
import { useAppData, getVisibilityBadgeLabel } from '../context/AppDataContext';
import { useConnections } from '../context/ConnectionContext';
import { useToast } from '../hooks/useToast';
import {
  getStudentProfileById,
  getAlumniProfileById,
} from '../services/profileService';
import * as feedService from '../services/feedService';
import { formatDateTime, formatLastUpdated, isTeammateRequestActive } from '../utils/dateFormat';
import './ProfileDetailPage.css';

export function ProfileDetailPage({ kind }) {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { currentUser, projects, refreshProjects } = useAppData();
  const {
    canManage: canManageConnections,
    getConnectionState,
    refreshConnectionStatus,
    sendRequest,
    acceptRequest,
    removeConnection,
  } = useConnections();
  const { showToast } = useToast();
  const isCommunityViewer = currentUser?.role === 'community';
  const communityBackTarget = location.state?.from || '/profile?section=members';

  const [person, setPerson] = useState(null);
  const [status, setStatus] = useState('loading'); // 'loading' | 'loaded' | 'not-found' | 'error'
  const [errorMessage, setErrorMessage] = useState('');
  const [authorPosts, setAuthorPosts] = useState([]);
  const [authorPostsError, setAuthorPostsError] = useState('');
  const [connectionStatusLoading, setConnectionStatusLoading] = useState(false);
  const [connectionStatusError, setConnectionStatusError] = useState('');
  const [connectionStatusFor, setConnectionStatusFor] = useState('');

  useEffect(() => {
    if (kind === 'student') {
      void refreshProjects();
    }
  }, [kind, refreshProjects]);
  const [connectionActionLoading, setConnectionActionLoading] = useState(false);
  const [confirmConnectionRemoval, setConfirmConnectionRemoval] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!id) {
      setPerson(null);
      setStatus('not-found');
      return;
    }

    setStatus('loading');
    setErrorMessage('');

    try {
      const fetched =
        kind === 'alumni'
          ? await getAlumniProfileById(id)
          : await getStudentProfileById(id);

      if (!fetched) {
        setPerson(null);
        setStatus('not-found');
        return;
      }

      setPerson(fetched);
      setStatus('loaded');
    } catch (err) {
      setPerson(null);
      if (err?.status === 404 || err?.status === 400) {
        setStatus('not-found');
      } else {
        setStatus('error');
        setErrorMessage(
          err?.message || 'Unable to load this profile right now. Please try again.'
        );
      }
    }
  }, [id, kind]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    let cancelled = false;
    if (
      !canManageConnections ||
      !id ||
      !currentUser?.id ||
      id === currentUser.id
    ) {
      setConnectionStatusLoading(false);
      setConnectionStatusError('');
      setConnectionStatusFor('');
      return undefined;
    }

    setConnectionStatusLoading(true);
    setConnectionStatusError('');
    setConnectionStatusFor('');
    refreshConnectionStatus(id)
      .then(() => {
        if (!cancelled) setConnectionStatusFor(id);
      })
      .catch((error) => {
        if (!cancelled) {
          setConnectionStatusError(
            error.message || 'Could not load this connection status.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setConnectionStatusLoading(false);
      });

    const isOwnProfile = Boolean(currentUser && person && currentUser.id === person.id);
  const canSeeUsn = Boolean(isOwnProfile || currentUser?.role === 'admin');
  const studentProjects =
    kind === 'student' && person && Array.isArray(projects)
      ? projects.filter((proj) => proj.ownerId === person.id)
      : [];

  return () => {
      cancelled = true;
    };
  }, [canManageConnections, currentUser?.id, id, refreshConnectionStatus]);

  const handleConnectionAction = async (action) => {
    if (!person) return;
    setConnectionActionLoading(true);
    try {
      if (action === 'connect') {
        await sendRequest(person.id);
        showToast({
          type: 'success',
          title: 'Connection request sent',
          message: `Connection request sent to ${person.name}.`,
        });
      } else if (action === 'accept') {
        await acceptRequest(person.id);
        showToast({
          type: 'success',
          title: 'Connection accepted',
          message: `You are now connected with ${person.name}.`,
        });
      } else {
        await removeConnection(person.id);
        showToast({
          type: 'info',
          title: action === 'decline' ? 'Request declined' : 'Request cancelled',
          message:
            action === 'decline'
              ? `The request from ${person.name} was declined.`
              : `The request to ${person.name} was cancelled.`,
        });
        setConfirmConnectionRemoval(false);
      }
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Connection update failed',
        message: error.message || 'Could not update this connection.',
      });
    } finally {
      setConnectionActionLoading(false);
    }
  };

  const loadAuthorPosts = useCallback(async () => {
    if (kind !== 'alumni' || !id) {
      setAuthorPosts([]);
      return;
    }

    setAuthorPostsError('');
    try {
      const page = await feedService.getFeed({ postType: 'ALUMNI_POST', page: 0, size: 100 });
      setAuthorPosts(
        (page?.content || [])
          .filter((post) => post.authorUserId === id)
          .map((post) => feedService.mapPostResponseToUi(post, currentUser?.id))
      );
    } catch (err) {
      setAuthorPosts([]);
      setAuthorPostsError(err?.message || "Unable to load this Alumni's posts.");
    }
  }, [currentUser?.id, id, kind]);

  useEffect(() => {
    loadAuthorPosts();
  }, [loadAuthorPosts]);

  const handleCommunityBack = () => {
    if (window.history.state && window.history.state.idx > 0) {
      navigate(-1);
    } else {
      navigate(communityBackTarget);
    }
  };

  if (status === 'loading') {
    const isOwnProfile = Boolean(currentUser && person && currentUser.id === person.id);
  const canSeeUsn = Boolean(isOwnProfile || currentUser?.role === 'admin');
  const studentProjects =
    kind === 'student' && person && Array.isArray(projects)
      ? projects.filter((proj) => proj.ownerId === person.id)
      : [];

  return (
      <section className="page-section">
        <PageMeta
          title={kind === 'alumni' ? 'Loading Alumni Profile' : 'Loading Student Profile'}
          description="Loading member profile details."
        />
        <div className="container profile-detail-container">
          <div className="card profile-panel" role="status" aria-label="Loading profile">
            <span className="sr-only">Loading profile...</span>
            <div className="profile-hero-header">
              <div
                className="skeleton-box"
                style={{ width: '96px', height: '96px', borderRadius: '50%' }}
                aria-hidden="true"
              />
              <div style={{ flex: 1, display: 'grid', gap: '0.6rem' }}>
                <div className="skeleton-box" style={{ width: '42%', height: '24px' }} />
                <div className="skeleton-box" style={{ width: '60%', height: '16px' }} />
                <div className="skeleton-box" style={{ width: '30%', height: '16px' }} />
              </div>
            </div>
            <div className="skeleton-box" style={{ width: '100%', height: '72px' }} />
          </div>
        </div>
      </section>
    );
  }

  if (status === 'error') {
    const isOwnProfile = Boolean(currentUser && person && currentUser.id === person.id);
  const canSeeUsn = Boolean(isOwnProfile || currentUser?.role === 'admin');
  const studentProjects =
    kind === 'student' && person && Array.isArray(projects)
      ? projects.filter((proj) => proj.ownerId === person.id)
      : [];

  return (
      <section className="page-section">
        <PageMeta
          title="Unable to Load Profile"
          description="An error occurred while loading the requested profile."
        />
        <div className="container profile-detail-container">
          <div className="card">
            <h1>Could not load profile</h1>
            <p className="card-muted">{errorMessage}</p>
            <div className="card-actions-row">
              <button type="button" className="btn btn-primary" onClick={loadProfile}>
                Try Again
              </button>
              {isCommunityViewer ? (
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={handleCommunityBack}
                >
                  &larr; Back
                </button>
              ) : (
                <Link
                  to={kind === 'alumni' ? '/alumni' : '/students'}
                  className="btn btn-outline"
                >
                  Back to {kind === 'alumni' ? 'Alumni Directory' : 'Students Directory'}
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (status === 'not-found' || !person) {
    const isOwnProfile = Boolean(currentUser && person && currentUser.id === person.id);
  const canSeeUsn = Boolean(isOwnProfile || currentUser?.role === 'admin');
  const studentProjects =
    kind === 'student' && person && Array.isArray(projects)
      ? projects.filter((proj) => proj.ownerId === person.id)
      : [];

  return (
      <section className="page-section">
        <PageMeta
          title="Profile Not Found"
          description="The requested Vistara member profile could not be found."
        />
        <div className="container">
          <div className="card">
            <h1>Profile not found</h1>
            <p className="card-muted">
              No {kind === 'alumni' ? 'alumni' : 'student'} record matched that profile address.
            </p>
            <div>
              {isCommunityViewer ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleCommunityBack}
                >
                  &larr; Back
                </button>
              ) : (
                <Link
                  to={kind === 'alumni' ? '/alumni' : '/students'}
                  className="btn btn-primary"
                >
                  Back to {kind === 'alumni' ? 'Alumni Directory' : 'Students Directory'}
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  const alumniHeadline = [
    person.jobRole && person.company
      ? `${person.jobRole} at ${person.company}`
      : person.jobRole || person.company,
    person.location,
  ]
    .filter(Boolean)
    .join(' · ');
  const connectionStatusReady = connectionStatusFor === person.id;

  const isOwnProfile = Boolean(currentUser && person && currentUser.id === person.id);
  const canSeeUsn = Boolean(isOwnProfile || currentUser?.role === 'admin');
  const studentProjects =
    kind === 'student' && person && Array.isArray(projects)
      ? projects.filter((proj) => proj.ownerId === person.id)
      : [];

  return (
    <section className="page-section">
      <PageMeta
        title={`${person.name} - ${kind === 'alumni' ? 'Alumni Profile' : 'Student Profile'}`}
        description={person.bio || `${person.name} on Vistara`}
      />
      <div className="container profile-detail-container">
        <div className="page-header-row no-print">
          {isCommunityViewer ? (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleCommunityBack}
            >
              &larr; Back
            </button>
          ) : (
            <Link
              to={kind === 'alumni' ? '/alumni' : '/students'}
              className="btn btn-outline btn-sm"
            >
              &larr; Back to {kind === 'alumni' ? 'Alumni' : 'Students'}
            </Link>
          )}
          {!isCommunityViewer && person.id !== currentUser?.id && (
            <Link to={`/messages?to=${person.id}`} className="btn btn-primary btn-sm">
              Message {person.name.split(' ')[0]}
            </Link>
          )}
          {canManageConnections && person.id !== currentUser?.id && (
            <div className="card-actions-row" aria-label="Connection actions">
              {connectionStatusError ? (
                <span role="alert" className="card-muted">
                  {connectionStatusError}
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setConnectionStatusLoading(true);
                      setConnectionStatusError('');
                      refreshConnectionStatus(person.id)
                        .then(() => setConnectionStatusFor(person.id))
                        .catch((error) =>
                          setConnectionStatusError(
                            error.message || 'Could not load this connection status.'
                          )
                        )
                        .finally(() => setConnectionStatusLoading(false));
                    }}
                  >
                    Retry
                  </button>
                </span>
              ) : (
                <>
                  {getConnectionState(person.id) === 'NONE' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!connectionStatusReady || connectionStatusLoading || connectionActionLoading}
                      onClick={() => handleConnectionAction('connect')}
                    >
                      Connect
                    </button>
                  )}
                  {getConnectionState(person.id) === 'PENDING' && (
                    <>
                      <button type="button" className="btn btn-secondary btn-sm" disabled>
                        Requested
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={!connectionStatusReady || connectionStatusLoading || connectionActionLoading}
                        onClick={() => handleConnectionAction('cancel')}
                      >
                        Cancel request
                      </button>
                    </>
                  )}
                  {getConnectionState(person.id) === 'INCOMING' && (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!connectionStatusReady || connectionStatusLoading || connectionActionLoading}
                        onClick={() => handleConnectionAction('accept')}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={!connectionStatusReady || connectionStatusLoading || connectionActionLoading}
                        onClick={() => handleConnectionAction('decline')}
                      >
                        Decline
                      </button>
                    </>
                  )}
                  {getConnectionState(person.id) === 'CONNECTED' && (
                    <button
                      type="button"
                      className="btn btn-peer-connected btn-sm"
                      disabled={!connectionStatusReady || connectionStatusLoading || connectionActionLoading}
                      onClick={() => setConfirmConnectionRemoval(true)}
                    >
                      Remove connection
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <article className="card profile-panel">
          <header className="profile-hero-header">
            <img
              src={person.avatar}
              alt={`${person.name} profile portrait`}
              width="96"
              height="96"
              className="profile-detail-avatar"
              onError={(e) => {
                e.currentTarget.src =
                  kind === 'alumni' ? '/images/avatar-1.webp' : '/images/avatar-5.webp';
              }}
            />
            <div className="profile-hero-info">
              <div className="detail-badges-row">
                <span className="tag">
                  {kind === 'alumni'
                    ? person.graduationYear
                      ? `Alumni · Class of ${person.graduationYear}`
                      : 'Alumni'
                    : person.year || 'Student'}
                </span>
                {kind === 'alumni' && <AlumniVerificationBadge record={person} showNonApproved />}
                {kind === 'student' && person.verificationStatus === 'VERIFIED' && (
                  <span className="tag badge-success">✓ Verified Student</span>
                )}
              </div>
              <h1 className="profile-detail-name">{person.name}</h1>
              <p className="profile-detail-sub">
                {kind === 'alumni' ? alumniHeadline || person.department : person.department}
              </p>
              {kind === 'alumni' && person.department && (
                <p className="profile-batch">{person.department}</p>
              )}
            </div>
          </header>

          {/* Academic & Profile Details Summary Grid */}
          <section aria-labelledby="profile-details-heading">
            <h2 id="profile-details-heading" className="section-subheading">
              {kind === 'alumni' ? 'Alumni & Academic Details' : 'Academic & Profile Details'}
            </h2>
            <div className="profile-meta-grid">
              {person.department && (
                <div className="profile-meta-item">
                  <span className="profile-meta-label">Branch / Department</span>
                  <span className="profile-meta-value">{person.department}</span>
                </div>
              )}
              {kind === 'student' ? (
                <>
                  {person.year && (
                    <div className="profile-meta-item">
                      <span className="profile-meta-label">Academic Year</span>
                      <span className="profile-meta-value">{person.year}</span>
                    </div>
                  )}
                  {person.graduationYear && (
                    <div className="profile-meta-item">
                      <span className="profile-meta-label">Expected Graduation</span>
                      <span className="profile-meta-value">Class of {person.graduationYear}</span>
                    </div>
                  )}
                  {canSeeUsn && person.usn && (
                    <div className="profile-meta-item">
                      <span className="profile-meta-label">USN</span>
                      <span className="profile-meta-value">{person.usn}</span>
                    </div>
                  )}
                  <div className="profile-meta-item">
                    <span className="profile-meta-label">Verification Status</span>
                    <span className="profile-meta-value">
                      {person.verificationStatus === 'VERIFIED' ? 'Verified' : 'Unverified'}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  {person.graduationYear && (
                    <div className="profile-meta-item">
                      <span className="profile-meta-label">Graduation Year</span>
                      <span className="profile-meta-value">Class of {person.graduationYear}</span>
                    </div>
                  )}
                  {person.company && (
                    <div className="profile-meta-item">
                      <span className="profile-meta-label">Company</span>
                      <span className="profile-meta-value">{person.company}</span>
                    </div>
                  )}
                  {person.jobRole && (
                    <div className="profile-meta-item">
                      <span className="profile-meta-label">Designation</span>
                      <span className="profile-meta-value">{person.jobRole}</span>
                    </div>
                  )}
                  {person.location && (
                    <div className="profile-meta-item">
                      <span className="profile-meta-label">Location</span>
                      <span className="profile-meta-value">{person.location}</span>
                    </div>
                  )}
                  <div className="profile-meta-item">
                    <span className="profile-meta-label">Verification Status</span>
                    <span className="profile-meta-value">
                      {person.verificationStatus === 'APPROVED'
                        ? 'Approved Alumni'
                        : person.verificationStatus === 'REJECTED'
                        ? 'Rejected'
                        : 'Pending Review'}
                    </span>
                  </div>
                </>
              )}
            </div>
          </section>

          <section aria-labelledby="bio-heading">
            <h2 id="bio-heading" className="section-subheading">
              Overview
            </h2>
            {person.bio ? (
              <p className="card-muted">{person.bio}</p>
            ) : (
              <p className="profile-empty-note">No bio added yet.</p>
            )}
          </section>

          <section aria-labelledby="skills-heading">
            <h2 id="skills-heading" className="section-subheading">
              Skills &amp; Focus Areas
            </h2>
            {Array.isArray(person.skills) && person.skills.length > 0 ? (
              <div className="tag-list skill-pills-display">
                {person.skills.map((skill) => (
                  <span key={skill} className="skill-dark-pill">
                    <span className="skill-pill-text">{skill}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="profile-empty-note">No skills listed yet.</p>
            )}
          </section>

          {kind === 'alumni' && (
            <section aria-labelledby="mentorship-heading">
              <h2 id="mentorship-heading" className="section-subheading">
                Mentorship Topics
              </h2>
              {Array.isArray(person.mentorshipTopics) && person.mentorshipTopics.length > 0 ? (
                <ul className="detail-list">
                  {person.mentorshipTopics.map((topic) => (
                    <li key={topic}>{topic}</li>
                  ))}
                </ul>
              ) : (
                <p className="profile-empty-note">No mentorship topics listed yet.</p>
              )}
            </section>
          )}

          {kind === 'student' && (
            <section aria-labelledby="interests-heading">
              <h2 id="interests-heading" className="section-subheading">
                Research &amp; Project Interests
              </h2>
              {Array.isArray(person.interests) && person.interests.length > 0 ? (
                <ul className="detail-list">
                  {person.interests.map((interest) => (
                    <li key={interest}>{interest}</li>
                  ))}
                </ul>
              ) : (
                <p className="profile-empty-note">No research or project interests listed yet.</p>
              )}
            </section>
          )}

          {kind === 'student' &&
            currentUser?.role !== 'alumni' &&
            isTeammateRequestActive(person) && (
            <section aria-labelledby="hackathon-status-heading">
              <h2 id="hackathon-status-heading" className="section-subheading">
                Looking for Teammates
              </h2>
              <div className="hackathon-status-card">
                <div className="status-info">
                  <div className="tag-list">
                    <span className="tag badge-success">
                      🟢 Looking for Teammates
                    </span>
                    <span className="tag">
                      {getVisibilityBadgeLabel(
                        person.teammateVisibility,
                        person.teammateDepartments
                      )}
                    </span>
                  </div>
                  {person.preferredTrack && (
                    <p>
                      Domain:{' '}
                      <strong>{person.preferredTrack}</strong>
                    </p>
                  )}
                  {person.teammateNote && (
                    <p className="card-muted">{person.teammateNote}</p>
                  )}
                  <p>
                    <strong>Deadline:</strong>{' '}
                    {formatLastUpdated(person.teammateDeadline)}
                  </p>
                </div>
                <div className="status-actions">
                  <Link to="/hackathons" className="btn btn-primary btn-sm">
                    Open Team Builder with {person.name.split(' ')[0]} →
                  </Link>
                </div>
              </div>
            </section>
          )}

          {/* Student Verified Certificates + URL Links */}
          {kind === 'student' && (
            <section aria-labelledby="certificates-heading">
              <h2 id="certificates-heading" className="section-subheading">
                Certificates &amp; Verified Credentials ({person.certificates?.length || 0})
              </h2>
              {person.certificates && person.certificates.length > 0 ? (
                <div className="profile-cert-grid">
                  {person.certificates.map((cert) => (
                    <div key={cert.id} className="profile-cert-card">
                      <div className="profile-cert-header">
                        <div className="profile-cert-badge" aria-hidden="true">🏅</div>
                        <div>
                          <h3 className="profile-cert-title">{cert.title}</h3>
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
              ) : (
                <p className="profile-empty-note">No certificates added yet.</p>
              )}
            </section>
          )}

          {/* Student Experience & Internships */}
          {kind === 'student' && (
            <section aria-labelledby="experience-heading">
              <h2 id="experience-heading" className="section-subheading">
                Experience &amp; Internships ({person.experiences?.length || 0})
              </h2>
              {person.experiences && person.experiences.length > 0 ? (
                <div className="profile-exp-timeline">
                  {person.experiences.map((exp) => (
                    <div key={exp.id} className="profile-exp-card">
                      <div className="profile-exp-header">
                        <div>
                          <h3 className="profile-exp-role">{exp.role}</h3>
                          <p className="profile-exp-company">
                            <strong>{exp.company}</strong>
                          </p>
                        </div>
                        <span className="tag profile-exp-duration">{exp.duration}</span>
                      </div>
                      {exp.description && (
                        <p className="profile-exp-desc">{exp.description}</p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="profile-empty-note">No experience or internships added yet.</p>
              )}
            </section>
          )}

          {/* Student Published Projects */}
          {kind === 'student' && (
            <section aria-labelledby="student-projects-heading">
              <h2 id="student-projects-heading" className="section-subheading">
                Published Projects ({studentProjects.length})
              </h2>
              {studentProjects.length > 0 ? (
                <div className="profile-projects-grid">
                  {studentProjects.map((project) => (
                    <article key={project.id} className="profile-project-card">
                      <div className="profile-project-head">
                        <h3 className="profile-project-title">{project.title}</h3>
                        {project.domain && <span className="tag">{project.domain}</span>}
                      </div>
                      {project.summary && (
                        <p className="profile-project-summary">{project.summary}</p>
                      )}
                      {Array.isArray(project.techStack) && project.techStack.length > 0 && (
                        <div className="tag-list">
                          {project.techStack.slice(0, 5).map((tech) => (
                            <span key={tech} className="tag">{tech}</span>
                          ))}
                        </div>
                      )}
                      <div>
                        <Link to={`/projects/${project.id}`} className="btn btn-outline btn-sm">
                          View Project →
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="profile-empty-note">No projects published yet.</p>
              )}
            </section>
          )}

          {/* Alumni Published Posts */}
          {kind === 'alumni' && (
            <section aria-labelledby="alumni-posts-heading">
              <h2 id="alumni-posts-heading" className="section-subheading">
                Published Announcements &amp; Guidance ({authorPosts.length})
              </h2>
              {authorPostsError && (
                <div className="card-muted" role="alert">
                  <p>{authorPostsError}</p>
                  <button type="button" className="btn btn-outline btn-sm" onClick={loadAuthorPosts}>
                    Retry
                  </button>
                </div>
              )}
              {!authorPostsError && authorPosts.length === 0 ? (
                <p className="profile-empty-note">No announcements or guidance posts published yet.</p>
              ) : (
              <div className="profile-author-posts-grid">
                {authorPosts.map((post) => (
                  <div key={post.id} className="profile-post-card">
                    <div className="post-header-line">
                      <span className="tag">{post.category}</span>
                      <time className="card-muted" dateTime={post.createdAt || undefined}>
                        {formatDateTime(post.createdAt)}
                      </time>
                    </div>
                    <h3 className="profile-post-title">{post.title}</h3>
                    <p className="profile-post-content">{post.content}</p>
                    <PostHashtags tags={post.tags} />

                    {/* Post Photo Attachment */}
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

                    {/* Post Video Attachment */}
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

                    {/* Post File Attachment */}
                    {post.fileAttachment && (
                      <div className="post-file-attachment-card">
                        <div className="file-info">
                          <span className="file-icon" aria-hidden="true">📄</span>
                          <div>
                            <span className="file-name">{post.fileAttachment.name}</span>
                            {post.fileAttachment.size && (
                              <span className="file-size"> ({post.fileAttachment.size})</span>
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
                      <div className="profile-post-schedule">🗓️ {post.schedule}</div>
                    )}
                    <AlumniPostInteractions
                      post={post}
                      onChange={loadAuthorPosts}
                      extraActions={
                        post.linkUrl ? (
                          <a
                            href={post.linkUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-outline btn-sm"
                          >
                            Resource ↗
                          </a>
                        ) : null
                      }
                    />
                  </div>
                ))}
              </div>
              )}
            </section>
          )}

          <ProfessionalLinksSection
            profile={person}
            isOwner={Boolean(currentUser && currentUser.id === person.id)}
            allowEdit={false}
            showResume={kind === 'student'}
          />

          {person.email && (
            <section aria-labelledby="links-heading">
              <h2 id="links-heading" className="section-subheading">
                Contact
              </h2>
              <div className="profile-links-stack">
                <div className="link-row">
                  <span>
                    Email: <a href={`mailto:${person.email}`}>{person.email}</a>
                  </span>
                  <CopyButton text={person.email} label="Copy email address" />
                </div>
              </div>
            </section>
          )}

          <footer className="last-updated">
            Last updated: {formatLastUpdated(person.updatedAt)}
          </footer>
        </article>
      </div>
      <ConfirmModal
        isOpen={confirmConnectionRemoval}
        title="Remove connection?"
        message={
          person
            ? `Are you sure you want to remove ${person.name} from your connections?`
            : ''
        }
        confirmLabel="Remove Connection"
        cancelLabel="Keep Connection"
        variant="danger"
        onConfirm={() => handleConnectionAction('remove')}
        onCancel={() => setConfirmConnectionRemoval(false)}
      />
    </section>
  );
}
