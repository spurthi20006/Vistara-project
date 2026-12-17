import { useState } from 'react';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import * as feedService from '../services/feedService';
import { formatDateTime } from '../utils/dateFormat';
import './AlumniPostInteractions.css';

/**
 * Shared Like + Comment section rendered on every alumni post across HomePage, ProfileDetailPage, and MyProfilePage.
 */
export function AlumniPostInteractions({ post, extraActions = null, onChange = null }) {
  const {
    currentUser,
    likeAlumniPost,
    addAlumniPostComment,
    deleteAlumniPostComment,
  } = useAppData();
  const { showToast } = useToast();

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  const postId = post.originalId || post.id;
  const comments = Array.isArray(post.comments) ? post.comments : [];
  const likedBy = Array.isArray(post.likedBy) ? post.likedBy : [];
  const isLiked = currentUser?.id ? likedBy.includes(currentUser.id) : false;
  const likesCount = Number(post.likesCount || 0);
  const commentCount = comments.length;

  const handleToggleLike = async () => {
    try {
      await feedService.toggleLike(postId);
      if (onChange) await onChange();
      else likeAlumniPost(postId);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Unable to update like',
        message: err?.message || 'Please try again.',
      });
    }
  };

  const handleSubmitComment = async (event) => {
    event.preventDefault();
    const trimmed = draft.trim();
    if (trimmed.length < 2) {
      setError('Write at least 2 characters before posting a comment.');
      return;
    }
    try {
      await feedService.addComment(postId, trimmed);
      if (onChange) await onChange();
      else addAlumniPostComment(postId, trimmed);
    } catch (err) {
      setError(err?.message || 'Unable to post comment.');
      return;
    }
    setDraft('');
    setError('');
    setCommentsOpen(true);
    showToast({
      type: 'success',
      title: 'Comment posted',
      message: 'Your comment was added to the alumni post.',
      duration: 2400,
    });
  };

  const handleDeleteComment = async (commentId) => {
    try {
      await feedService.deleteComment(postId, commentId);
      if (onChange) await onChange();
      else deleteAlumniPostComment(postId, commentId);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Unable to delete comment',
        message: err?.message || 'Please try again.',
      });
      return;
    }
    showToast({
      type: 'info',
      title: 'Comment deleted',
      message: 'Your comment was removed.',
      duration: 2200,
    });
  };

  return (
    <div className="alumni-post-interactions">
      <div className="alumni-interactions-bar">
        <div className="alumni-interactions-left">
          {currentUser?.role !== 'admin' && (
            <button
              type="button"
              className={`btn btn-sm ${isLiked ? 'btn-primary' : 'btn-outline'}`}
              onClick={handleToggleLike}
              aria-pressed={isLiked}
              aria-label={
                isLiked
                  ? `Unlike post. Currently ${likesCount} likes.`
                  : `Like post. Currently ${likesCount} likes.`
              }
            >
              {isLiked ? '❤️ Liked' : '🤍 Like'} ({likesCount})
            </button>
          )}
          <button
            type="button"
            className={`btn btn-sm ${commentsOpen ? 'btn-secondary' : 'btn-outline'}`}
            onClick={() => setCommentsOpen((prev) => !prev)}
            aria-expanded={commentsOpen}
          >
            💬 Comments ({commentCount})
          </button>
        </div>
        {extraActions && <div className="alumni-interactions-right">{extraActions}</div>}
      </div>

      {commentsOpen && (
        <div className="alumni-comments-panel">
          {comments.length === 0 ? (
            <p className="alumni-comments-empty card-muted">
              No comments yet. Start the discussion below.
            </p>
          ) : (
            <ul className="alumni-comments-list">
              {comments.map((cmt) => {
                const canDelete =
                  Boolean(currentUser?.id) &&
                  (currentUser.role === 'admin' ||
                    cmt.authorId === currentUser.id ||
                    post.authorId === currentUser.id);
                return (
                  <li key={cmt.id} className="alumni-comment-item">
                    <div className="alumni-comment-head">
                      <div className="alumni-comment-author-wrap">
                        {cmt.authorAvatar && (
                          <img
                            src={cmt.authorAvatar}
                            alt=""
                            width="26"
                            height="26"
                            className="alumni-comment-avatar"
                          />
                        )}
                        <strong className="alumni-comment-author">{cmt.author}</strong>
                        {cmt.authorRole && (
                          <span className="alumni-comment-role">{cmt.authorRole}</span>
                        )}
                      </div>
                      <div className="alumni-comment-meta-right">
                        <time className="alumni-comment-date" dateTime={cmt.createdAt || undefined}>
                          {formatDateTime(cmt.createdAt)}
                        </time>
                        {canDelete && (
                          <button
                            type="button"
                            className="alumni-comment-delete"
                            onClick={() => handleDeleteComment(cmt.id)}
                            aria-label="Delete comment"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="alumni-comment-text">{cmt.text}</p>
                  </li>
                );
              })}
            </ul>
          )}

          <form className="alumni-comment-form" onSubmit={handleSubmitComment} noValidate>
            <label htmlFor={`apost-comment-${postId}`} className="sr-only">
              Write a comment
            </label>
            <textarea
              id={`apost-comment-${postId}`}
              className={`form-textarea alumni-comment-input ${error ? 'input-invalid' : ''}`}
              rows={1}
              placeholder="Write a comment or ask a question..."
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (error) setError('');
              }}
              aria-invalid={Boolean(error)}
            />
            {error && <span className="field-error">{error}</span>}
            <div className="alumni-comment-submit-row">
              <button type="submit" className="btn btn-primary btn-sm">
                Post Comment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
