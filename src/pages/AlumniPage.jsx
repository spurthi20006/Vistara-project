import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { SkeletonCard } from '../components/Skeleton';
import { ConfirmModal } from '../components/ConfirmModal';
import { AlumniVerificationBadge } from '../components/AlumniVerificationBadge';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import {
  normalizeHttpUrl,
  validateProfessionalLinkSet,
} from '../utils/professionalLinks';
import { CAMPUS_BRANCHES, TOTAL_CAMPUS_BRANCHES, matchesBranch } from '../data/mockData';
import './DirectoryPages.css';
import './ProfileDetailPage.css';

export function AlumniPage() {
  const {
    alumni,
    currentUser,
    peers,
    sendPeerRequest,
    acceptConnectionRequest,
    removePeer,
    addAlumni,
  } = useAppData();
  const { showToast } = useToast();
  const [department, setDepartment] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [pendingRemove, setPendingRemove] = useState(null);

  // Add Alumni Profile Modal State
  const [isAddAlumniOpen, setIsAddAlumniOpen] = useState(false);
  const [newAlumniForm, setNewAlumniForm] = useState({
    name: '',
    role: '',
    company: '',
    department: 'Computer Science & Engineering',
    graduationYear: '2023',
    location: 'Bengaluru, India',
    skillsText: 'java, spring boot, redis',
    linkedinUrl: '',
    githubUrl: '',
    portfolioUrl: '',
    bio: '',
  });

  const handleCreateAlumni = (e) => {
    e.preventDefault();
    if (!newAlumniForm.name.trim() || !newAlumniForm.company.trim() || !newAlumniForm.role.trim()) {
      showToast({
        type: 'error',
        title: 'Missing Fields',
        message: 'Name, Role, and Company are required.',
      });
      return;
    }
    const linkErr = validateProfessionalLinkSet(newAlumniForm);
    if (linkErr) {
      showToast({ type: 'error', title: linkErr.title, message: linkErr.message });
      return;
    }
    const skills = newAlumniForm.skillsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const created = addAlumni({
      name: newAlumniForm.name.trim(),
      role: newAlumniForm.role.trim(),
      company: newAlumniForm.company.trim(),
      department: newAlumniForm.department,
      graduationYear: newAlumniForm.graduationYear.trim() || '2023',
      location: newAlumniForm.location.trim() || 'Bengaluru, India',
      skills: skills.length > 0 ? skills : ['java', 'spring boot', 'redis'],
      linkedinUrl: normalizeHttpUrl(newAlumniForm.linkedinUrl),
      githubUrl: normalizeHttpUrl(newAlumniForm.githubUrl),
      portfolioUrl: normalizeHttpUrl(newAlumniForm.portfolioUrl),
      bio: newAlumniForm.bio.trim() || 'Alumni mentor happy to connect with students.',
    });

    showToast({
      type: 'success',
      title: 'Alumni Profile Added!',
      message: `${created.name} is now listed in the alumni directory.`,
    });

    setNewAlumniForm({
      name: '',
      role: '',
      company: '',
      department: 'Computer Science & Engineering',
      graduationYear: '2023',
      location: 'Bengaluru, India',
      skillsText: 'java, spring boot, redis',
      linkedinUrl: '',
      githubUrl: '',
      portfolioUrl: '',
      bio: '',
    });
    setIsAddAlumniOpen(false);
  };

  useEffect(() => {
    const timer = window.setTimeout(() => setIsLoading(false), 380);
    return () => window.clearTimeout(timer);
  }, []);

  const filteredAlumni = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return alumni.filter((person) => {
      if (currentUser?.id && person.id === currentUser.id) return false;
      const matchesDept = matchesBranch(person.department, department);
      const matchesQuery =
        !q ||
        `${person.name} ${person.company} ${person.role} ${person.department} ${person.skills.join(' ')}`
          .toLowerCase()
          .includes(q);
      return matchesDept && matchesQuery;
    });
  }, [alumni, department, searchTerm, currentUser?.id]);

  const handleConnectClick = (person) => {
    if (!currentUser) {
      showToast({
        type: 'info',
        title: 'Sign in required',
        message: 'Please sign in to connect with alumni.',
      });
      return;
    }

    if (currentUser.id === person.id) {
      return;
    }

    const peerStatus = peers[person.id];
    if (peerStatus === 'connected') {
      setPendingRemove(person);
      return;
    }

    if (peerStatus === 'pending') {
      return;
    }

    if (peerStatus === 'incoming') {
      acceptConnectionRequest(person.id);
      showToast({
        type: 'success',
        title: 'Connection accepted',
        message: `You are now connected with ${person.name}.`,
      });
      return;
    }

    sendPeerRequest(person.id);
    showToast({
      type: 'success',
      title: 'Connection request sent',
      message: `Connection request sent to ${person.name}.`,
    });
  };

  const handleCancelRequest = (person) => {
    removePeer(person.id);
    showToast({
      type: 'info',
      title: 'Request cancelled',
      message: `Connection request to ${person.name} was cancelled.`,
    });
  };

  const handleConfirmRemove = () => {
    if (!pendingRemove) return;
    removePeer(pendingRemove.id);
    showToast({
      type: 'info',
      title: 'Connection removed',
      message: `${pendingRemove.name} was removed from your connections.`,
    });
    setPendingRemove(null);
  };

  return (
    <section className="page-section">
      <PageMeta
        title="Alumni Directory"
        description="Connect with Vistara alumni working across engineering, VLSI, product design, and machine learning research."
      />
      <div className="container">
        <h1 className="sr-only">Alumni Directory</h1>

        <div className="filter-bar">
          <div className="filter-control">
            <label htmlFor="alumni-filter-search" className="form-label">
              Filter by name, company, or skill
            </label>
            <input
              id="alumni-filter-search"
              type="search"
              className="form-input"
              placeholder="Search alumni..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="filter-control">
            <label htmlFor="alumni-filter-dept" className="form-label">
              Branch / Department ({TOTAL_CAMPUS_BRANCHES} Branches)
            </label>
            <select
              id="alumni-filter-dept"
              className="form-select"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            >
              <option value="All">All Branches ({TOTAL_CAMPUS_BRANCHES} Total Branches)</option>
              {CAMPUS_BRANCHES.map((branch) => (
                <option key={branch.code} value={branch.code}>
                  {branch.label}
                </option>
              ))}
            </select>
          </div>
          {!currentUser && (
            <button
              type="button"
              className="btn btn-primary btn-sm btn-add-profile filter-bar-action"
              onClick={() => setIsAddAlumniOpen(true)}
              aria-label="Add new alumni profile"
            >
              + Add Alumni Profile
            </button>
          )}
        </div>

        {isLoading ? (
          <div className="card-grid" role="status" aria-label="Loading alumni directory">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : filteredAlumni.length === 0 ? (
          <div className="card">
            <h2>No matching alumni found</h2>
            <p className="card-muted">
              Try clearing your department filter or searching with another skill keyword.
            </p>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setDepartment('All');
                setSearchTerm('');
              }}
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="card-grid">
            {filteredAlumni.map((person) => {
              const peerStatus = peers[person.id];
              const isPending = peerStatus === 'pending';
              const isConnected = peerStatus === 'connected';
              const isIncoming = peerStatus === 'incoming';
              return (
                <article key={person.id} className="card card-interactive">
                  <div className="profile-card-head">
                    <img
                      src={person.avatar}
                      alt={`${person.name} portrait`}
                      width="64"
                      height="64"
                      loading="lazy"
                      className="avatar-thumb"
                    />
                    <div className="profile-card-meta">
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
                        <h2 className="card-heading">
                          <Link to={`/alumni/${person.id}`}>{person.name}</Link>
                        </h2>
                        <AlumniVerificationBadge record={person} compact />
                      </div>
                      <p className="profile-role">
                        {person.role} · {person.company}
                      </p>
                      <p className="profile-batch">
                        {person.department} · Class of {person.graduationYear}
                      </p>
                    </div>
                  </div>
                  <p className="card-muted">{person.bio}</p>
                  <div className="card-actions-row">
                    {person.id !== currentUser?.id && (
                      <Link to={`/messages?to=${person.id}`} className="btn btn-outline btn-sm">
                        Message
                      </Link>
                    )}
                    {person.id !== currentUser?.id && (
                      <>
                        {isIncoming ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => {
                              acceptConnectionRequest(person.id);
                              showToast({
                                type: 'success',
                                title: 'Connection accepted',
                                message: `You are now connected with ${person.name}.`,
                              });
                            }}
                          >
                            Accept
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={`btn btn-sm ${isConnected
                                ? 'btn-peer-connected'
                                : isPending
                                  ? 'btn-secondary btn-peer-requested'
                                  : 'btn-primary'
                              }`}
                            disabled={isPending}
                            onClick={() => handleConnectClick(person)}
                            aria-label={
                              isConnected
                                ? `Connected with ${person.name}, click to remove`
                                : isPending
                                  ? `Connection request sent to ${person.name}`
                                  : `Connect with ${person.name}`
                            }
                          >
                            {isConnected ? 'Connected' : isPending ? 'Requested' : 'Connect'}
                          </button>
                        )}
                        {isPending && (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => handleCancelRequest(person)}
                            aria-label={`Cancel request to ${person.name}`}
                          >
                            Cancel
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={Boolean(pendingRemove)}
        title="Remove connection?"
        message={
          pendingRemove
            ? `Are you sure you want to remove ${pendingRemove.name} from your connections?`
            : ''
        }
        confirmLabel="Remove Connection"
        cancelLabel="Keep Connection"
        variant="danger"
        onConfirm={handleConfirmRemove}
        onCancel={() => setPendingRemove(null)}
      />

      {/* Add Alumni Profile Modal */}
      {!currentUser && isAddAlumniOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-add-alumni-title"
        >
          <div className="modal-content card">
            <div className="modal-header">
              <h3 id="modal-add-alumni-title">Add Alumni Mentor Profile</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setIsAddAlumniOpen(false)}
                aria-label="Close modal"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleCreateAlumni} className="modal-form">
              <div className="form-group">
                <label htmlFor="new-alumni-name" className="form-label">
                  Full Name *
                </label>
                <input
                  id="new-alumni-name"
                  type="text"
                  className="form-input"
                  required
                  placeholder="e.g. Varun Reddy"
                  value={newAlumniForm.name}
                  onChange={(e) =>
                    setNewAlumniForm({ ...newAlumniForm, name: e.target.value })
                  }
                />
              </div>

              <div className="modal-form-row">
                <div className="form-group">
                  <label htmlFor="new-alumni-role" className="form-label">
                    Job Role *
                  </label>
                  <input
                    id="new-alumni-role"
                    type="text"
                    className="form-input"
                    required
                    placeholder="e.g. Senior Backend Engineer"
                    value={newAlumniForm.role}
                    onChange={(e) =>
                      setNewAlumniForm({ ...newAlumniForm, role: e.target.value })
                    }
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="new-alumni-comp" className="form-label">
                    Company / Organization *
                  </label>
                  <input
                    id="new-alumni-comp"
                    type="text"
                    className="form-input"
                    required
                    placeholder="e.g. Razorpay, Swiggy, Google"
                    value={newAlumniForm.company}
                    onChange={(e) =>
                      setNewAlumniForm({ ...newAlumniForm, company: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="modal-form-row">
                <div className="form-group">
                  <label htmlFor="new-alumni-grad" className="form-label">
                    Graduation Year
                  </label>
                  <input
                    id="new-alumni-grad"
                    type="text"
                    className="form-input"
                    placeholder="e.g. 2023"
                    value={newAlumniForm.graduationYear}
                    onChange={(e) =>
                      setNewAlumniForm({ ...newAlumniForm, graduationYear: e.target.value })
                    }
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="new-alumni-loc" className="form-label">
                    Location
                  </label>
                  <input
                    id="new-alumni-loc"
                    type="text"
                    className="form-input"
                    placeholder="e.g. Bengaluru, India"
                    value={newAlumniForm.location}
                    onChange={(e) =>
                      setNewAlumniForm({ ...newAlumniForm, location: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="new-alumni-dept" className="form-label">
                  Graduated Branch / Department ({TOTAL_CAMPUS_BRANCHES} Branches)
                </label>
                <select
                  id="new-alumni-dept"
                  className="form-select"
                  value={newAlumniForm.department}
                  onChange={(e) =>
                    setNewAlumniForm({ ...newAlumniForm, department: e.target.value })
                  }
                >
                  {CAMPUS_BRANCHES.map((b) => (
                    <option key={b.code} value={b.name}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="new-alumni-skills" className="form-label">
                  Skills &amp; Technologies (comma-separated)
                </label>
                <input
                  id="new-alumni-skills"
                  type="text"
                  className="form-input"
                  placeholder="e.g. java, spring boot, redis, kubernetes"
                  value={newAlumniForm.skillsText}
                  onChange={(e) =>
                    setNewAlumniForm({ ...newAlumniForm, skillsText: e.target.value })
                  }
                />
              </div>

              <div className="modal-form-row">
                <div className="form-group">
                  <label htmlFor="new-alumni-linkedin" className="form-label">
                    LinkedIn URL (Optional)
                  </label>
                  <input
                    id="new-alumni-linkedin"
                    type="text"
                    inputMode="url"
                    className="form-input"
                    placeholder="https://www.linkedin.com/in/username"
                    value={newAlumniForm.linkedinUrl}
                    onChange={(e) =>
                      setNewAlumniForm({ ...newAlumniForm, linkedinUrl: e.target.value })
                    }
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="new-alumni-github" className="form-label">
                    GitHub URL (Optional)
                  </label>
                  <input
                    id="new-alumni-github"
                    type="text"
                    inputMode="url"
                    className="form-input"
                    placeholder="https://github.com/username"
                    value={newAlumniForm.githubUrl}
                    onChange={(e) =>
                      setNewAlumniForm({ ...newAlumniForm, githubUrl: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="new-alumni-portfolio" className="form-label">
                  Portfolio URL (Optional)
                </label>
                <input
                  id="new-alumni-portfolio"
                  type="text"
                  inputMode="url"
                  className="form-input"
                  placeholder="https://yourportfolio.dev"
                  value={newAlumniForm.portfolioUrl}
                  onChange={(e) =>
                    setNewAlumniForm({ ...newAlumniForm, portfolioUrl: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label htmlFor="new-alumni-bio" className="form-label">
                  Short Bio / Mentorship Topics
                </label>
                <textarea
                  id="new-alumni-bio"
                  className="form-textarea"
                  rows={3}
                  placeholder="What topics can students ask you for guidance on?"
                  value={newAlumniForm.bio}
                  onChange={(e) =>
                    setNewAlumniForm({ ...newAlumniForm, bio: e.target.value })
                  }
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setIsAddAlumniOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Create Alumni Profile
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
