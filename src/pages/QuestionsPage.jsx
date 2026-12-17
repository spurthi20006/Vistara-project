import { useState, useMemo, useRef, useEffect } from 'react';
import { PageMeta } from '../components/PageMeta';
import { SkeletonList } from '../components/Skeleton';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import { canEditQuestion } from '../services/questionService';
import { formatDateTime } from '../utils/dateFormat';
import './QuestionsPage.css';

export function QuestionsPage() {
  const {
    currentUser,
    questions,
    questionLoading,
    questionError,
    questionPage,
    refreshQuestions,
    addQuestion,
    updateQuestion,
    deleteQuestion,
    upvoteQuestion,
    addAnswer,
    deleteQuestionAnswer,
  } = useAppData();
  const { showToast } = useToast();
  const canAskQuestion = currentUser?.role === 'student';

  const [selectedTag, setSelectedTag] = useState('All');
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(0);
  const [formData, setFormData] = useState({ title: '', tag: 'Internships', body: '' });
  const [formErrors, setFormErrors] = useState({});
  const [questionPosted, setQuestionPosted] = useState(null);
  const [editingQuestionId, setEditingQuestionId] = useState(null);
  const [editDraft, setEditDraft] = useState({ title: '', tag: '', body: '' });
  const [clockNow, setClockNow] = useState(Date.now());
  const [answerDrafts, setAnswerDrafts] = useState({});
  const [answerErrors, setAnswerErrors] = useState({});

  const titleRef = useRef(null);
  const bodyRef = useRef(null);

  const tags = useMemo(
    () => ['All', 'Internships', 'Accessibility', 'Research', 'Campus Life'],
    []
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchTerm(searchInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    refreshQuestions({
      search: searchTerm,
      tag: selectedTag === 'All' ? '' : selectedTag,
      page: currentPage,
      size: 10,
    });
  }, [currentPage, refreshQuestions, searchTerm, selectedTag]);

  useEffect(() => {
    if (currentUser?.role === 'admin') return undefined;
    const nextDeadline = questions
      .filter((question) => canEditQuestion(question, currentUser, clockNow))
      .map((question) => Date.parse(question.createdAt) + 5 * 60 * 1000)
      .sort((a, b) => a - b)[0];
    if (!nextDeadline) return undefined;
    const timeout = window.setTimeout(
      () => setClockNow(Date.now()),
      Math.max(0, nextDeadline - Date.now())
    );
    return () => window.clearTimeout(timeout);
  }, [clockNow, currentUser, questions]);

  const loadCurrentPage = () => refreshQuestions({
    search: searchTerm,
    tag: selectedTag === 'All' ? '' : selectedTag,
    page: currentPage,
    size: 10,
  });

  const handleQuestionSubmit = async (event) => {
    event.preventDefault();
    if (!canAskQuestion) return;
    const nextErrors = {};
    if (formData.title.trim().length < 10) {
      nextErrors.title = 'Question title must be at least 10 characters.';
    }
    if (formData.body.trim().length < 20) {
      nextErrors.body = 'Provide context for your question (at least 20 characters).';
    }
    setFormErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.title && titleRef.current) {
        titleRef.current.focus();
      } else if (nextErrors.body && bodyRef.current) {
        bodyRef.current.focus();
      }
      showToast({
        type: 'error',
        title: 'Cannot post question',
        message: 'Check the required question fields and try again.',
      });
      return;
    }

    try {
      const created = await addQuestion(formData);
      if (!created) return;
      await loadCurrentPage();
      setQuestionPosted(created);
      setFormData({ title: '', tag: 'Internships', body: '' });
      setFormErrors({});
      showToast({
        type: 'success',
        title: 'Question posted',
        message: 'Your question is now visible to campus peers and alumni mentors.',
      });
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Unable to post question',
        message: error?.message || 'The question could not be published.',
      });
    }
  };

  const handleAnswerSubmit = async (event, questionId) => {
    event.preventDefault();
    const draft = (answerDrafts[questionId] || '').trim();
    if (draft.length < 10) {
      setAnswerErrors((prev) => ({
        ...prev,
        [questionId]: 'Write at least 10 characters before submitting an answer.',
      }));
      showToast({
        type: 'error',
        title: 'Answer too short',
        message: 'Include a helpful explanation of at least 10 characters.',
      });
      return;
    }

    try {
      await addAnswer(questionId, draft);
      setAnswerDrafts((prev) => ({ ...prev, [questionId]: '' }));
      setAnswerErrors((prev) => ({ ...prev, [questionId]: '' }));
      showToast({
        type: 'success',
        title: 'Answer posted',
        message: 'Your response has been added to the thread.',
      });
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Unable to post answer',
        message: error?.message || 'The answer could not be published.',
      });
    }
  };

  const handleQuestionUpdate = async (event, questionId) => {
    event.preventDefault();
    if (editDraft.title.trim().length < 10 || editDraft.body.trim().length < 20) {
      showToast({
        type: 'error',
        title: 'Unable to save question',
        message: 'Enter a title of at least 10 characters and details of at least 20 characters.',
      });
      return;
    }
    try {
      await updateQuestion(questionId, editDraft);
      setEditingQuestionId(null);
      await loadCurrentPage();
      showToast({ type: 'success', title: 'Question updated', message: 'Your changes were saved.' });
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Unable to update question',
        message: error?.message || 'The question could not be updated.',
      });
    }
  };

  const handleQuestionDelete = async (question) => {
    if (!window.confirm('Delete this question? This will remove it from the Questions page.')) return;
    try {
      await deleteQuestion(question.id);
      if (questions.length === 1 && currentPage > 0) {
        setCurrentPage((page) => page - 1);
      } else {
        await loadCurrentPage();
      }
      showToast({ type: 'success', title: 'Question deleted', message: 'The question was removed.' });
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Unable to delete question',
        message: error?.message || 'The question could not be deleted.',
      });
    }
  };

  const handleAnswerDelete = async (questionId, answerId) => {
    if (!window.confirm('Delete this answer?')) return;
    try {
      await deleteQuestionAnswer(questionId, answerId);
      showToast({ type: 'success', title: 'Answer deleted', message: 'The answer was removed.' });
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Unable to delete answer',
        message: error?.message || 'The answer could not be deleted.',
      });
    }
  };

  const errorEntries = Object.entries(formErrors);

  return (
    <section className="page-section">
      <PageMeta
        title="Campus Q&A Forum"
        description="Ask career, internship, research, and technical questions answered by Vistara alumni and senior students."
      />
      <div className="container questions-layout">
        <h1 className="sr-only">Campus Q&amp;A Forum</h1>

        {canAskQuestion && (
          <section className="card ask-question-card" aria-labelledby="ask-question-heading">
            <h2 id="ask-question-heading">Ask the Community</h2>
            {questionPosted ? (
              <div className="form-success-card" role="status">
                <h3>Question Published</h3>
                <p>
                  &ldquo;{questionPosted.title}&rdquo; is now open for student and alumni replies.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setQuestionPosted(null)}
                >
                  Ask Another Question
                </button>
              </div>
            ) : (
              <form className="form-stack" onSubmit={handleQuestionSubmit} noValidate>
                {errorEntries.length > 0 && (
                  <div className="error-summary" role="alert">
                    <h3>Please resolve {errorEntries.length} error(s):</h3>
                    <ul>
                      {errorEntries.map(([key, msg]) => (
                        <li key={key}>{msg}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="two-col-grid">
                  <div className="form-field">
                    <label htmlFor="q-title" className="form-label">
                      Question Title
                    </label>
                    <input
                      ref={titleRef}
                      id="q-title"
                      type="text"
                      className={`form-input ${formErrors.title ? 'input-invalid' : ''}`}
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      aria-invalid={Boolean(formErrors.title)}
                      aria-describedby={formErrors.title ? 'q-title-err' : undefined}
                      placeholder="How do alumni evaluate open-source contributions?"
                    />
                    {formErrors.title && (
                      <span id="q-title-err" className="field-error">
                        {formErrors.title}
                      </span>
                    )}
                  </div>

                  <div className="form-field">
                    <label htmlFor="q-tag" className="form-label">
                      Topic Tag
                    </label>
                    <select
                      id="q-tag"
                      className="form-select"
                      value={formData.tag}
                      onChange={(e) => setFormData({ ...formData, tag: e.target.value })}
                    >
                      <option value="Internships">Internships</option>
                      <option value="Accessibility">Accessibility</option>
                      <option value="Research">Research</option>
                      <option value="Campus Life">Campus Life</option>
                    </select>
                  </div>
                </div>

                <div className="form-field">
                  <label htmlFor="q-body" className="form-label">
                    Details &amp; Context
                  </label>
                  <textarea
                    ref={bodyRef}
                    id="q-body"
                    className={`form-textarea ${formErrors.body ? 'input-invalid' : ''}`}
                    value={formData.body}
                    onChange={(e) => setFormData({ ...formData, body: e.target.value })}
                    aria-invalid={Boolean(formErrors.body)}
                    aria-describedby={formErrors.body ? 'q-body-err' : undefined}
                    placeholder="Share what you have already tried or the course/project context..."
                  />
                  {formErrors.body && (
                    <span id="q-body-err" className="field-error">
                      {formErrors.body}
                    </span>
                  )}
                </div>

                <div>
                  <button type="submit" className="btn btn-primary">
                    Post Question
                  </button>
                </div>
              </form>
            )}
          </section>
        )}

        <div className="form-field">
          <label htmlFor="question-search" className="form-label">Search questions</label>
          <input
            id="question-search"
            className="form-input"
            type="search"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setCurrentPage(0);
            }}
            placeholder="Search titles and details..."
          />
        </div>

        <div className="filter-bar" role="group" aria-label="Filter questions by topic">
          {tags.map((tag) => (
            <button
              key={tag}
              type="button"
              className={`btn btn-sm ${selectedTag === tag ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => {
                setSelectedTag(tag);
                setCurrentPage(0);
              }}
              aria-pressed={selectedTag === tag}
            >
              {tag}
            </button>
          ))}
        </div>

        {questionLoading ? (
          <SkeletonList count={3} />
        ) : questionError ? (
          <div className="card" role="alert">
            <h2>Unable to load questions</h2>
            <p className="card-muted">{questionError}</p>
            <button type="button" className="btn btn-primary" onClick={loadCurrentPage}>
              Try Again
            </button>
          </div>
        ) : (
          <div className="questions-stack">
            {questions.length === 0 ? (
              <div className="card">
                <h2>No questions found</h2>
                <p className="card-muted">Try another search or topic, or check back later.</p>
              </div>
            ) : questions.map((question) => {
              const draftErr = answerErrors[question.id];
              const isEditing = editingQuestionId === question.id;
              return (
                <article key={question.id} className="card question-card">
                  <div className="question-header">
                    <span className="tag">{question.tag}</span>
                    <button
                      type="button"
                      className={`btn btn-outline btn-sm ${question.upvotedByViewer ? 'btn-primary' : ''}`}
                      onClick={async () => {
                        try {
                          const response = await upvoteQuestion(question.id);
                          showToast({
                            type: 'success',
                            title: response?.upvoted ? 'Upvoted question' : 'Upvote removed',
                            message: response?.upvoted
                              ? `Added your vote to "${question.title}".`
                              : `Removed your vote from "${question.title}".`,
                            duration: 2400,
                          });
                        } catch (error) {
                          showToast({
                            type: 'error',
                            title: 'Unable to update upvote',
                            message: error?.message || 'The upvote could not be updated.',
                          });
                        }
                      }}
                    >
                      Upvote ({question.upvotes})
                    </button>
                  </div>
                  {isEditing ? (
                    <form
                      className="form-stack"
                      onSubmit={(event) => handleQuestionUpdate(event, question.id)}
                    >
                      <label className="form-label" htmlFor={`edit-title-${question.id}`}>Question title</label>
                      <input
                        id={`edit-title-${question.id}`}
                        className="form-input"
                        value={editDraft.title}
                        onChange={(event) => setEditDraft((draft) => ({ ...draft, title: event.target.value }))}
                      />
                      <label className="form-label" htmlFor={`edit-tag-${question.id}`}>Topic tag</label>
                      <select
                        id={`edit-tag-${question.id}`}
                        className="form-select"
                        value={editDraft.tag}
                        onChange={(event) => setEditDraft((draft) => ({ ...draft, tag: event.target.value }))}
                      >
                        {tags.filter((tag) => tag !== 'All').map((tag) => <option key={tag}>{tag}</option>)}
                      </select>
                      <label className="form-label" htmlFor={`edit-body-${question.id}`}>Details</label>
                      <textarea
                        id={`edit-body-${question.id}`}
                        className="form-textarea"
                        value={editDraft.body}
                        onChange={(event) => setEditDraft((draft) => ({ ...draft, body: event.target.value }))}
                      />
                      <div className="question-actions">
                        <button type="submit" className="btn btn-primary btn-sm">Save changes</button>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditingQuestionId(null)}>Cancel</button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <h2 className="card-heading">
                        {question.title}
                        {question.edited && <span className="tag question-edited">Edited</span>}
                      </h2>
                      <p className="card-muted">{question.body}</p>
                    </>
                  )}
                  <p className="question-meta">
                    Asked by {question.author} ({question.authorRole}) ·{' '}
                    <time dateTime={question.createdAt || undefined}>
                      {formatDateTime(question.createdAt)}
                    </time>
                  </p>
                  {(question.canEdit || question.canDelete) && (
                    <div className="question-actions">
                      {canEditQuestion(question, currentUser, clockNow) && !isEditing && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            setEditingQuestionId(question.id);
                            setEditDraft({ title: question.title, tag: question.tag, body: question.body });
                          }}
                        >
                          Edit
                        </button>
                      )}
                      {question.canDelete && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => handleQuestionDelete(question)}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  )}

                  <div className="answers-box">
                    <h3>Answers ({question.answers.length})</h3>
                    {question.answers.length === 0 ? (
                      <p className="card-muted">No replies yet. Share the first answer below.</p>
                    ) : (
                      <ul className="answers-list">
                        {question.answers.map((ans) => (
                          <li key={ans.id} className="answer-item">
                            <p className="answer-body">{ans.body}</p>
                            <span className="answer-author">
                              {ans.author} · {ans.authorRole} ·{' '}
                              <time dateTime={ans.createdAt || undefined}>
                                {formatDateTime(ans.createdAt)}
                              </time>
                            </span>
                            {ans.canDelete && (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => handleAnswerDelete(question.id, ans.id)}
                              >
                                Delete Answer
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}

                    <form
                      className="answer-form"
                      onSubmit={(e) => handleAnswerSubmit(e, question.id)}
                      noValidate
                    >
                      <label htmlFor={`reply-${question.id}`} className="form-label">
                        Add an answer
                      </label>
                      <textarea
                        id={`reply-${question.id}`}
                        className={`form-textarea ${draftErr ? 'input-invalid' : ''}`}
                        value={answerDrafts[question.id] || ''}
                        onChange={(e) =>
                          setAnswerDrafts((prev) => ({ ...prev, [question.id]: e.target.value }))
                        }
                        aria-invalid={Boolean(draftErr)}
                        aria-describedby={draftErr ? `reply-err-${question.id}` : undefined}
                        placeholder="Write a concise, actionable answer..."
                      />
                      {draftErr && (
                        <span id={`reply-err-${question.id}`} className="field-error">
                          {draftErr}
                        </span>
                      )}
                      <div>
                        <button type="submit" className="btn btn-secondary btn-sm">
                          Submit Answer
                        </button>
                      </div>
                    </form>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {!questionLoading && !questionError && questionPage.totalPages > 1 && (
          <nav className="question-pagination" aria-label="Question pages">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={currentPage === 0}
              onClick={() => setCurrentPage((page) => Math.max(0, page - 1))}
            >
              Previous
            </button>
            <span>Page {currentPage + 1} of {questionPage.totalPages}</span>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={currentPage + 1 >= questionPage.totalPages}
              onClick={() => setCurrentPage((page) => page + 1)}
            >
              Next
            </button>
          </nav>
        )}
      </div>
    </section>
  );
}
