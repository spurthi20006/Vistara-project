import { useState, useEffect, useCallback, useRef } from 'react';
import {
  AUDIT_ACTION_TYPES,
  adminService,
  formatAuditDetails,
} from '../../services/adminService.js';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import './UserManagementPanel.css';

const PAGE_SIZE_OPTIONS = [10, 20, 50];

function formatActionLabel(actionType) {
  if (!actionType) return 'Unknown Action';
  return String(actionType)
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function getActionBadgeClass(actionType) {
  const upper = String(actionType || '').toUpperCase();
  if (
    upper.includes('DELETED') ||
    upper.includes('SUSPENDED') ||
    upper.includes('REJECTED')
  ) {
    return 'badge-error';
  }
  if (
    upper.includes('CREATED') ||
    upper.includes('APPROVED') ||
    upper.includes('REACTIVATED') ||
    upper.includes('VERIFICATION')
  ) {
    return 'badge-success';
  }
  if (upper.includes('PINNED') || upper.includes('MIGRATED')) {
    return 'badge-warning';
  }
  return '';
}

function formatTimestamp(isoString) {
  if (!isoString) return '—';
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return String(isoString);
  return parsed.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function truncateText(value, maxLen = 40) {
  const str = String(value || '');
  if (str.length <= maxLen) return str;
  return `${str.slice(0, maxLen)}…`;
}

function AuditLogDetailModal({ entry, onClose }) {
  const dialogRef = useRef(null);
  useFocusTrap(dialogRef, Boolean(entry), onClose);

  useEffect(() => {
    if (!entry) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [entry]);

  if (!entry) return null;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="modal-content um-modal-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="audit-detail-modal-title"
        tabIndex={-1}
      >
        <div className="modal-header">
          <div>
            <h3 id="audit-detail-modal-title">{formatActionLabel(entry.actionType)}</h3>
            <span className={`tag ${getActionBadgeClass(entry.actionType)}`}>
              {entry.actionType}
            </span>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close audit log details"
          >
            &times;
          </button>
        </div>

        <div className="um-detail-grid" style={{ display: 'grid', gap: '0.75rem', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <div className="um-detail-item">
            <span className="um-detail-label">Timestamp</span>
            <span className="um-detail-val">{formatTimestamp(entry.createdAt)}</span>
          </div>
          <div className="um-detail-item">
            <span className="um-detail-label">Admin Actor</span>
            <span className="um-detail-val">{entry.adminName}</span>
            {entry.adminEmail && <span className="um-email-cell">{entry.adminEmail}</span>}
          </div>
          <div className="um-detail-item">
            <span className="um-detail-label">Target Entity</span>
            <span className="um-detail-val">{entry.targetEntityType || '—'}</span>
            {entry.targetId && (
              <span className="um-user-submeta" style={{ wordBreak: 'break-all' }}>
                ID: {entry.targetId}
              </span>
            )}
          </div>
          <div className="um-detail-item">
            <span className="um-detail-label">Target Account</span>
            <span className="um-detail-val">{entry.targetEmail || '—'}</span>
            {entry.targetRole && <span className="um-user-submeta">Role: {entry.targetRole}</span>}
          </div>
        </div>

        {entry.reason && (
          <div className="um-detail-item" style={{ marginTop: '0.75rem' }}>
            <span className="um-detail-label">Reason</span>
            <span className="um-detail-val">{entry.reason}</span>
          </div>
        )}

        <div className="um-detail-item" style={{ marginTop: '0.75rem' }}>
          <span className="um-detail-label">Metadata (details)</span>
          <pre
            style={{
              margin: '0.35rem 0 0',
              padding: '0.75rem',
              borderRadius: '8px',
              background: 'var(--bg-subtle, rgba(15, 23, 42, 0.05))',
              fontSize: '0.82rem',
              overflowX: 'auto',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {formatAuditDetails(entry.details)}
          </pre>
        </div>

        <div className="modal-actions" style={{ marginTop: '1rem' }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function AuditLogsPanel() {
  const [searchTerm, setSearchTerm] = useState('');
  const [actionTypeFilter, setActionTypeFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [logsPage, setLogsPage] = useState({
    content: [],
    page: 0,
    size: 20,
    totalElements: 0,
    totalPages: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedEntry, setSelectedEntry] = useState(null);
  const requestIdRef = useRef(0);

  const loadAuditLogs = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError('');
    try {
      const response = await adminService.listAuditLogs({
        actionType: actionTypeFilter === 'ALL' ? undefined : actionTypeFilter,
        search: searchTerm.trim() || undefined,
        page: page - 1,
        size: pageSize,
      });
      if (requestId !== requestIdRef.current) return;
      setLogsPage(response);
    } catch (loadError) {
      if (requestId === requestIdRef.current) {
        setError(loadError?.message || 'Unable to load audit logs.');
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [actionTypeFilter, page, pageSize, searchTerm]);

  useEffect(() => {
    setPage(1);
  }, [actionTypeFilter, searchTerm, pageSize]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAuditLogs();
    }, searchTerm.trim() ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [loadAuditLogs, searchTerm]);

  const entries = logsPage.content || [];
  const totalItems = Number(logsPage.totalElements) || 0;
  const totalPages = Math.max(1, Number(logsPage.totalPages) || 1);
  const currentPage = (Number(logsPage.page) || 0) + 1;
  const startIndex = totalItems ? (currentPage - 1) * pageSize : 0;
  const endIndex = Math.min(startIndex + entries.length, totalItems);
  const hasActiveFilters = searchTerm.trim() !== '' || actionTypeFilter !== 'ALL';

  const handleResetFilters = () => {
    setSearchTerm('');
    setActionTypeFilter('ALL');
    setPage(1);
  };

  return (
    <div className="um-root">
      <article className="card adash-panel">
        <div className="um-header-bar">
          <div>
            <h2 className="um-header-title">📝 Audit Logs</h2>
            <p className="um-header-subtitle">
              Immutable, read-only ledger of administrative actions across Vistara.
            </p>
          </div>
          <span className="tag badge-success">Read-Only Ledger</span>
        </div>
      </article>

      <article className="card um-controls-card" aria-label="Search and filter audit logs">
        <div className="um-controls-grid">
          <div className="um-control-field">
            <label htmlFor="audit-search" className="um-control-label">
              Search Target Email, Action, or Reason
            </label>
            <input
              id="audit-search"
              type="search"
              className="form-input"
              placeholder="Search target email, action, or reason..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="um-control-field">
            <label htmlFor="audit-action-filter" className="um-control-label">
              Action Type
            </label>
            <select
              id="audit-action-filter"
              className="form-select"
              value={actionTypeFilter}
              onChange={(e) => setActionTypeFilter(e.target.value)}
            >
              <option value="ALL">All Action Types</option>
              {AUDIT_ACTION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {formatActionLabel(type)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="um-controls-meta">
          <span>
            {totalItems === 0
              ? '0 matching audit records'
              : `Showing ${startIndex + 1}–${endIndex} of ${totalItems} records`}
          </span>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.6rem' }}>
            {hasActiveFilters && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleResetFilters}
              >
                Reset Filters
              </button>
            )}
            <label
              htmlFor="audit-page-size"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.84rem' }}
            >
              <span>Rows:</span>
              <select
                id="audit-page-size"
                className="form-select"
                style={{ width: 'auto', minHeight: '36px', padding: '0.25rem 0.5rem' }}
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
              >
                {PAGE_SIZE_OPTIONS.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </article>

      <article className="card um-table-card">
        {error ? (
          <div className="um-empty-state" role="alert">
            <h3>Unable to load audit logs</h3>
            <p>{error}</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void loadAuditLogs()}>
              Retry
            </button>
          </div>
        ) : isLoading ? (
          <div className="um-empty-state" role="status">
            <p>Loading audit logs…</p>
          </div>
        ) : entries.length === 0 ? (
          <div className="um-empty-state" role="status">
            <h3>{totalItems === 0 && !hasActiveFilters ? 'No audit records yet' : 'No audit records match your filters'}</h3>
            <p>
              {totalItems === 0 && !hasActiveFilters
                ? 'Administrative actions recorded by the backend will appear here chronologically.'
                : 'Try adjusting your search query or action type filter.'}
            </p>
            {hasActiveFilters && (
              <button type="button" className="btn btn-outline btn-sm" onClick={handleResetFilters}>
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="um-table-wrap">
              <table className="um-table">
                <thead>
                  <tr>
                    <th scope="col">Timestamp</th>
                    <th scope="col">Admin Actor</th>
                    <th scope="col">Action</th>
                    <th scope="col">Target</th>
                    <th scope="col">Reason</th>
                    <th scope="col">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr key={entry.id}>
                      <td data-label="Timestamp">{formatTimestamp(entry.createdAt)}</td>

                      <td data-label="Admin Actor">
                        <div className="um-user-name-cell">
                          <span className="um-user-name">{entry.adminName}</span>
                          {entry.adminEmail && (
                            <span className="um-user-submeta">{entry.adminEmail}</span>
                          )}
                        </div>
                      </td>

                      <td data-label="Action">
                        <span className={`tag ${getActionBadgeClass(entry.actionType)}`}>
                          {formatActionLabel(entry.actionType)}
                        </span>
                      </td>

                      <td data-label="Target">
                        <div className="um-user-name-cell">
                          <span>
                            {entry.targetEntityType || '—'}
                            {entry.targetRole ? ` (${entry.targetRole})` : ''}
                          </span>
                          {entry.targetEmail && (
                            <span className="um-email-cell">{truncateText(entry.targetEmail, 32)}</span>
                          )}
                          {entry.targetId && (
                            <span className="um-user-submeta" title={entry.targetId}>
                              ID: {truncateText(entry.targetId, 14)}
                            </span>
                          )}
                        </div>
                      </td>

                      <td data-label="Reason">
                        {entry.reason ? (
                          <span title={entry.reason}>{truncateText(entry.reason, 48)}</span>
                        ) : (
                          <span className="um-muted-na">—</span>
                        )}
                      </td>

                      <td data-label="Details">
                        <button
                          type="button"
                          className="btn btn-outline um-action-btn"
                          onClick={() => setSelectedEntry(entry)}
                          aria-label={`Inspect audit details for ${formatActionLabel(entry.actionType)}`}
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="um-pagination-bar">
              <span className="um-activity-meta">
                Page {currentPage} of {totalPages} ({totalItems} total)
              </span>

              <div className="um-pagination-controls" role="navigation" aria-label="Audit logs pagination">
                <button
                  type="button"
                  className="um-page-btn"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1 || isLoading}
                >
                  &larr; Prev
                </button>

                {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                  .slice(Math.max(0, currentPage - 3), Math.min(totalPages, currentPage + 2))
                  .map((pg) => (
                    <button
                      key={pg}
                      type="button"
                      className={`um-page-btn ${pg === currentPage ? 'is-current' : ''}`}
                      aria-current={pg === currentPage ? 'page' : undefined}
                      onClick={() => setPage(pg)}
                    >
                      {pg}
                    </button>
                  ))}

                <button
                  type="button"
                  className="um-page-btn"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage >= totalPages || isLoading}
                >
                  Next &rarr;
                </button>
              </div>
            </div>
          </>
        )}
      </article>

      <AuditLogDetailModal entry={selectedEntry} onClose={() => setSelectedEntry(null)} />
    </div>
  );
}
