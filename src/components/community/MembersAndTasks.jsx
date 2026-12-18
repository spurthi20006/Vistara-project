import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../hooks/useToast';

const MEMBER_ROLES = [
  'President',
  'Vice President',
  'Technical Lead',
  'Events Coordinator',
  'Design & Media Lead',
  'Treasurer',
  'Onboarding Volunteer',
  'Member',
];

export function MembersSection({
  members = [],
  joinRequests = [],
  students = [],
  alumni = [],
  onAddMember,
  onUpdateMember,
  onRemoveMember,
  onApproveJoinRequest,
  onDeclineJoinRequest,
}) {
  const { showToast } = useToast();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [previewMember, setPreviewMember] = useState(null);
  const [requestRoles, setRequestRoles] = useState({});
  const [form, setForm] = useState({
    name: '',
    email: '',
    department: 'Computer Science & Engineering',
    year: '2nd Year B.E',
    role: 'Member',
    responsibility: '',
    status: 'Active',
  });

  const resolveProfileRoute = (person) => {
    if (person.studentId) return `/students/${person.studentId}`;
    const emailLower = String(person.email || '').trim().toLowerCase();
    const nameLower = String(person.name || '').trim().toLowerCase();
    const studentMatch = students.find(
      (s) =>
        (person.studentId && s.id === person.studentId) ||
        (emailLower && s.email?.toLowerCase() === emailLower) ||
        (nameLower && s.name?.toLowerCase() === nameLower)
    );
    if (studentMatch) return `/students/${studentMatch.id}`;
    const alumniMatch = alumni.find(
      (a) =>
        (emailLower && a.email?.toLowerCase() === emailLower) ||
        (nameLower && a.name?.toLowerCase() === nameLower)
    );
    if (alumniMatch) return `/alumni/${alumniMatch.id}`;
    return null;
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter((m) => {
      if (statusFilter !== 'All' && m.status !== statusFilter) return false;
      if (!q) return true;
      return `${m.name} ${m.email} ${m.role} ${m.responsibility} ${m.department}`
        .toLowerCase()
        .includes(q);
    });
  }, [members, query, statusFilter]);

  const resetForm = () => {
    setForm({
      name: '',
      email: '',
      department: 'Computer Science & Engineering',
      year: '2nd Year B.E',
      role: 'Member',
      responsibility: '',
      status: 'Active',
    });
    setEditingId(null);
    setShowForm(false);
  };

  const handleEdit = (member) => {
    setForm({
      name: member.name,
      email: member.email,
      department: member.department,
      year: member.year,
      role: member.role,
      responsibility: member.responsibility,
      status: member.status,
    });
    setEditingId(member.id);
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.name.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      showToast({
        type: 'error',
        title: 'Invalid member details',
        message: 'Enter a valid member name and email address.',
      });
      return;
    }

    try {
      if (editingId) {
        await onUpdateMember(editingId, {
          name: form.name.trim(),
          email: form.email.trim(),
          department: form.department.trim(),
          year: form.year.trim(),
          role: form.role,
          responsibility: form.responsibility.trim(),
          status: form.status,
        });
        showToast({
          type: 'success',
          title: 'Member updated',
          message: `Updated role & details for ${form.name.trim()}.`,
        });
      } else {
        await onAddMember(form);
        showToast({
          type: 'success',
          title: 'Member added',
          message: `${form.name.trim()} added to the community roster.`,
        });
      }
      resetForm();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Unable to save member',
        message: err?.message || 'Please try again.',
      });
    }
  };

  return (
    <div className="cdash-main">
      <div className="cdash-section-head">
        <div>
          <h2>Member Management</h2>
          <p className="cdash-section-desc">
            Add, edit, or remove community members and assign leadership roles and responsibilities.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => {
            if (showForm && !editingId) {
              resetForm();
            } else {
              setEditingId(null);
              setShowForm(true);
            }
          }}
        >
          {showForm && !editingId ? 'Close Form' : '+ Add Member'}
        </button>
      </div>

      {showForm && (
        <form className="cdash-form-card" onSubmit={handleSubmit}>
          <h3>{editingId ? 'Edit Member & Role' : 'Add New Member'}</h3>
          <div className="cdash-form-grid">
            <div className="form-field">
              <label htmlFor="mem-name" className="form-label">Full Name *</label>
              <input
                id="mem-name"
                type="text"
                className="form-input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Rhea Kapoor"
                disabled={Boolean(editingId)}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="mem-email" className="form-label">Email Address *</label>
              <input
                id="mem-email"
                type="email"
                className="form-input"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="rhea.kapoor@vistara.edu.in"
                disabled={Boolean(editingId)}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="mem-role" className="form-label">Assigned Role</label>
              <select
                id="mem-role"
                className="form-select"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                {MEMBER_ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="mem-status" className="form-label">Status</label>
              <select
                id="mem-status"
                className="form-select"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="mem-dept" className="form-label">Department</label>
              <input
                id="mem-dept"
                type="text"
                className="form-input"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                disabled={Boolean(editingId)}
              />
            </div>
            <div className="form-field">
              <label htmlFor="mem-year" className="form-label">Academic Year</label>
              <input
                id="mem-year"
                type="text"
                className="form-input"
                value={form.year}
                onChange={(e) => setForm({ ...form, year: e.target.value })}
                disabled={Boolean(editingId)}
              />
            </div>
          </div>
          <div className="form-field">
            <label htmlFor="mem-resp" className="form-label">Responsibilities</label>
            <input
              id="mem-resp"
              type="text"
              className="form-input"
              value={form.responsibility}
              onChange={(e) => setForm({ ...form, responsibility: e.target.value })}
              placeholder="e.g. Manage workshop check-ins and sponsor coordination"
            />
          </div>
          <div className="cdash-actions-row">
            <button type="submit" className="btn btn-primary btn-sm">
              {editingId ? 'Save Changes' : 'Add Member'}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={resetForm}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="card cdash-panel" aria-label="Pending member join requests">
        <div className="cdash-panel-head">
          <h3>Member Join Requests ({joinRequests.length})</h3>
          {joinRequests.length > 0 && (
            <span className="tag badge-warning">{joinRequests.length} pending</span>
          )}
        </div>
        {joinRequests.length === 0 ? (
          <p className="card-muted">No pending requests to join the community.</p>
        ) : (
          <div className="cdash-list">
            {joinRequests.map((req) => {
              const reqProfileRoute = resolveProfileRoute(req);
              const selectedRole = requestRoles[req.id] || 'Member';
              return (
                <article key={req.id} className="cdash-item-card">
                  <div className="cdash-item-top">
                    <div>
                      <h4 className="cdash-item-title">
                        {reqProfileRoute ? (
                          <Link
                            to={reqProfileRoute}
                            state={{ from: '/profile?section=members' }}
                            className="card-title-link"
                          >
                            {req.name}
                          </Link>
                        ) : (
                          <button
                            type="button"
                            className="card-title-link"
                            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                            onClick={() =>
                              setPreviewMember({
                                ...req,
                                role: 'Applicant',
                                status: 'Pending Approval',
                                responsibility: req.message,
                              })
                            }
                          >
                            {req.name}
                          </button>
                        )}
                      </h4>
                      <div className="cdash-item-meta">
                        <span>{req.email}</span>
                        <span>{req.year} · {req.department}</span>
                        <span>Requested: {req.requestedAt}</span>
                      </div>
                    </div>
                    <div className="cdash-actions-row">
                      <select
                        className="form-select cdash-inline-select"
                        value={selectedRole}
                        aria-label={`Assign role for ${req.name}`}
                        onChange={(e) =>
                          setRequestRoles((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                      >
                        {MEMBER_ROLES.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={async () => {
                          try {
                            await onApproveJoinRequest(req, selectedRole);
                            showToast({
                              type: 'success',
                              title: 'Member approved',
                              message: `${req.name} joined the community as ${selectedRole}.`,
                            });
                          } catch (err) {
                            showToast({
                              type: 'error',
                              title: 'Unable to approve request',
                              message: err?.message || 'Please try again.',
                            });
                          }
                        }}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={async () => {
                          try {
                            await onDeclineJoinRequest(req);
                            showToast({
                              type: 'info',
                              title: 'Request declined',
                              message: `Declined join request from ${req.name}.`,
                            });
                          } catch (err) {
                            showToast({
                              type: 'error',
                              title: 'Unable to decline request',
                              message: err?.message || 'Please try again.',
                            });
                          }
                        }}
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                  {req.message && <p className="cdash-item-body">{req.message}</p>}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <div className="card cdash-panel">
        <div className="cdash-toolbar">
          <input
            type="search"
            className="form-input cdash-search-input"
            placeholder="Search members by name, role, or responsibility..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search community members"
          />
          <select
            className="form-select cdash-inline-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter members by status"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <p className="card-muted">No members match your filter.</p>
        ) : (
          <div className="cdash-table-wrap">
            <table className="cdash-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Role &amp; Responsibilities</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((member) => {
                  const profileRoute = resolveProfileRoute(member);
                  return (
                  <tr key={member.id}>
                    <td data-label="Member">
                      {profileRoute ? (
                        <Link
                          to={profileRoute}
                          state={{ from: '/profile?section=members' }}
                          className="card-title-link"
                        >
                          <strong>{member.name}</strong>
                        </Link>
                      ) : (
                        <button
                          type="button"
                          className="card-title-link"
                          style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                          onClick={() => setPreviewMember(member)}
                        >
                          <strong>{member.name}</strong>
                        </button>
                      )}
                      <div className="cdash-item-meta">{member.email}</div>
                      <div className="cdash-item-meta">{member.year} · {member.department}</div>
                    </td>
                    <td data-label="Role & Responsibilities">
                      <span className="tag">{member.role}</span>
                      <p className="cdash-item-body">{member.responsibility}</p>
                    </td>
                    <td data-label="Status">
                      <span className={`tag ${member.status === 'Active' ? 'badge-success' : 'badge-warning'}`}>
                        {member.status}
                      </span>
                    </td>
                    <td data-label="Actions">
                      <div className="cdash-actions-row">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => handleEdit(member)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={async () => {
                            try {
                              await onRemoveMember(member);
                              showToast({
                                type: 'info',
                                title: 'Member removed',
                                message: `${member.name} was removed from the roster.`,
                              });
                            } catch (err) {
                              showToast({
                                type: 'error',
                                title: 'Unable to remove member',
                                message: err?.message || 'Please try again.',
                              });
                            }
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {previewMember && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-preview-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPreviewMember(null);
          }}
        >
          <div className="modal-content card">
            <div className="modal-header">
              <h3 id="member-preview-title">{previewMember.name}</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setPreviewMember(null)}
                aria-label="Close member profile"
              >
                &times;
              </button>
            </div>
            <div className="cdash-list">
              <div className="cdash-actions-row">
                <span className="tag">{previewMember.role}</span>
                <span className="tag">{previewMember.status}</span>
              </div>
              <div className="cdash-item-meta">
                <span>Email: {previewMember.email}</span>
                <span>{previewMember.year} · {previewMember.department}</span>
              </div>
              {previewMember.responsibility && (
                <p className="cdash-item-body">
                  <strong>Responsibilities / Note:</strong> {previewMember.responsibility}
                </p>
              )}
              {previewMember.joinedAt && (
                <p className="cdash-item-meta">Joined on {previewMember.joinedAt}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function TasksSection({ tasks = [], members = [], onSaveTask, onUpdateTaskStatus, onDeleteTask }) {
  const { showToast } = useToast();
  const [statusFilter, setStatusFilter] = useState('All');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    title: '',
    assignee: members[0]?.name || '',
    priority: 'Medium',
    deadline: '2026-12-20',
    status: 'Pending',
    notes: '',
  });

  const filtered = useMemo(() => {
    if (statusFilter === 'All') return tasks;
    return tasks.filter((t) => t.status === statusFilter);
  }, [tasks, statusFilter]);

  const resetForm = () => {
    setForm({
      title: '',
      assignee: members[0]?.name || '',
      priority: 'Medium',
      deadline: '2026-12-20',
      status: 'Pending',
      notes: '',
    });
    setEditingId(null);
    setShowForm(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.title.trim().length < 3 || !form.deadline) {
      showToast({
        type: 'error',
        title: 'Task incomplete',
        message: 'Provide a task title and deadline.',
      });
      return;
    }
    try {
      await onSaveTask(form, editingId);
      showToast({
        type: 'success',
        title: editingId ? 'Task updated' : 'Task created',
        message: `"${form.title.trim()}" assigned to ${form.assignee || 'Unassigned'}.`,
      });
      resetForm();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Unable to save task',
        message: err?.message || 'Please try again.',
      });
    }
  };

  return (
    <div className="cdash-main">
      <div className="cdash-section-head">
        <div>
          <h2>Task Management</h2>
          <p className="cdash-section-desc">
            Create tasks, assign responsibilities to members, set deadlines, and monitor completion progress.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => {
            if (showForm && !editingId) {
              resetForm();
            } else {
              setEditingId(null);
              setShowForm(true);
            }
          }}
        >
          {showForm && !editingId ? 'Close Form' : '+ Create Task'}
        </button>
      </div>

      {showForm && (
        <form className="cdash-form-card" onSubmit={handleSubmit}>
          <h3>{editingId ? 'Edit Task' : 'New Community Task'}</h3>
          <div className="form-field">
            <label htmlFor="task-title" className="form-label">Task Title *</label>
            <input
              id="task-title"
              type="text"
              className="form-input"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Set up check-in QR sheets for seminar hall"
              required
            />
          </div>
          <div className="cdash-form-grid">
            <div className="form-field">
              <label htmlFor="task-assignee" className="form-label">Assign To</label>
              <select
                id="task-assignee"
                className="form-select"
                value={form.assignee}
                onChange={(e) => setForm({ ...form, assignee: e.target.value })}
              >
                <option value="Unassigned">Unassigned</option>
                {members.map((m) => (
                  <option key={m.id} value={m.name}>{m.name} ({m.role})</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="task-deadline" className="form-label">Deadline *</label>
              <input
                id="task-deadline"
                type="date"
                className="form-input"
                value={form.deadline}
                onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="task-priority" className="form-label">Priority</label>
              <select
                id="task-priority"
                className="form-select"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="task-status" className="form-label">Progress Status</label>
              <select
                id="task-status"
                className="form-select"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                <option value="Pending">Pending</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          </div>
          <div className="form-field">
            <label htmlFor="task-notes" className="form-label">Notes</label>
            <textarea
              id="task-notes"
              className="form-textarea"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Optional checklist or deliverables..."
            />
          </div>
          <div className="cdash-actions-row">
            <button type="submit" className="btn btn-primary btn-sm">
              {editingId ? 'Save Task' : 'Create Task'}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={resetForm}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="card cdash-panel">
        <div className="cdash-toolbar">
          {['All', 'Pending', 'In Progress', 'Completed'].map((st) => (
            <button
              key={st}
              type="button"
              className={`btn btn-sm ${statusFilter === st ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setStatusFilter(st)}
            >
              {st}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <p className="card-muted">No tasks in this status.</p>
        ) : (
          <div className="cdash-list">
            {filtered.map((task) => (
              <article key={task.id} className="cdash-item-card">
                <div className="cdash-item-top">
                  <h3 className="cdash-item-title">{task.title}</h3>
                  <div className="cdash-actions-row">
                    <span
                      className={`tag ${
                        task.priority === 'High'
                          ? 'badge-error'
                          : task.priority === 'Medium'
                          ? 'badge-warning'
                          : ''
                      }`}
                    >
                      {task.priority}
                    </span>
                    <span
                      className={`tag ${
                        task.status === 'Completed'
                          ? 'badge-success'
                          : task.status === 'In Progress'
                          ? 'badge-warning'
                          : ''
                      }`}
                    >
                      {task.status}
                    </span>
                  </div>
                </div>
                {task.notes && <p className="cdash-item-body">{task.notes}</p>}
                <div className="cdash-item-top">
                  <div className="cdash-item-meta">
                    <span>Assignee: <strong>{task.assignee}</strong></span>
                    <span>Deadline: {task.deadline}</span>
                  </div>
                  <div className="cdash-actions-row">
                    <select
                      className="form-select cdash-inline-select"
                      value={task.status}
                      aria-label={`Update status for ${task.title}`}
                      onChange={async (e) => {
                        try {
                          await onUpdateTaskStatus(task, e.target.value);
                          showToast({
                            type: 'success',
                            title: 'Progress updated',
                            message: `"${task.title}" is now ${e.target.value}.`,
                          });
                        } catch (err) {
                          showToast({
                            type: 'error',
                            title: 'Unable to update task',
                            message: err?.message || 'Please try again.',
                          });
                        }
                      }}
                    >
                      <option value="Pending">Pending</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                    </select>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        setForm({
                          title: task.title,
                          assignee: task.assignee,
                          priority: task.priority,
                          deadline: task.deadline,
                          status: task.status,
                          notes: task.notes || '',
                        });
                        setEditingId(task.id);
                        setShowForm(true);
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={async () => {
                        try {
                          await onDeleteTask(task);
                          showToast({
                            type: 'info',
                            title: 'Task deleted',
                            message: `Removed "${task.title}".`,
                          });
                        } catch (err) {
                          showToast({
                            type: 'error',
                            title: 'Unable to delete task',
                            message: err?.message || 'Please try again.',
                          });
                        }
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
