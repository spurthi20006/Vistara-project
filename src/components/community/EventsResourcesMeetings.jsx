import { useState, useMemo } from 'react';
import { useToast } from '../../hooks/useToast';

export function EventsSection({
  events = [],
  onSaveEvent,
  onDeleteEvent,
  onAddRegistration,
  onUpdateRegistrationStatus,
}) {
  const { showToast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [selectedEventId, setSelectedEventId] = useState(events[0]?.id || null);
  const [regForm, setRegForm] = useState({ memberName: '', email: '' });
  const [form, setForm] = useState({
    title: '',
    date: '2026-12-22',
    time: '17:30',
    venue: '',
    capacity: 50,
    description: '',
    status: 'Upcoming',
  });

  const activeEvent = events.find((e) => e.id === selectedEventId) || events[0] || null;

  const resetForm = () => {
    setForm({
      title: '',
      date: '2026-12-22',
      time: '17:30',
      venue: '',
      capacity: 50,
      description: '',
      status: 'Upcoming',
    });
    setEditingId(null);
    setShowForm(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.title.trim().length < 3 || !form.date || !form.venue.trim()) {
      showToast({
        type: 'error',
        title: 'Event details incomplete',
        message: 'Enter event title, date, and venue.',
      });
      return;
    }
    try {
      await onSaveEvent(form, editingId);
      showToast({
        type: 'success',
        title: editingId ? 'Event updated' : 'Event organized',
        message: `"${form.title.trim()}" saved.`,
      });
      resetForm();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Unable to save event',
        message: err?.message || 'Please try again.',
      });
    }
  };

  const handleAddRegistrant = async (e) => {
    e.preventDefault();
    if (!activeEvent) return;
    if (regForm.memberName.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regForm.email.trim())) {
      showToast({
        type: 'error',
        title: 'Invalid registration',
        message: 'Enter registrant name and valid email.',
      });
      return;
    }
    try {
      await onAddRegistration(activeEvent.id, activeEvent.title, regForm);
      setRegForm({ memberName: '', email: '' });
      showToast({
        type: 'success',
        title: 'Registration added',
        message: `${regForm.memberName.trim()} registered for ${activeEvent.title}.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Unable to register attendee',
        message: err?.message || 'Please try again.',
      });
    }
  };

  return (
    <div className="cdash-main">
      <div className="cdash-section-head">
        <div>
          <h2>Events Management</h2>
          <p className="cdash-section-desc">
            Organize community workshops and sessions, manage registrations, and track live attendance.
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
          {showForm && !editingId ? 'Close Form' : '+ Organize Event'}
        </button>
      </div>

      {showForm && (
        <form className="cdash-form-card" onSubmit={handleSubmit}>
          <h3>{editingId ? 'Edit Event' : 'Organize New Event'}</h3>
          <div className="form-field">
            <label htmlFor="evt-title" className="form-label">Event Title *</label>
            <input
              id="evt-title"
              type="text"
              className="form-input"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Cloud Native Observability Lab"
              required
            />
          </div>
          <div className="cdash-form-grid">
            <div className="form-field">
              <label htmlFor="evt-date" className="form-label">Date *</label>
              <input
                id="evt-date"
                type="date"
                className="form-input"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="evt-time" className="form-label">Time</label>
              <input
                id="evt-time"
                type="time"
                className="form-input"
                value={form.time}
                onChange={(e) => setForm({ ...form, time: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="evt-venue" className="form-label">Venue *</label>
              <input
                id="evt-venue"
                type="text"
                className="form-input"
                value={form.venue}
                onChange={(e) => setForm({ ...form, venue: e.target.value })}
                placeholder="Academic Block B, Lab 3"
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="evt-capacity" className="form-label">Seat Capacity</label>
              <input
                id="evt-capacity"
                type="number"
                min="1"
                className="form-input"
                value={form.capacity}
                onChange={(e) => setForm({ ...form, capacity: e.target.value })}
              />
            </div>
          </div>
          <div className="form-field">
            <label htmlFor="evt-status" className="form-label">Event Status</label>
            <select
              id="evt-status"
              className="form-select"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              <option value="Upcoming">Upcoming</option>
              <option value="Completed">Completed</option>
              <option value="Draft">Draft</option>
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="evt-desc" className="form-label">Description</label>
            <textarea
              id="evt-desc"
              className="form-textarea"
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div className="cdash-actions-row">
            <button type="submit" className="btn btn-primary btn-sm">
              {editingId ? 'Save Event' : 'Create Event'}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={resetForm}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="cdash-two-col">
        <div className="card cdash-panel">
          <div className="cdash-panel-head">
            <h3>Events ({events.length})</h3>
          </div>
          {events.length === 0 ? (
            <p className="card-muted">No events organized yet.</p>
          ) : (
            <div className="cdash-list">
              {events.map((ev) => {
                const regs = ev.registrations || [];
                const checkedIn = regs.filter((r) => r.status === 'Checked In').length;
                const isSelected = activeEvent?.id === ev.id;
                return (
                  <article key={ev.id} className="cdash-item-card">
                    <div className="cdash-item-top">
                      <h4 className="cdash-item-title">{ev.title}</h4>
                      <span className={`tag ${ev.status === 'Completed' ? 'badge-success' : 'badge-warning'}`}>
                        {ev.status}
                      </span>
                    </div>
                    <div className="cdash-item-meta">
                      <span>{ev.date} · {ev.time}</span>
                      <span>{ev.venue}</span>
                    </div>
                    {ev.description && <p className="cdash-item-body">{ev.description}</p>}
                    <div className="cdash-item-meta">
                      <span>{regs.length}/{ev.capacity} registered</span>
                      <span>{checkedIn} checked in</span>
                    </div>
                    <div className="cdash-actions-row">
                      <button
                        type="button"
                        className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-outline'}`}
                        onClick={() => setSelectedEventId(ev.id)}
                      >
                        {isSelected ? 'Managing Attendance' : 'Registrations & Attendance'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => {
                          setForm({
                            title: ev.title,
                            date: ev.date,
                            time: ev.time,
                            venue: ev.venue,
                            capacity: ev.capacity,
                            description: ev.description || '',
                            status: ev.status,
                          });
                          setEditingId(ev.id);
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
                            await onDeleteEvent(ev);
                            showToast({
                              type: 'info',
                              title: 'Event removed',
                              message: `Deleted "${ev.title}".`,
                            });
                          } catch (err) {
                            showToast({
                              type: 'error',
                              title: 'Unable to delete event',
                              message: err?.message || 'Please try again.',
                            });
                          }
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <div className="card cdash-panel">
          <div className="cdash-panel-head">
            <h3>
              {activeEvent
                ? `Registrations & Attendance: ${activeEvent.title}`
                : 'Select an Event'}
            </h3>
          </div>
          {activeEvent && (
            <>
              <form className="cdash-toolbar" onSubmit={handleAddRegistrant}>
                <input
                  type="text"
                  className="form-input cdash-search-input"
                  placeholder="Attendee name"
                  value={regForm.memberName}
                  onChange={(e) => setRegForm({ ...regForm, memberName: e.target.value })}
                  aria-label="Attendee full name"
                />
                <input
                  type="email"
                  className="form-input cdash-search-input"
                  placeholder="Attendee email"
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  aria-label="Attendee email"
                />
                <button type="submit" className="btn btn-primary btn-sm">
                  + Register
                </button>
              </form>

              {(activeEvent.registrations || []).length === 0 ? (
                <p className="card-muted">No registrations yet for this event.</p>
              ) : (
                <div className="cdash-table-wrap">
                  <table className="cdash-table">
                    <thead>
                      <tr>
                        <th>Participant</th>
                        <th>Attendance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(activeEvent.registrations || []).map((reg) => (
                        <tr key={reg.id}>
                          <td data-label="Participant">
                            <strong>{reg.memberName}</strong>
                            <div className="cdash-item-meta">{reg.email}</div>
                          </td>
                          <td data-label="Attendance">
                            <select
                              className="form-select cdash-inline-select"
                              value={reg.status}
                              aria-label={`Attendance status for ${reg.memberName}`}
                              onChange={async (e) => {
                                try {
                                  await onUpdateRegistrationStatus(
                                    activeEvent.id,
                                    activeEvent.title,
                                    reg.id,
                                    reg.memberName,
                                    e.target.value
                                  );
                                  showToast({
                                    type: 'success',
                                    title: 'Attendance updated',
                                    message: `${reg.memberName} is marked ${e.target.value}.`,
                                  });
                                } catch (err) {
                                  showToast({
                                    type: 'error',
                                    title: 'Unable to update attendance',
                                    message: err?.message || 'Please try again.',
                                  });
                                }
                              }}
                            >
                              <option value="Registered">Registered</option>
                              <option value="Checked In">Checked In</option>
                              <option value="Absent">Absent</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const RESOURCE_CATEGORIES = ['PDF', 'Guidelines', 'Meeting Record', 'Template', 'Document'];

export function ResourcesSection({ resources = [], onAddResource, onDeleteResource }) {
  const { showToast } = useToast();
  const [catFilter, setCatFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    title: '',
    category: 'PDF',
    url: '',
    fileName: '',
    fileSize: '',
    description: '',
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return resources.filter((r) => {
      if (catFilter !== 'All' && r.category !== catFilter) return false;
      if (!q) return true;
      return `${r.title} ${r.category} ${r.fileName} ${r.description}`.toLowerCase().includes(q);
    });
  }, [resources, catFilter, query]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.title.trim().length < 2 || !/^https?:\/\//i.test(form.url.trim())) {
      showToast({
        type: 'error',
        title: 'Resource incomplete',
        message: 'Provide a resource title and a valid external document URL.',
      });
      return;
    }
    try {
      await onAddResource({
        ...form,
        fileName: 'External Link',
        fileSize: 'External Link',
      });
      setForm({ title: '', category: 'PDF', url: '', fileName: '', fileSize: '', description: '' });
      setShowForm(false);
      showToast({
        type: 'success',
        title: 'Resource link added',
        message: `"${form.title.trim()}" added to community resources.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Unable to add resource link',
        message: err?.message || 'Please try again.',
      });
    }
  };

  return (
    <div className="cdash-main">
      <div className="cdash-section-head">
        <div>
          <h2>Resources Management</h2>
          <p className="cdash-section-desc">
            Organize community resources by metadata and external document links. File uploads are not supported.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => setShowForm((prev) => !prev)}
        >
          {showForm ? 'Close Form' : '+ Add Resource'}
        </button>
      </div>

      {showForm && (
        <form className="cdash-form-card" onSubmit={handleSubmit}>
          <h3>Add External Resource Link</h3>
          <div className="cdash-form-grid">
            <div className="form-field">
              <label htmlFor="res-title" className="form-label">Document Title *</label>
              <input
                id="res-title"
                type="text"
                className="form-input"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Lab Safety & Access Guidelines"
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="res-cat" className="form-label">Category</label>
              <select
                id="res-cat"
                className="form-select"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {RESOURCE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="cdash-form-grid">
            <div className="form-field">
              <label htmlFor="res-url" className="form-label">External Document URL *</label>
              <input
                id="res-url"
                type="url"
                className="form-input"
                value={form.url.startsWith('data:') ? '' : form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
                placeholder="https://vistara.edu.in/docs/handbook.pdf"
              />
            </div>
          </div>
          <div className="form-field">
            <label htmlFor="res-desc" className="form-label">Description</label>
            <textarea
              id="res-desc"
              className="form-textarea"
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Briefly describe who should read this resource..."
            />
          </div>
          <div className="cdash-actions-row">
            <button type="submit" className="btn btn-primary btn-sm">Save Resource</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="card cdash-panel">
        <div className="cdash-toolbar">
          <input
            type="search"
            className="form-input cdash-search-input"
            placeholder="Search documents, guidelines, and meeting records..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search community resources"
          />
          <select
            className="form-select cdash-inline-select"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            aria-label="Filter resources by category"
          >
            <option value="All">All Categories</option>
            {RESOURCE_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <p className="card-muted">No resources match your filter.</p>
        ) : (
          <div className="cdash-list">
            {filtered.map((res) => (
              <article key={res.id} className="cdash-item-card">
                <div className="cdash-item-top">
                  <h3 className="cdash-item-title">{res.title}</h3>
                  <span className="tag">{res.category}</span>
                </div>
                {res.description && <p className="cdash-item-body">{res.description}</p>}
                <div className="cdash-item-top">
                  <div className="cdash-item-meta">
                    <span>{res.fileName} ({res.fileSize})</span>
                    <span>Added by {res.uploadedBy} on {res.uploadedAt}</span>
                  </div>
                  <div className="cdash-actions-row">
                    {res.url && (
                      <a
                        href={res.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-outline btn-sm"
                      >
                        Open Document ↗
                      </a>
                    )}
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={async () => {
                        try {
                          await onDeleteResource(res);
                          showToast({
                            type: 'info',
                            title: 'Resource removed',
                            message: `Deleted "${res.title}".`,
                          });
                        } catch (err) {
                          showToast({
                            type: 'error',
                            title: 'Unable to remove resource',
                            message: err?.message || 'Please try again.',
                          });
                        }
                      }}
                    >
                      Remove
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

export function MeetingsSection({ meetings = [], onSaveMeeting, onDeleteMeeting }) {
  const { showToast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    title: '',
    date: '2026-12-16',
    time: '18:00',
    location: 'Academic Block B, Room 204',
    status: 'Scheduled',
    attendeesCount: 6,
    agendaText: '',
    minutes: '',
    decisionsText: '',
  });

  const resetForm = () => {
    setForm({
      title: '',
      date: '2026-12-16',
      time: '18:00',
      location: 'Academic Block B, Room 204',
      status: 'Scheduled',
      attendeesCount: 6,
      agendaText: '',
      minutes: '',
      decisionsText: '',
    });
    setEditingId(null);
    setShowForm(false);
  };

  const handleEdit = (mtg) => {
    setForm({
      title: mtg.title,
      date: mtg.date,
      time: mtg.time,
      location: mtg.location,
      status: mtg.status,
      attendeesCount: mtg.attendeesCount || 5,
      agendaText: (mtg.agenda || []).join('\n'),
      minutes: mtg.minutes || '',
      decisionsText: (mtg.decisions || []).join('\n'),
    });
    setEditingId(mtg.id);
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.title.trim().length < 3 || !form.date || !form.location.trim()) {
      showToast({
        type: 'error',
        title: 'Meeting details incomplete',
        message: 'Provide a meeting title, date, and location.',
      });
      return;
    }
    try {
      await onSaveMeeting(form, editingId);
      showToast({
        type: 'success',
        title: editingId ? 'Meeting record updated' : 'Meeting scheduled',
        message: `"${form.title.trim()}" saved.`,
      });
      resetForm();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Unable to save meeting',
        message: err?.message || 'Please try again.',
      });
    }
  };

  return (
    <div className="cdash-main">
      <div className="cdash-section-head">
        <div>
          <h2>Meeting Management</h2>
          <p className="cdash-section-desc">
            Schedule community meetings, maintain agendas, record meeting minutes, and track decisions.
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
          {showForm && !editingId ? 'Close Form' : '+ Schedule Meeting'}
        </button>
      </div>

      {showForm && (
        <form className="cdash-form-card" onSubmit={handleSubmit}>
          <h3>{editingId ? 'Update Meeting, Minutes & Decisions' : 'Schedule New Meeting'}</h3>
          <div className="form-field">
            <label htmlFor="mtg-title" className="form-label">Meeting Title *</label>
            <input
              id="mtg-title"
              type="text"
              className="form-input"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Monthly Core Team Retrospective"
              required
            />
          </div>
          <div className="cdash-form-grid">
            <div className="form-field">
              <label htmlFor="mtg-date" className="form-label">Date *</label>
              <input
                id="mtg-date"
                type="date"
                className="form-input"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="mtg-time" className="form-label">Time</label>
              <input
                id="mtg-time"
                type="time"
                className="form-input"
                value={form.time}
                onChange={(e) => setForm({ ...form, time: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="mtg-location" className="form-label">Location / Link *</label>
              <input
                id="mtg-location"
                type="text"
                className="form-input"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="mtg-status" className="form-label">Status</label>
              <select
                id="mtg-status"
                className="form-select"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                <option value="Scheduled">Scheduled</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          </div>
          <div className="form-field">
            <label htmlFor="mtg-agenda" className="form-label">Agenda Items (one per line)</label>
            <textarea
              id="mtg-agenda"
              className="form-textarea"
              rows={3}
              value={form.agendaText}
              onChange={(e) => setForm({ ...form, agendaText: e.target.value })}
              placeholder="Review upcoming workshop logistics&#10;Assign check-in volunteers"
            />
          </div>
          <div className="form-field">
            <label htmlFor="mtg-minutes" className="form-label">Meeting Minutes</label>
            <textarea
              id="mtg-minutes"
              className="form-textarea"
              rows={3}
              value={form.minutes}
              onChange={(e) => setForm({ ...form, minutes: e.target.value })}
              placeholder="Summarize key discussion points..."
            />
          </div>
          <div className="form-field">
            <label htmlFor="mtg-decisions" className="form-label">Key Decisions (one per line)</label>
            <textarea
              id="mtg-decisions"
              className="form-textarea"
              rows={2}
              value={form.decisionsText}
              onChange={(e) => setForm({ ...form, decisionsText: e.target.value })}
              placeholder="Approved budget for lab refreshments"
            />
          </div>
          <div className="cdash-actions-row">
            <button type="submit" className="btn btn-primary btn-sm">
              {editingId ? 'Save Meeting Record' : 'Schedule Meeting'}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={resetForm}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="cdash-list">
        {meetings.length === 0 ? (
          <div className="card cdash-panel">
            <p className="card-muted">No meetings scheduled yet.</p>
          </div>
        ) : (
          meetings.map((mtg) => (
            <article key={mtg.id} className="card cdash-panel">
              <div className="cdash-item-top">
                <div>
                  <h3 className="cdash-item-title">{mtg.title}</h3>
                  <div className="cdash-item-meta">
                    <span>{mtg.date} · {mtg.time}</span>
                    <span>{mtg.location}</span>
                    <span>{mtg.attendeesCount || 0} expected/attended</span>
                  </div>
                </div>
                <span className={`tag ${mtg.status === 'Completed' ? 'badge-success' : 'badge-warning'}`}>
                  {mtg.status}
                </span>
              </div>

              {(mtg.agenda || []).length > 0 && (
                <div>
                  <strong>Agenda</strong>
                  <ul className="cdash-bullets">
                    {mtg.agenda.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {mtg.minutes && (
                <div className="cdash-quote-box">
                  <strong>Minutes:</strong> {mtg.minutes}
                </div>
              )}

              {(mtg.decisions || []).length > 0 && (
                <div>
                  <strong>Tracked Decisions</strong>
                  <ul className="cdash-bullets">
                    {mtg.decisions.map((dec, idx) => (
                      <li key={idx}>{dec}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="cdash-actions-row">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => handleEdit(mtg)}
                >
                  Edit Agenda / Record Minutes
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={async () => {
                    try {
                      await onDeleteMeeting(mtg);
                      showToast({
                        type: 'info',
                        title: 'Meeting removed',
                        message: `Removed "${mtg.title}".`,
                      });
                    } catch (err) {
                      showToast({
                        type: 'error',
                        title: 'Unable to delete meeting',
                        message: err?.message || 'Please try again.',
                      });
                    }
                  }}
                >
                  Delete
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
