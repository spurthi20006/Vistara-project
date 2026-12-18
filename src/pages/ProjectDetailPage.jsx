import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { CopyButton } from '../components/CopyButton';
import { ConfirmModal } from '../components/ConfirmModal';
import { ProjectLikeButton } from '../components/ProjectLikeButton';
import { ProjectVideoPlayer } from '../components/ProjectVideoPlayer';
import { ProjectAlumniSupport } from '../components/ProjectAlumniSupport';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import { formatLastUpdated } from '../utils/dateFormat';
import './ProfileDetailPage.css';
import './ProjectsPage.css';

export function ProjectDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    currentUser,
    projects,
    projectLoading,
    projectError,
    refreshProjects,
    fetchProjectById,
    deleteProject,
  } = useAppData();
  const { showToast } = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const project = projects.find((item) => item.id === id);

  useEffect(() => {
    void refreshProjects();
  }, [refreshProjects]);

  useEffect(() => {
    if (id) fetchProjectById(id);
  }, [id, fetchProjectById]);

  if (!project && projectLoading) {
    return (
      <section className="page-section">
        <PageMeta title="Loading Project" description="Loading project details." />
        <div className="container">
          <div className="card" role="status">Loading project details...</div>
        </div>
      </section>
    );
  }

  if (!project && projectError) {
    return (
      <section className="page-section">
        <PageMeta title="Unable to Load Project" description="Project details could not be loaded." />
        <div className="container">
          <div className="card" role="alert">
            <h1>Unable to load project</h1>
            <p className="card-muted">{projectError}</p>
            <div className="card-actions-row">
              <button type="button" className="btn btn-primary" onClick={() => fetchProjectById(id)}>
                Try Again
              </button>
              <button type="button" className="btn btn-outline" onClick={refreshProjects}>
                Reload Projects
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (!project) {
    return (
      <section className="page-section">
        <PageMeta
          title="Project Not Found"
          description="The requested student project could not be located."
        />
        <div className="container">
          <div className="card">
            <h1>Project not found</h1>
            <p className="card-muted">
              This project may have been removed or the URL is incorrect.
            </p>
            <div>
              <Link to="/projects" className="btn btn-primary">
                Back to Projects
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const isOwner = Boolean(currentUser && project.ownerId && currentUser.id === project.ownerId);

  const handleConfirmDelete = async () => {
    if (!isOwner) {
      showToast({
        type: 'error',
        title: 'Action not allowed',
        message: 'Only the project creator can delete this project.',
      });
      setConfirmOpen(false);
      return;
    }
    try {
      await deleteProject(project.id);
      setConfirmOpen(false);
      showToast({
        type: 'info',
        title: 'Project deleted',
        message: `"${project.title}" has been removed.`,
      });
      navigate('/projects');
    } catch (error) {
      setConfirmOpen(false);
      showToast({
        type: 'error',
        title: 'Unable to delete project',
        message: error?.message || 'The project could not be deleted.',
      });
    }
  };

  return (
    <section className="page-section">
      <PageMeta title={project.title} description={project.summary} />
      <div className="container profile-detail-container">
        <div className="page-header-row no-print">
          <Link to="/projects" className="btn btn-outline btn-sm">
            &larr; Back to Projects
          </Link>
          {isOwner && (
            <div className="card-actions-row">
              <Link to={`/projects?edit=${project.id}`} className="btn btn-outline btn-sm">
                Edit Project
              </Link>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => setConfirmOpen(true)}
              >
                Delete Project
              </button>
            </div>
          )}
        </div>

        <article className="card profile-panel project-detail-card">
          <div className="project-domain-row">
            <span className="project-domain-label">Domain</span>
            <span className="tag">{project.domain || 'General'}</span>
          </div>
          <h1 className="profile-detail-name">{project.title}</h1>
          <p className="profile-detail-sub">{project.summary}</p>

          {project.thumbnail && (
            <img
              src={project.thumbnail}
              alt={`${project.title} architecture visual`}
              width="640"
              height="400"
              className="project-detail-hero-img"
            />
          )}

          {Array.isArray(project.screenshots) && project.screenshots.length > 0 && (
            <section aria-labelledby="proj-screenshots-heading">
              <h2 id="proj-screenshots-heading" className="section-subheading">
                Screenshots ({project.screenshots.length})
              </h2>
              <div style={{ display: 'grid', gap: '0.75rem', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', marginTop: '0.5rem' }}>
                {project.screenshots.map((shot, idx) => (
                  <img
                    key={shot.id || `shot-${idx}`}
                    src={shot.url}
                    alt={shot.fileName || `${project.title} screenshot ${idx + 1}`}
                    className="project-detail-hero-img"
                    loading="lazy"
                  />
                ))}
              </div>
            </section>
          )}

          {project.videoUrl && (
            <section aria-labelledby="proj-video-heading">
              <h2 id="proj-video-heading" className="section-subheading">
                Demo Video
              </h2>
              <ProjectVideoPlayer
                videoUrl={project.videoUrl}
                title={`${project.title} demo video`}
              />
              {!project.videoUrl.startsWith('data:video/') && (
                <div className="link-row" style={{ marginTop: '0.6rem' }}>
                  <a href={project.videoUrl} target="_blank" rel="noopener noreferrer">
                    Video Link: {project.videoUrl}
                  </a>
                  <CopyButton text={project.videoUrl} label="Copy video URL" />
                </div>
              )}
            </section>
          )}

          <section aria-labelledby="proj-domain-heading">
            <h2 id="proj-domain-heading" className="section-subheading">
              Domain
            </h2>
            <div>
              <span className="tag">{project.domain || 'General'}</span>
            </div>
          </section>

          <section aria-labelledby="proj-overview-heading">
            <h2 id="proj-overview-heading" className="section-subheading">
              Project Overview
            </h2>
            <p className="card-muted">{project.description}</p>
          </section>

          <section aria-labelledby="proj-team-heading">
            <h2 id="proj-team-heading" className="section-subheading">
              Contributors
            </h2>
            <div className="tag-list">
              {project.team.map((member) => (
                <span key={member} className="tag">
                  {member}
                </span>
              ))}
            </div>
          </section>

          {(Array.isArray(project.alumniSupport) && project.alumniSupport.length > 0 ||
            (currentUser?.role === 'alumni' && project.ownerId !== currentUser?.id)) && (
            <section aria-labelledby="proj-alumni-support-heading">
              <h2 id="proj-alumni-support-heading" className="section-subheading">
                Alumni Mentorship &amp; Support
              </h2>
              <ProjectAlumniSupport project={project} />
            </section>
          )}

          <section aria-labelledby="proj-stack-heading">
            <h2 id="proj-stack-heading" className="section-subheading">
              Technology Stack
            </h2>
            <div className="tag-list">
              {project.techStack.map((tech) => (
                <span key={tech} className="tag">
                  {tech}
                </span>
              ))}
            </div>
          </section>

          <section aria-labelledby="proj-urls-heading">
            <h2 id="proj-urls-heading" className="section-subheading">
              Source &amp; Deployment Links
            </h2>
            <div className="profile-links-stack">
              <div className="link-row">
                <a href={project.githubUrl} target="_blank" rel="noopener noreferrer">
                  GitHub: {project.githubUrl}
                </a>
                <CopyButton text={project.githubUrl} label="Copy GitHub URL" />
              </div>
              <div className="link-row">
                <a href={project.deploymentUrl} target="_blank" rel="noopener noreferrer">
                  Deployment: {project.deploymentUrl}
                </a>
                <CopyButton text={project.deploymentUrl} label="Copy deployment URL" />
              </div>
            </div>
          </section>

          <section aria-labelledby="proj-likes-heading">
            <h2 id="proj-likes-heading" className="section-subheading">
              Likes
            </h2>
            <div className="project-likes-section">
              <ProjectLikeButton project={project} />
              <span className="project-likes-count-note">
                {Number(project.likesCount || 0)}{' '}
                {Number(project.likesCount || 0) === 1 ? 'person liked' : 'people liked'} this project
              </span>
            </div>
          </section>

          <footer className="last-updated">
            Last updated: {formatLastUpdated(project.updatedAt)}
          </footer>
        </article>
      </div>

      <ConfirmModal
        isOpen={confirmOpen}
        title="Delete this project?"
        message={`Deleting "${project.title}" removes it permanently from the student project directory.`}
        confirmLabel="Delete Project"
        cancelLabel="Cancel"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </section>
  );
}
