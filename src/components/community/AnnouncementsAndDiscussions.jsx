import { useState, useMemo } from 'react';
import { useToast } from '../../hooks/useToast';

function externalHttpUrl(value) {
  const url = String(value || '').trim();
  return /^https?:\/\//i.test(url) ? url : '';
}

function externalAttachment(attachment) {
  const url = externalHttpUrl(attachment?.url);
  return url ? { ...attachment, url } : null;
}

export function AnnouncementsSection({
  announcements = [],
  communityUser,
  communityFeedPosts = [],
  communityFeedError = '',
  onRetryCommunityFeed,
  canPublishFeed = true,
  onSaveAnnouncement,
  onDeleteAnnouncement,
  onBroadcastCommunityUpdate,
  onUpdateCommunityUpdate,
  onDeleteCommunityUpdate,
  onTogglePinCommunityPost,
}) {
  const { showToast } = useToast();
  const [statusFilter, setStatusFilter] = useState('All');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingFeedId, setEditingFeedId] = useState(null);
  const [form, setForm] = useState({
    title: '',
    content: '',
    audience: 'All Members',
    status: 'Published',
    scheduledFor: '',
    linkUrl: '',
    photoUrl: '',
    fileAttachment: null,
    pinned: false,
  });

  const filtered = useMemo(() => {
    const base =
      statusFilter === 'All'
        ? announcements
        : announcements.filter((a) => a.status === statusFilter);
    return [...base].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }, [announcements, statusFilter]);

  const sortedFeedPosts = useMemo(
    () =>
      [...(communityFeedPosts || [])].sort(
        (a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned))
      ),
    [communityFeedPosts]
  );

  const resetForm = () => {
    setForm({
      title: '',
      content: '',
      audience: 'All Members',
      status: 'Published',
      scheduledFor: '',
      linkUrl: '',
      photoUrl: '',
      fileAttachment: null,
      pinned: false,
    });
    setEditingId(null);
    setEditingFeedId(null);
    setShowForm(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.title.trim().length < 3 || form.content.trim().length < 10) {
      showToast({
        type: 'error',
        title: 'Announcement incomplete',
        message: 'Enter a title and announcement message (at least 10 characters).',
      });
      return;
    }
    if (form.status === 'Scheduled' && !form.scheduledFor.trim()) {
      showToast({
        type: 'error',
        title: 'Schedule date required',
        message: 'Select a scheduled date and time before saving.',
      });
      return;
    }
    if (form.status === 'Published' && !canPublishFeed) {
      showToast({
        type: 'error',
        title: 'Publishing restricted',
        message: 'Only approved, active communities can publish posts to the shared Home Feed.',
      });
      return;
    }

    try {
      if (editingFeedId && !editingId && onUpdateCommunityUpdate) {
        await onUpdateCommunityUpdate(editingFeedId, {
          title: form.title.trim(),
          content: form.content.trim(),
          schedule: form.scheduledFor || 'Published Notice',
          linkUrl: externalHttpUrl(form.linkUrl),
          photoUrl: externalHttpUrl(form.photoUrl),
          fileAttachment: externalAttachment(form.fileAttachment),
          isPinned: Boolean(form.pinned),
        });
        showToast({
          type: 'success',
          title: 'Community post updated',
          message: `"${form.title.trim()}" has been updated on the Home Feed.`,
        });
        resetForm();
        return;
      }

      const existingAnn = editingId ? announcements.find((a) => a.id === editingId) : null;
      let syncedFeedId = existingAnn?.feedPostId || null;
      const feedPost = {
          communityId: communityUser?.id,
          communityName: communityUser?.name,
          category: communityUser?.category || 'Engineering',
          title: form.title.trim(),
          content: form.content.trim(),
          schedule: form.scheduledFor || 'Published Notice',
          linkUrl: externalHttpUrl(form.linkUrl),
          photoUrl: externalHttpUrl(form.photoUrl),
          fileAttachment: externalAttachment(form.fileAttachment),
          isPinned: Boolean(form.pinned),
      };

      if (!editingId && form.status === 'Published' && onBroadcastCommunityUpdate) {
        const created = await onBroadcastCommunityUpdate(feedPost);
        syncedFeedId = created?.id || null;
      } else if (editingId && syncedFeedId && onUpdateCommunityUpdate) {
        if (form.status === 'Published') {
          await onUpdateCommunityUpdate(syncedFeedId, feedPost);
        } else if (onDeleteCommunityUpdate) {
          await onDeleteCommunityUpdate(syncedFeedId);
          syncedFeedId = null;
        }
      }

      await onSaveAnnouncement({ ...form, feedPostId: syncedFeedId }, editingId);
      showToast({
        type: 'success',
        title: editingId ? 'Announcement updated' : `Announcement ${form.status.toLowerCase()}`,
        message: `"${form.title.trim()}" saved under ${communityUser?.name || 'community'}.`,
      });
      resetForm();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Unable to publish',
        message: err?.message || 'Community publishing failed.',
      });
    }
  };

  return (
    <div className="cdash-main">
      <div className="cdash-section-head">
        <div>
          <h2>Announcements &amp; Home Feed Posts</h2>
          <p className="cdash-section-desc">
            Create, edit, pin, and manage posts published under{' '}
            <strong>{communityUser?.name || 'this community'}</strong>.
          </p>
        </div>
        {communityFeedError && (
          <div className="card-muted" role="alert">
            <p>{communityFeedError}</p>
            <button type="button" className="btn btn-outline btn-sm" onClick={onRetryCommunityFeed}>
              Retry feed
            </button>
          </div>
        )}
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={!canPublishFeed}
          onClick={() => {
            if (showForm && !editingId && !editingFeedId) {
              resetForm();
            } else {
              setEditingId(null);
              setEditingFeedId(null);
              setShowForm(true);
            }
          }}
        >
          {showForm && !editingId && !editingFeedId ? 'Close Form' : '+ New Community Post'}
        </button>
      </div>

      {!canPublishFeed && (
        <div className="card cdash-panel" role="status">
          <p className="card-muted" style={{ margin: 0 }}>
            Publishing is disabled because this community is not currently active/approved or you are
            not an authorized community manager.
          </p>
        </div>
      )}

      {showForm && (
        <form className="cdash-form-card" onSubmit={handleSubmit}>
          <h3>
            {editingId || editingFeedId
              ? 'Edit Community Post'
              : `Create Post as ${communityUser?.name || 'Community'}`}
          </h3>
          <div className="form-field">
            <label htmlFor="ann-title" className="form-label">Post / Announcement Title *</label>
            <input
              id="ann-title"
              type="text"
              className="form-input"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Lab 3 Extended Hours for Final Build Week"
              required
            />
          </div>
          {!editingFeedId && (
            <div className="cdash-form-grid">
              <div className="form-field">
                <label htmlFor="ann-audience" className="form-label">Target Audience</label>
                <select
                  id="ann-audience"
                  className="form-select"
                  value={form.audience}
                  onChange={(e) => setForm({ ...form, audience: e.target.value })}
                >
                  <option value="All Members">All Members</option>
                  <option value="Active Members">Active Members</option>
                  <option value="Core Team & Builders">Core Team &amp; Builders</option>
                  <option value="First-Year Cohort">First-Year Cohort</option>
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="ann-status" className="form-label">Publishing Status</label>
                <select
                  id="ann-status"
                  className="form-select"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                >
                  <option value="Published">Publish to Home Feed</option>
                  <option value="Scheduled">Schedule for Later</option>
                  <option value="Draft">Save as Draft</option>
                </select>
              </div>
            </div>
          )}
          {form.status === 'Scheduled' && !editingFeedId && (
            <div className="form-field">
              <label htmlFor="ann-schedule" className="form-label">Scheduled Date &amp; Time *</label>
              <input
                id="ann-schedule"
                type="datetime-local"
                className="form-input"
                value={form.scheduledFor}
                onChange={(e) => setForm({ ...form, scheduledFor: e.target.value })}
              />
            </div>
          )}
          <div className="cdash-form-grid">
            <div className="form-field">
              <label htmlFor="ann-link" className="form-label">Resource URL (Optional)</label>
              <input
                id="ann-link"
                type="url"
                className="form-input"
                value={form.linkUrl}
                onChange={(e) => setForm({ ...form, linkUrl: e.target.value })}
                placeholder="https://..."
              />
            </div>
            <div className="form-field">
              <label htmlFor="ann-timing" className="form-label">Session Timing (Optional)</label>
              <input
                id="ann-timing"
                type="text"
                className="form-input"
                value={form.status === 'Scheduled' ? form.scheduledFor : form.scheduledFor}
                onChange={(e) => setForm({ ...form, scheduledFor: e.target.value })}
                placeholder="e.g. Thursday · 5:30 PM"
              />
            </div>
          </div>
          <div className="form-field">
            <label htmlFor="ann-content" className="form-label">Message *</label>
            <textarea
              id="ann-content"
              className="form-textarea"
              rows={3}
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              placeholder="Write the announcement details, instructions, or links..."
              required
            />
          </div>
          <div className="cdash-form-grid">
            <div className="form-field">
              <label htmlFor="ann-photo-url" className="form-label">External Image URL (Optional)</label>
              <input
                id="ann-photo-url"
                type="url"
                className="form-input"
                value={form.photoUrl}
                onChange={(e) => setForm({ ...form, photoUrl: e.target.value })}
                placeholder="https://..."
              />
            </div>
            <div className="form-field">
              <label htmlFor="ann-file-url" className="form-label">External File URL (Optional)</label>
              <input
                id="ann-file-url"
                type="url"
                className="form-input"
                value={form.fileAttachment?.url || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    fileAttachment: e.target.value
                      ? { name: 'External file', size: 'External link', url: e.target.value }
                      : null,
                  })
                }
                placeholder="https://..."
              />
            </div>
          </div>
          <div className="cdash-actions-row" style={{ flexWrap: 'wrap' }}>
            {form.photoUrl && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setForm((p) => ({ ...p, photoUrl: '' }))}
              >
                Remove Image
              </button>
            )}
            {form.fileAttachment && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setForm((p) => ({ ...p, fileAttachment: null }))}
              >
                Remove File URL
              </button>
            )}
          </div>
          <label className="cdash-actions-row">
            <input
              type="checkbox"
              checked={form.pinned}
              onChange={(e) => setForm({ ...form, pinned: e.target.checked })}
            />
            <span>Pin this community post</span>
          </label>
          <div className="cdash-actions-row">
            <button type="submit" className="btn btn-primary btn-sm">
              {editingId || editingFeedId ? 'Save Changes' : 'Save & Publish'}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={resetForm}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Shared Home Feed Community Posts */}
      <div className="card cdash-panel">
        <h3 style={{ marginTop: 0, marginBottom: '0.75rem' }}>
          Shared Home Feed Posts ({sortedFeedPosts.length})
        </h3>
        {sortedFeedPosts.length === 0 ? (
          <p className="card-muted">No posts from this community are currently on the Home Feed.</p>
        ) : (
          <div className="cdash-list">
            {sortedFeedPosts.map((post) => (
              <article key={post.id} className="cdash-item-card">
                <div className="cdash-item-top">
                  <div className="cdash-actions-row">
                    <h4 className="cdash-item-title">{post.title}</h4>
                    {post.isPinned && <span className="tag badge-warning">📌 Pinned</span>}
                  </div>
                  <span className="tag badge-success">{communityUser?.name || post.communityName}</span>
                </div>
                <p className="cdash-item-body">{post.content}</p>
                <div className="cdash-item-top">
                  <div className="cdash-item-meta">
                    <span>Published: {post.createdAt}</span>
                    {post.schedule && <span>Schedule: {post.schedule}</span>}
                    <span>👍 {post.likesCount || 0} Likes</span>
                  </div>
                  <div className="cdash-actions-row">
                    {onTogglePinCommunityPost && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={!canPublishFeed}
                        onClick={async () => {
                          try {
                            const updated = await onTogglePinCommunityPost(post.id);
                          showToast({
                            type: 'success',
                            title: updated?.pinned ? 'Community post pinned' : 'Community post unpinned',
                            message: `"${post.title}" pin status updated.`,
                          });
                          } catch (err) {
                            showToast({
                              type: 'error',
                              title: 'Unable to update pin',
                              message: err?.message || 'Please try again.',
                            });
                          }
                        }}
                      >
                        {post.isPinned ? 'Unpin' : '📌 Pin'}
                      </button>
                    )}
                    {onUpdateCommunityUpdate && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={!canPublishFeed}
                        onClick={() => {
                          setEditingId(null);
                          setEditingFeedId(post.id);
                          setForm({
                            title: post.title || '',
                            content: post.content || '',
                            audience: 'All Members',
                            status: 'Published',
                            scheduledFor: post.schedule || '',
                            linkUrl: externalHttpUrl(post.linkUrl),
                            photoUrl: externalHttpUrl(post.photoUrl),
                            fileAttachment: externalAttachment(post.fileAttachment),
                            pinned: Boolean(post.isPinned),
                          });
                          setShowForm(true);
                        }}
                      >
                        Edit
                      </button>
                    )}
                    {onDeleteCommunityUpdate && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={!canPublishFeed}
                        onClick={async () => {
                          try {
                            await onDeleteCommunityUpdate(post.id);
                          showToast({
                            type: 'info',
                            title: 'Community post deleted',
                            message: `Removed "${post.title}" from the Home Feed.`,
                          });
                          } catch (err) {
                            showToast({
                              type: 'error',
                              title: 'Unable to delete post',
                              message: err?.message || 'Please try again.',
                            });
                          }
                        }}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Internal Community Notices */}
      <div className="card cdash-panel">
        <div className="cdash-toolbar">
          {['All', 'Published', 'Scheduled', 'Draft'].map((st) => (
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
          <p className="card-muted">No announcements in this category.</p>
        ) : (
          <div className="cdash-list">
            {filtered.map((ann) => (
              <article key={ann.id} className="cdash-item-card">
                <div className="cdash-item-top">
                  <div className="cdash-actions-row">
                    <h3 className="cdash-item-title">{ann.title}</h3>
                    {ann.pinned && <span className="tag">Pinned</span>}
                  </div>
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
                <div className="cdash-item-top">
                  <div className="cdash-item-meta">
                    <span>Audience: {ann.audience}</span>
                    <span>Created: {ann.createdAt}</span>
                    {ann.scheduledFor && <span>Scheduled: {ann.scheduledFor.replace('T', ' ')}</span>}
                  </div>
                  <div className="cdash-actions-row">
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        setEditingFeedId(null);
                        setForm({
                          title: ann.title,
                          content: ann.content,
                          audience: ann.audience,
                          status: ann.status,
                          scheduledFor: ann.scheduledFor || '',
                          linkUrl: externalHttpUrl(ann.linkUrl),
                          photoUrl: externalHttpUrl(ann.photoUrl),
                          fileAttachment: externalAttachment(ann.fileAttachment),
                          pinned: Boolean(ann.pinned),
                        });
                        setEditingId(ann.id);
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
                          await onDeleteAnnouncement(ann);
                          if (ann.feedPostId && onDeleteCommunityUpdate) {
                            await onDeleteCommunityUpdate(ann.feedPostId);
                          }
                          showToast({
                            type: 'info',
                            title: 'Announcement deleted',
                            message: `Removed "${ann.title}".`,
                          });
                        } catch (err) {
                          showToast({
                            type: 'error',
                            title: 'Unable to delete announcement',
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

export function DiscussionsSection({ discussions = [], onAddDiscussion, onUpdateDiscussion }) {
  const { showToast } = useToast();
  const [typeFilter, setTypeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [replyDrafts, setReplyDrafts] = useState({});
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    type: 'Query',
    subject: '',
    message: '',
  });

  const filtered = useMemo(() => {
    return discussions.filter((d) => {
      if (typeFilter !== 'All' && d.type !== typeFilter) return false;
      if (statusFilter !== 'All' && d.status !== statusFilter) return false;
      return true;
    });
  }, [discussions, typeFilter, statusFilter]);

  const handleLogDiscussion = async (e) => {
    e.preventDefault();
    if (form.subject.trim().length < 3 || form.message.trim().length < 5) {
      showToast({
        type: 'error',
        title: 'Entry incomplete',
        message: 'Enter a subject and message.',
      });
      return;
    }
    try {
      await onAddDiscussion(form);
      setForm({ type: 'Query', subject: '', message: '' });
      setShowForm(false);
      showToast({
        type: 'success',
        title: 'Entry added',
        message: 'Discussion / feedback item recorded.',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Unable to save discussion',
        message: err?.message || 'Please try again.',
      });
    }
  };

  return (
    <div className="cdash-main">
      <div className="cdash-section-head">
        <div>
          <h2>Discussions &amp; Feedback</h2>
          <p className="cdash-section-desc">
            Review member queries, suggestions, and workshop feedback, and post official responses.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => setShowForm((prev) => !prev)}
        >
          {showForm ? 'Close Form' : '+ Log Query / Feedback'}
        </button>
      </div>

      {showForm && (
        <form className="cdash-form-card" onSubmit={handleLogDiscussion}>
          <h3>Log Community Query or Feedback</h3>
          <div className="cdash-form-grid">
            <div className="form-field">
              <label htmlFor="disc-type" className="form-label">Category</label>
              <select
                id="disc-type"
                className="form-select"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                <option value="Query">Query</option>
                <option value="Suggestion">Suggestion</option>
                <option value="Feedback">Feedback</option>
              </select>
            </div>
          </div>
          <div className="form-field">
            <label htmlFor="disc-subject" className="form-label">Subject *</label>
            <input
              id="disc-subject"
              type="text"
              className="form-input"
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="disc-message" className="form-label">Message *</label>
            <textarea
              id="disc-message"
              className="form-textarea"
              rows={2}
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
              required
            />
          </div>
          <div className="cdash-actions-row">
            <button type="submit" className="btn btn-primary btn-sm">Save Entry</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="card cdash-panel">
        <div className="cdash-toolbar">
          <div className="cdash-actions-row">
            {['All', 'Query', 'Suggestion', 'Feedback'].map((tp) => (
              <button
                key={tp}
                type="button"
                className={`btn btn-sm ${typeFilter === tp ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setTypeFilter(tp)}
              >
                {tp}
              </button>
            ))}
          </div>
          <select
            className="form-select cdash-inline-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter discussions by resolution status"
          >
            <option value="All">All Statuses</option>
            <option value="Open">Open</option>
            <option value="In Review">In Review</option>
            <option value="Resolved">Resolved</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <p className="card-muted">No discussions or feedback match the selected filter.</p>
        ) : (
          <div className="cdash-list">
            {filtered.map((item) => (
              <article key={item.id} className="cdash-item-card">
                <div className="cdash-item-top">
                  <div className="cdash-actions-row">
                    <span className="tag">{item.type}</span>
                    <h3 className="cdash-item-title">{item.subject}</h3>
                  </div>
                  <select
                    className="form-select cdash-inline-select"
                    value={item.status}
                    aria-label={`Status for ${item.subject}`}
                    onChange={async (e) => {
                      try {
                        await onUpdateDiscussion(item, { status: e.target.value });
                        showToast({
                          type: 'success',
                          title: 'Status updated',
                          message: `Marked "${item.subject}" as ${e.target.value}.`,
                        });
                      } catch (err) {
                        showToast({
                          type: 'error',
                          title: 'Unable to update discussion',
                          message: err?.message || 'Please try again.',
                        });
                      }
                    }}
                  >
                    <option value="Open">Open</option>
                    <option value="In Review">In Review</option>
                    <option value="Resolved">Resolved</option>
                  </select>
                </div>
                <div className="cdash-item-meta">
                  <span>{item.author} ({item.authorRole})</span>
                  <span>{item.createdAt}</span>
                </div>
                <p className="cdash-item-body">{item.message}</p>
                {item.reply && (
                  <div className="cdash-quote-box">
                    <strong>Official Response:</strong> {item.reply}
                  </div>
                )}
                <div className="cdash-toolbar">
                  <input
                    type="text"
                    className="form-input cdash-search-input"
                    placeholder="Write or update community response..."
                    value={replyDrafts[item.id] ?? item.reply ?? ''}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    aria-label={`Reply to ${item.subject}`}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={async () => {
                      const text = (replyDrafts[item.id] ?? item.reply ?? '').trim();
                      if (!text) return;
                      try {
                        await onUpdateDiscussion(item, { reply: text, status: 'Resolved' });
                        showToast({
                          type: 'success',
                          title: 'Response posted',
                          message: `Replied and marked "${item.subject}" as Resolved.`,
                        });
                      } catch (err) {
                        showToast({
                          type: 'error',
                          title: 'Unable to post response',
                          message: err?.message || 'Please try again.',
                        });
                      }
                    }}
                  >
                    Send Reply &amp; Resolve
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
