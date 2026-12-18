import { useState, useMemo } from 'react';

export function OverviewSection({ dashboardState, onNavigateSection }) {
  const {
    members = [],
    joinRequests = [],
    events = [],
    tasks = [],
    announcements = [],
    discussions = [],
    activityLog = [],
  } = dashboardState;

  const activeMembers = members.filter((m) => m.status === 'Active').length;
  const upcomingEvents = events.filter((e) => e.status === 'Upcoming');
  const pendingTasks = tasks.filter((t) => t.status !== 'Completed');
  const openQueries = discussions.filter((d) => d.status !== 'Resolved').length;

  return (
    <div className="cdash-main">
      <div className="cdash-section-head">
        <div>
          <h2>Community Overview</h2>
          <p className="cdash-section-desc">
            Snapshot of community membership, upcoming schedule, open tasks, and recent admin activity.
          </p>
        </div>
      </div>

      <div className="cdash-kpi-grid">
        <article className="card cdash-kpi-card">
          <span className="cdash-kpi-label">Total Members</span>
          <span className="cdash-kpi-value">{members.length}</span>
          <span className="cdash-kpi-foot">
            {activeMembers} active · {joinRequests.length} join requests
          </span>
        </article>
        <article className="card cdash-kpi-card">
          <span className="cdash-kpi-label">Active Members</span>
          <span className="cdash-kpi-value">{activeMembers}</span>
          <span className="cdash-kpi-foot">
            {members.length > 0 ? Math.round((activeMembers / members.length) * 100) : 0}% active roster
          </span>
        </article>
        <article className="card cdash-kpi-card">
          <span className="cdash-kpi-label">Upcoming Events</span>
          <span className="cdash-kpi-value">{upcomingEvents.length}</span>
          <span className="cdash-kpi-foot">{events.length} total events organized</span>
        </article>
        <article className="card cdash-kpi-card">
          <span className="cdash-kpi-label">Pending Tasks</span>
          <span className="cdash-kpi-value">{pendingTasks.length}</span>
          <span className="cdash-kpi-foot">
            {tasks.filter((t) => t.status === 'Completed').length} completed · {openQueries} open queries
          </span>
        </article>
      </div>

      <div className="cdash-two-col">
        <section className="card cdash-panel" aria-label="Upcoming events overview">
          <div className="cdash-panel-head">
            <h3>Upcoming Events</h3>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => onNavigateSection('events')}
            >
              Manage Events
            </button>
          </div>
          {upcomingEvents.length === 0 ? (
            <p className="card-muted">No upcoming events scheduled.</p>
          ) : (
            <div className="cdash-list">
              {upcomingEvents.slice(0, 3).map((ev) => (
                <div key={ev.id} className="cdash-item-card">
                  <div className="cdash-item-top">
                    <h4 className="cdash-item-title">{ev.title}</h4>
                    <span className="tag">{(ev.registrations || []).length}/{ev.capacity}</span>
                  </div>
                  <div className="cdash-item-meta">
                    <span>{ev.date} · {ev.time}</span>
                    <span>{ev.venue}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card cdash-panel" aria-label="Pending tasks overview">
          <div className="cdash-panel-head">
            <h3>Pending &amp; Active Tasks</h3>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => onNavigateSection('tasks')}
            >
              Manage Tasks
            </button>
          </div>
          {pendingTasks.length === 0 ? (
            <p className="card-muted">All tasks are completed.</p>
          ) : (
            <div className="cdash-list">
              {pendingTasks.slice(0, 3).map((task) => (
                <div key={task.id} className="cdash-item-card">
                  <div className="cdash-item-top">
                    <h4 className="cdash-item-title">{task.title}</h4>
                    <span className={`tag ${task.priority === 'High' ? 'badge-error' : 'badge-warning'}`}>
                      {task.priority}
                    </span>
                  </div>
                  <div className="cdash-item-meta">
                    <span>Assignee: {task.assignee}</span>
                    <span>Due: {task.deadline}</span>
                    <span>Status: {task.status}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="cdash-two-col">
        <section className="card cdash-panel" aria-label="Published announcements summary">
          <div className="cdash-panel-head">
            <h3>Announcements</h3>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => onNavigateSection('announcements')}
            >
              Manage Announcements
            </button>
          </div>
          {announcements.length === 0 ? (
            <p className="card-muted">No announcements created yet.</p>
          ) : (
            <div className="cdash-list">
              {announcements.slice(0, 3).map((ann) => (
                <div key={ann.id} className="cdash-item-card">
                  <div className="cdash-item-top">
                    <h4 className="cdash-item-title">{ann.title}</h4>
                    <span
                      className={`tag ${
                        ann.status === 'Published'
                          ? 'badge-success'
                          : ann.status === 'Scheduled'
                          ? 'badge-warning'
                          : ''
                      }`}
                    >
                      {ann.status}
                    </span>
                  </div>
                  <p className="cdash-item-body">{ann.content}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card cdash-panel" aria-label="Recent administrative activities">
          <div className="cdash-panel-head">
            <h3>Recent Activities</h3>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => onNavigateSection('activity')}
            >
              Full Activity Log
            </button>
          </div>
          {activityLog.length === 0 ? (
            <p className="card-muted">Administrative actions will appear here automatically.</p>
          ) : (
            <div className="cdash-list">
              {activityLog.slice(0, 4).map((entry) => (
                <div key={entry.id} className="cdash-item-card">
                  <div className="cdash-item-top">
                    <span className="tag">{entry.category}</span>
                    <time className="cdash-item-meta">{entry.timestamp}</time>
                  </div>
                  <div className="cdash-item-title">{entry.action}</div>
                  <p className="cdash-item-body">{entry.detail}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function AnalyticsSection({ dashboardState }) {
  const { members = [], events = [], tasks = [], discussions = [], resources = [] } = dashboardState;

  const activeCount = members.filter((m) => m.status === 'Active').length;
  const avgEngagement = members.length
    ? Math.round(members.reduce((sum, m) => sum + Number(m.engagementScore || 70), 0) / members.length)
    : 0;

  const completedTasks = tasks.filter((t) => t.status === 'Completed').length;
  const inProgressTasks = tasks.filter((t) => t.status === 'In Progress').length;
  const pendingTasks = tasks.filter((t) => t.status === 'Pending').length;
  const taskCompletionRate = tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 0;

  const totalRegistrations = events.reduce((sum, e) => sum + (e.registrations || []).length, 0);
  const totalCheckedIn = events.reduce(
    (sum, e) => sum + (e.registrations || []).filter((r) => r.status === 'Checked In').length,
    0
  );
  const attendanceRate = totalRegistrations
    ? Math.round((totalCheckedIn / totalRegistrations) * 100)
    : 0;

  const resolvedDiscussions = discussions.filter((d) => d.status === 'Resolved').length;

  return (
    <div className="cdash-main">
      <div className="cdash-section-head">
        <div>
          <h2>Reports &amp; Analytics</h2>
          <p className="cdash-section-desc">
            Monitor member engagement, event participation, attendance rates, and task completion.
          </p>
        </div>
      </div>

      <div className="cdash-kpi-grid">
        <article className="card cdash-kpi-card">
          <span className="cdash-kpi-label">Avg. Engagement</span>
          <span className="cdash-kpi-value">{avgEngagement}%</span>
          <span className="cdash-kpi-foot">{activeCount} of {members.length} members active</span>
        </article>
        <article className="card cdash-kpi-card">
          <span className="cdash-kpi-label">Event Attendance</span>
          <span className="cdash-kpi-value">{attendanceRate}%</span>
          <span className="cdash-kpi-foot">{totalCheckedIn} checked in / {totalRegistrations} registered</span>
        </article>
        <article className="card cdash-kpi-card">
          <span className="cdash-kpi-label">Task Completion</span>
          <span className="cdash-kpi-value">{taskCompletionRate}%</span>
          <span className="cdash-kpi-foot">{completedTasks} of {tasks.length} tasks done</span>
        </article>
        <article className="card cdash-kpi-card">
          <span className="cdash-kpi-label">Query Resolution</span>
          <span className="cdash-kpi-value">
            {discussions.length ? Math.round((resolvedDiscussions / discussions.length) * 100) : 0}%
          </span>
          <span className="cdash-kpi-foot">{resolvedDiscussions} resolved · {resources.length} resources shared</span>
        </article>
      </div>

      <div className="cdash-two-col">
        <section className="card cdash-panel" aria-label="Member engagement breakdown">
          <div className="cdash-panel-head">
            <h3>Member Engagement</h3>
          </div>
          <div className="cdash-list">
            {members.map((member) => (
              <div key={member.id} className="cdash-bar-row">
                <div className="cdash-bar-label">
                  <span>{member.name} ({member.role})</span>
                  <span>{member.engagementScore || 0}%</span>
                </div>
                <div className="cdash-progress-track">
                  <div
                    className={`cdash-progress-fill ${
                      (member.engagementScore || 0) >= 80
                        ? 'is-success'
                        : (member.engagementScore || 0) < 55
                        ? 'is-warning'
                        : ''
                    }`}
                    style={{ width: `${Math.min(100, Number(member.engagementScore || 0))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="card cdash-panel" aria-label="Event participation and task breakdown">
          <div className="cdash-panel-head">
            <h3>Event Participation &amp; Capacity</h3>
          </div>
          <div className="cdash-list">
            {events.map((ev) => {
              const regCount = (ev.registrations || []).length;
              const pct = ev.capacity ? Math.min(100, Math.round((regCount / ev.capacity) * 100)) : 0;
              return (
                <div key={ev.id} className="cdash-bar-row">
                  <div className="cdash-bar-label">
                    <span>{ev.title}</span>
                    <span>{regCount}/{ev.capacity} ({pct}%)</span>
                  </div>
                  <div className="cdash-progress-track">
                    <div className="cdash-progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="cdash-panel-head">
            <h3>Task Status Breakdown</h3>
          </div>
          <div className="cdash-list">
            {[
              { label: 'Completed', count: completedTasks, cls: 'is-success' },
              { label: 'In Progress', count: inProgressTasks, cls: '' },
              { label: 'Pending', count: pendingTasks, cls: 'is-warning' },
            ].map((row) => {
              const pct = tasks.length ? Math.round((row.count / tasks.length) * 100) : 0;
              return (
                <div key={row.label} className="cdash-bar-row">
                  <div className="cdash-bar-label">
                    <span>{row.label}</span>
                    <span>{row.count} ({pct}%)</span>
                  </div>
                  <div className="cdash-progress-track">
                    <div className={`cdash-progress-fill ${row.cls}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

export function ActivityLogSection({ activityLog = [] }) {
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [query, setQuery] = useState('');

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(activityLog.map((item) => item.category)))],
    [activityLog]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activityLog.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return `${item.action} ${item.detail} ${item.actor} ${item.category}`.toLowerCase().includes(q);
    });
  }, [activityLog, categoryFilter, query]);

  return (
    <div className="cdash-main">
      <div className="cdash-section-head">
        <div>
          <h2>Activity Log</h2>
          <p className="cdash-section-desc">
            Automatic audit trail of member, announcement, event, task, resource, and meeting actions.
          </p>
        </div>
      </div>

      <div className="card cdash-panel">
        <div className="cdash-toolbar">
          <input
            type="search"
            className="form-input cdash-search-input"
            placeholder="Search activity log..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search activity log"
          />
          <select
            className="form-select cdash-inline-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter activity log by category"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'All' ? 'All Categories' : cat}
              </option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <p className="card-muted">No administrative activity entries match your filter.</p>
        ) : (
          <div className="cdash-table-wrap">
            <table className="cdash-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Category</th>
                  <th>Action</th>
                  <th>Details</th>
                  <th>Performed By</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((entry) => (
                  <tr key={entry.id}>
                    <td data-label="Timestamp"><time>{entry.timestamp}</time></td>
                    <td data-label="Category"><span className="tag">{entry.category}</span></td>
                    <td data-label="Action"><strong>{entry.action}</strong></td>
                    <td data-label="Details">{entry.detail}</td>
                    <td data-label="Performed By">{entry.actor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
