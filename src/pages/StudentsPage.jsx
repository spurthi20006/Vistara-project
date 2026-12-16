import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { SkeletonCard } from '../components/Skeleton';
import { ConfirmModal } from '../components/ConfirmModal';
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
  academicYear: '',
  skill: '',
  verificationStatus: '',
};

export function StudentsPage() {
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
        const result = await userDiscoveryService.listStudents(currentUser.role, {
          search: filters.search.trim() || undefined,
          branchCode: filters.branchCode || undefined,
          academicYear: filters.academicYear || undefined,
          skill: filters.skill.trim() || undefined,
          verificationStatus: filters.verificationStatus || undefined,
          page,
          size: PAGE_SIZE,
        });
        if (!cancelled) setDirectory(result);
      } catch (loadError) {
        if (!cancelled) setError(loadError.message || 'Could not load student profiles.');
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

  const handleConnectionAction = async (student, action) => {
    setMutatingUserId(student.id);
    try {
      if (action === 'connect') {
        await sendRequest(student.id);
        showToast({
          type: 'success',
          title: 'Connection request sent',
          message: `Connection request sent to ${student.name}.`,
        });
      } else if (action === 'accept') {
        await acceptRequest(student.id);
        showToast({
          type: 'success',
          title: 'Connection accepted',
          message: `You are now connected with ${student.name}.`,
        });
      } else {
        await removeConnection(student.id);
        showToast({
          type: 'info',
          title: action === 'decline' ? 'Request declined' : 'Request cancelled',
          message:
            action === 'decline'
              ? `The request from ${student.name} was declined.`
              : `The request to ${student.name} was cancelled.`,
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
    const student = pendingRemove;
    setMutatingUserId(student.id);
    try {
      await removeConnection(student.id);
      showToast({
        type: 'info',
        title: 'Connection removed',
        message: `${student.name} was removed from your connections.`,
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

  const students = directory?.content || [];

  return (
    <section className="page-section">
      <PageMeta
        title="Student Profiles"
        description="Meet active Vistara students collaborating across software engineering, AI research, embedded hardware, and product design."
      />
      <div className="container">
        <h1 className="sr-only">Student Profiles</h1>

        <div className="filter-bar">
          <div className="filter-control">
            <label htmlFor="students-filter-search" className="form-label">
              Search students
            </label>
            <input
              id="students-filter-search"
              type="search"
              className="form-input"
              placeholder="Search by name or keyword..."
              value={filters.search}
              onChange={(event) => updateFilter('search', event.target.value)}
            />
          </div>
          <div className="filter-control">
            <label htmlFor="students-filter-branch" className="form-label">
              Branch ({branches.length})
            </label>
            <select
              id="students-filter-branch"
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
            <label htmlFor="students-filter-year" className="form-label">
              Academic Year
            </label>
            <input
              id="students-filter-year"
              type="search"
              className="form-input"
              value={filters.academicYear}
              placeholder="e.g. 3rd Year B.E"
              onChange={(event) => updateFilter('academicYear', event.target.value)}
            />
          </div>
          <div className="filter-control">
            <label htmlFor="students-filter-skill" className="form-label">
              Skill
            </label>
            <input
              id="students-filter-skill"
              type="search"
              className="form-input"
              placeholder="Filter by skill"
              value={filters.skill}
              onChange={(event) => updateFilter('skill', event.target.value)}
            />
          </div>
          <div className="filter-control">
            <label htmlFor="students-filter-verification" className="form-label">
              Verification
            </label>
            <select
              id="students-filter-verification"
              className="form-select"
              value={filters.verificationStatus}
              onChange={(event) => updateFilter('verificationStatus', event.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="VERIFIED">Verified</option>
              <option value="UNVERIFIED">Unverified</option>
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
          <div className="card-grid" role="status" aria-label="Loading student profiles">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : error ? (
          <div className="card" role="alert">
            <h2>Student profiles could not be loaded</h2>
            <p className="card-muted">{error}</p>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setRetryCount((count) => count + 1)}
            >
              Retry
            </button>
          </div>
        ) : students.length === 0 ? (
          <div className="card">
            <h2>No matching students found</h2>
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
            {students.map((student) => {
              const state = peerStates[student.id] || 'NONE';
              const actionsDisabled =
                !canManage || connectionsLoading || Boolean(connectionsError) || Boolean(mutatingUserId);

              return (
                <article key={student.id} className="card card-interactive">
                  <div className="profile-card-head">
                    <img
                      src={student.avatar}
                      alt={`${student.name} portrait`}
                      width="64"
                      height="64"
                      loading="lazy"
                      className="avatar-thumb"
                    />
                    <div className="profile-card-meta">
                      <h2 className="card-heading">
                        <Link to={`/students/${student.id}`}>{student.name}</Link>
                      </h2>
                      <p className="profile-role">{student.year || 'Student'}</p>
                      <p className="profile-batch">{student.department}</p>
                    </div>
                  </div>
                  <p className="card-muted">{student.bio}</p>
                  <div className="card-actions-row">
                    {student.id !== currentUser?.id && (
                      <Link to={`/messages?to=${student.id}`} className="btn btn-outline btn-sm">
                        Message
                      </Link>
                    )}
                    {canManage && student.id !== currentUser?.id && state === 'INCOMING' && (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={actionsDisabled}
                          onClick={() => handleConnectionAction(student, 'accept')}
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={actionsDisabled}
                          onClick={() => handleConnectionAction(student, 'decline')}
                        >
                          Decline
                        </button>
                      </>
                    )}
                    {canManage && student.id !== currentUser?.id && state !== 'INCOMING' && (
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
                          if (state === 'CONNECTED') setPendingRemove(student);
                          else if (state === 'NONE') handleConnectionAction(student, 'connect');
                        }}
                        aria-label={
                          state === 'CONNECTED'
                            ? `Connected with ${student.name}, click to remove`
                            : state === 'PENDING'
                              ? `Connection request sent to ${student.name}`
                              : `Add ${student.name} as a connection`
                        }
                      >
                        {state === 'CONNECTED' ? 'Connected' : state === 'PENDING' ? 'Requested' : 'Add Peer'}
                      </button>
                    )}
                    {canManage && student.id !== currentUser?.id && state === 'PENDING' && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={actionsDisabled}
                        onClick={() => handleConnectionAction(student, 'cancel')}
                        aria-label={`Cancel request to ${student.name}`}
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
          <nav className="card-actions-row" aria-label="Student directory pages">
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
