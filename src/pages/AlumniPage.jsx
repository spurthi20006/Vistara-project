import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { SkeletonCard } from '../components/Skeleton';
import { ConfirmModal } from '../components/ConfirmModal';
import { AlumniVerificationBadge } from '../components/AlumniVerificationBadge';
import { useAppData } from '../context/AppDataContext';
import { useConnections } from '../context/ConnectionContext';
import { useToast } from '../hooks/useToast';
import { getBranches } from '../services/profileService';
import { userDiscoveryService } from '../services/userDiscoveryService';
import './DirectoryPages.css';
import './ProfileDetailPage.css';

const PAGE_SIZE = 12;
const INITIAL_FILTERS = {
  search: '',
  branchCode: '',
  graduationYear: '',
  skill: '',
  verificationStatus: '',
};

export function AlumniPage() {
  const { currentUser } = useAppData();
  const {
    canManage,
    loading: connectionsLoading,
    error: connectionsError,
    peerStates,
    loadConnections,
    sendRequest,
    acceptRequest,
    removeConnection,
  } = useConnections();
  const { showToast } = useToast();
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [page, setPage] = useState(0);
  const [retryCount, setRetryCount] = useState(0);
  const [directory, setDirectory] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [branches, setBranches] = useState([]);
  const [branchesError, setBranchesError] = useState('');
  const [pendingRemove, setPendingRemove] = useState(null);
  const [mutatingUserId, setMutatingUserId] = useState('');

  const loadBranches = useCallback(async () => {
    setBranchesError('');
    try {
      setBranches(await getBranches());
    } catch (loadError) {
      setBranchesError(loadError.message || 'Could not load branch options.');
    }
  }, []);

  useEffect(() => {
    void loadBranches();
  }, [loadBranches]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError('');

    const timer = window.setTimeout(async () => {
      try {
        const result = await userDiscoveryService.listAlumni(currentUser.role, {
          search: filters.search.trim() || undefined,
          branchCode: filters.branchCode || undefined,
          graduationYear: filters.graduationYear || undefined,
          skill: filters.skill.trim() || undefined,
          verificationStatus: filters.verificationStatus || undefined,
          page,
          size: PAGE_SIZE,
        });
        if (!cancelled) setDirectory(result);
      } catch (loadError) {
        if (!cancelled) setError(loadError.message || 'Could not load alumni profiles.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [currentUser.role, filters, page, retryCount]);

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(0);
  };

  const handleConnectionAction = async (person, action) => {
    setMutatingUserId(person.id);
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
      }
    } catch (actionError) {
      showToast({
        type: 'error',
        title: 'Connection update failed',
        message: actionError.message || 'Could not update this connection.',
      });
    } finally {
      setMutatingUserId('');
    }
  };

  const handleConfirmRemove = async () => {
    if (!pendingRemove) return;
    const person = pendingRemove;
    setMutatingUserId(person.id);
    try {
      await removeConnection(person.id);
      showToast({
        type: 'info',
        title: 'Connection removed',
        message: `${person.name} was removed from your connections.`,
      });
      setPendingRemove(null);
    } catch (actionError) {
      showToast({
        type: 'error',
        title: 'Connection update failed',
        message: actionError.message || 'Could not remove this connection.',
      });
    } finally {
      setMutatingUserId('');
    }
  };

  const alumni = directory?.content || [];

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
              Search alumni
            </label>
            <input
              id="alumni-filter-search"
              type="search"
              className="form-input"
              placeholder="Search by name, company, or keyword..."
              value={filters.search}
              onChange={(event) => updateFilter('search', event.target.value)}
            />
          </div>
          <div className="filter-control">
            <label htmlFor="alumni-filter-branch" className="form-label">
              Branch ({branches.length})
            </label>
            <select
              id="alumni-filter-branch"
              className="form-select"
              value={filters.branchCode}
              onChange={(event) => updateFilter('branchCode', event.target.value)}
              disabled={Boolean(branchesError)}
            >
              <option value="">All Branches</option>
              {branches.map((branch) => (
                <option key={branch.code} value={branch.code}>
                  {branch.name}
                </option>
              ))}
            </select>
          </div>
          <div className="filter-control">
            <label htmlFor="alumni-filter-grad-year" className="form-label">
              Graduation Year
            </label>
            <input
              id="alumni-filter-grad-year"
              type="number"
              className="form-input"
              min="1900"
              max="2200"
              placeholder="Any year"
              value={filters.graduationYear}
              onChange={(event) => updateFilter('graduationYear', event.target.value)}
            />
          </div>
          <div className="filter-control">
            <label htmlFor="alumni-filter-skill" className="form-label">
              Skill
            </label>
            <input
              id="alumni-filter-skill"
              type="search"
              className="form-input"
              placeholder="Filter by skill"
              value={filters.skill}
              onChange={(event) => updateFilter('skill', event.target.value)}
            />
          </div>
          <div className="filter-control">
            <label htmlFor="alumni-filter-verification" className="form-label">
              Verification
            </label>
            <select
              id="alumni-filter-verification"
              className="form-select"
              value={filters.verificationStatus}
              onChange={(event) => updateFilter('verificationStatus', event.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="APPROVED">Approved</option>
              <option value="PENDING">Pending</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
        </div>

        {branchesError && (
          <div className="card-muted" role="alert">
            <p>{branchesError}</p>
            <button type="button" className="btn btn-outline btn-sm" onClick={loadBranches}>
              Retry branches
            </button>
          </div>
        )}
        {connectionsError && canManage && (
          <div className="card-muted" role="alert">
            <p>{connectionsError}</p>
            <button type="button" className="btn btn-outline btn-sm" onClick={loadConnections}>
              Retry connections
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="card-grid" role="status" aria-label="Loading alumni directory">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : error ? (
          <div className="card" role="alert">
            <h2>Alumni profiles could not be loaded</h2>
            <p className="card-muted">{error}</p>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setRetryCount((count) => count + 1)}
            >
              Retry
            </button>
          </div>
        ) : alumni.length === 0 ? (
          <div className="card">
            <h2>No matching alumni found</h2>
            <p className="card-muted">Adjust your search or filters and try again.</p>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setFilters(INITIAL_FILTERS);
                setPage(0);
              }}
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="card-grid">
            {alumni.map((person) => {
              const state = peerStates[person.id] || 'NONE';
              const actionsDisabled =
                !canManage || connectionsLoading || Boolean(connectionsError) || Boolean(mutatingUserId);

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
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          gap: '0.45rem',
                        }}
                      >
                        <h2 className="card-heading">
                          <Link to={`/alumni/${person.id}`}>{person.name}</Link>
                        </h2>
                        <AlumniVerificationBadge record={person} compact />
                      </div>
                      <p className="profile-role">
                        {person.role || 'Alumni'}{person.company ? ` · ${person.company}` : ''}
                      </p>
                      <p className="profile-batch">
                        {person.department}
                        {person.graduationYear ? ` · Class of ${person.graduationYear}` : ''}
                      </p>
                    </div>
                  </div>
                  {person.mentorshipTopics.length > 0 && (
                    <p className="card-muted">
                      Mentorship: {person.mentorshipTopics.slice(0, 3).join(', ')}
                    </p>
                  )}
                  <div className="card-actions-row">
                    {person.id !== currentUser?.id && (
                      <Link to={`/messages?to=${person.id}`} className="btn btn-outline btn-sm">
                        Message
                      </Link>
                    )}
                    {canManage && person.id !== currentUser?.id && state === 'INCOMING' && (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={actionsDisabled}
                          onClick={() => handleConnectionAction(person, 'accept')}
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={actionsDisabled}
                          onClick={() => handleConnectionAction(person, 'decline')}
                        >
                          Decline
                        </button>
                      </>
                    )}
                    {canManage && person.id !== currentUser?.id && state !== 'INCOMING' && (
                      <button
                        type="button"
                        className={`btn btn-sm ${
                          state === 'CONNECTED'
                            ? 'btn-peer-connected'
                            : state === 'PENDING'
                              ? 'btn-secondary btn-peer-requested'
                              : 'btn-primary'
                        }`}
                        disabled={actionsDisabled || state === 'PENDING'}
                        onClick={() => {
                          if (state === 'CONNECTED') setPendingRemove(person);
                          else if (state === 'NONE') handleConnectionAction(person, 'connect');
                        }}
                        aria-label={
                          state === 'CONNECTED'
                            ? `Connected with ${person.name}, click to remove`
                            : state === 'PENDING'
                              ? `Connection request sent to ${person.name}`
                              : `Connect with ${person.name}`
                        }
                      >
                        {state === 'CONNECTED'
                          ? 'Connected'
                          : state === 'PENDING'
                            ? 'Requested'
                            : 'Connect'}
                      </button>
                    )}
                    {canManage && person.id !== currentUser?.id && state === 'PENDING' && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={actionsDisabled}
                        onClick={() => handleConnectionAction(person, 'cancel')}
                        aria-label={`Cancel request to ${person.name}`}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {!isLoading && !error && (directory?.totalPages || 0) > 1 && (
          <nav className="card-actions-row" aria-label="Alumni directory pages">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={directory.first}
              onClick={() => setPage((current) => Math.max(0, current - 1))}
            >
              Previous
            </button>
            <span className="card-muted">
              Page {directory.page + 1} of {directory.totalPages}
            </span>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={directory.last}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </button>
          </nav>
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
    </section>
  );
}
