import { useParams, useLocation, useNavigate, Link } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { CopyButton } from '../components/CopyButton';
import { ProfessionalLinksSection } from '../components/ProfessionalLinksSection';
import { AlumniPostInteractions } from '../components/AlumniPostInteractions';
import { PostHashtags } from '../components/AlumniPostTagPicker';
import { AlumniVerificationBadge } from '../components/AlumniVerificationBadge';
import {
  useAppData,
  canViewScopedPost,
  getVisibilityBadgeLabel,
} from '../context/AppDataContext';
import { formatLastUpdated, isTeammateRequestActive } from '../utils/dateFormat';
import './ProfileDetailPage.css';

export function ProfileDetailPage({ kind }) {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { alumni, students, currentUser, alumniPosts, peers } = useAppData();
  const isCommunityViewer = currentUser?.role === 'community';
  const communityBackTarget = location.state?.from || '/profile?section=members';

  const handleCommunityBack = () => {
    if (window.history.state && window.history.state.idx > 0) {
      navigate(-1);
    } else {
      navigate(communityBackTarget);
    }
  };

  const records = kind === 'alumni' ? alumni : students;
  const person = records.find((item) => item.id === id);

  const authorPosts = (alumniPosts || []).filter(
    (p) => p.authorId === id || (person && p.author === person.name)
  );

  if (!person) {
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

  return (
    <section className="page-section">
      <PageMeta
        title={`${person.name} - ${kind === 'alumni' ? 'Alumni Profile' : 'Student Profile'}`}
        description={person.bio}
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
        </div>

        <article className="card profile-panel">
          <header className="profile-hero-header">
            <img
              src={person.avatar}
              alt={`${person.name} profile portrait`}
              width="96"
              height="96"
              className="profile-detail-avatar"
            />
            <div className="profile-hero-info">
              <div className="detail-badges-row">
                <span className="tag">{kind === 'alumni' ? `Alumni · Class of ${person.graduationYear}` : person.year}</span>
                {kind === 'alumni' && <AlumniVerificationBadge record={person} showNonApproved />}
              </div>
              <h1 className="profile-detail-name">{person.name}</h1>
              <p className="profile-detail-sub">
                {kind === 'alumni'
                  ? `${person.role} at ${person.company} · ${person.location}`
                  : person.department}
              </p>
              {kind === 'alumni' && <p className="profile-batch">{person.department}</p>}
            </div>
          </header>

          <section aria-labelledby="bio-heading">
            <h2 id="bio-heading" className="section-subheading">
              Overview
            </h2>
            <p className="card-muted">{person.bio}</p>
          </section>

          <section aria-labelledby="skills-heading">
            <h2 id="skills-heading" className="section-subheading">
              Skills &amp; Focus Areas
            </h2>
            <div className="tag-list skill-pills-display">
              {person.skills.map((skill) => (
                <span key={skill} className="skill-dark-pill">
                  <span className="skill-pill-text">{skill}</span>
                </span>
              ))}
            </div>
          </section>

          {kind === 'alumni' && person.mentorshipTopics && (
            <section aria-labelledby="mentorship-heading">
              <h2 id="mentorship-heading" className="section-subheading">
                Mentorship Topics
              </h2>
              <ul className="detail-list">
                {person.mentorshipTopics.map((topic) => (
                  <li key={topic}>{topic}</li>
                ))}
              </ul>
            </section>
          )}

          {kind === 'student' && person.interests && (
            <section aria-labelledby="interests-heading">
              <h2 id="interests-heading" className="section-subheading">
                Research &amp; Project Interests
              </h2>
              <ul className="detail-list">
                {person.interests.map((interest) => (
                  <li key={interest}>{interest}</li>
                ))}
              </ul>
            </section>
          )}

          {kind === 'student' &&
            currentUser?.role !== 'alumni' &&
            isTeammateRequestActive(person) &&
            canViewScopedPost({
              visibility: person.teammateVisibility,
              targetDepartments: person.teammateDepartments,
              ownerId: person.id,
              currentUser,
              peers,
              students,
            }) && (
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
                  <p>
                    Domain:{' '}
                    <strong>{person.preferredTrack || 'Campus Sustainability'}</strong>
                  </p>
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
          {kind === 'student' && person.certificates && person.certificates.length > 0 && (
            <section aria-labelledby="certificates-heading">
              <h2 id="certificates-heading" className="section-subheading">
                Certificates &amp; Verified Credentials ({person.certificates.length})
              </h2>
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
            </section>
          )}

          {/* Student Experience & Internships */}
          {kind === 'student' && person.experiences && person.experiences.length > 0 && (
            <section aria-labelledby="experience-heading">
              <h2 id="experience-heading" className="section-subheading">
                Experience &amp; Internships ({person.experiences.length})
              </h2>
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
            </section>
          )}

          {/* Alumni Published Posts */}
          {kind === 'alumni' && authorPosts.length > 0 && (
            <section aria-labelledby="alumni-posts-heading">
              <h2 id="alumni-posts-heading" className="section-subheading">
                Published Announcements &amp; Guidance ({authorPosts.length})
              </h2>
              <div className="profile-author-posts-grid">
                {authorPosts.map((post) => (
                  <div key={post.id} className="profile-post-card">
                    <div className="post-header-line">
                      <span className="tag">{post.category}</span>
                      <time className="card-muted">{post.createdAt}</time>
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
    </section>
  );
}
