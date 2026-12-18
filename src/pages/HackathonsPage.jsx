import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { HackathonTeamMatcher } from '../components/HackathonTeamMatcher';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import './HackathonsPage.css';

const EMPTY_FORM = {
  hackathonName: '',
  description: '',
  requiredSkills: '',
  validityDays: '7',
  visibility: 'PUBLIC',
};

function parseSkills(value) {
  return [...new Set(
    String(value || '')
      .split(/[,\n]/)
      .map((skill) => skill.trim())
      .filter(Boolean)
  )];
}

export function HackathonsPage() {
  const {
    hackathons,
    hackathonLoading,
    hackathonError,
    refreshHackathons,
    teamPosts,
    myTeamPosts,
    myJoinRequests,
    teamPostPage,
    createHackathonTeamPost,
    requestToJoinHackathonTeam,
    fetchHackathonTeamJoinRequests,
    reviewHackathonTeamJoinRequest,
    closeHackathonTeamPost,
  } = useAppData();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [requiredSkill, setRequiredSkill] = useState('');
  const [appliedFilters, setAppliedFilters] = useState({
    search: '',
    skill: '',
  });
  const nameInputRef = useRef(null);

  useEffect(() => {
    const linkedSearch = searchParams.get('search') || '';
    setSearch(linkedSearch);
    if (linkedSearch) {
      setAppliedFilters({ search: linkedSearch, skill: '' });
      void refreshHackathons({ page: 0, size: 20, search: linkedSearch });
    }
  }, [refreshHackathons, searchParams]);

  const updateForm = (field, value) => {
    setForm((previous) => ({ ...previous, [field]: value }));
    setFormErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  };

  const validateForm = () => {
    const errors = {};
    if (form.hackathonName.trim().length < 2) {
      errors.hackathonName = 'Enter a Hackathon name of at least 2 characters.';
    }
    if (form.description.trim().length < 10) {
      errors.description = 'Describe the team you are looking to build (at least 10 characters).';
    }
    const skills = parseSkills(form.requiredSkills);
    if (skills.length === 0 || skills.length > 20) {
      errors.requiredSkills = 'Enter between 1 and 20 required skills, separated by commas.';
    }
    const days = Number(form.validityDays);
    if (!Number.isInteger(days) || days < 1 || days > 30) {
      errors.validityDays = 'Choose a validity period from 1 to 30 days.';
    }
    if (!['PUBLIC', 'CONNECTIONS_ONLY'].includes(form.visibility)) {
      errors.visibility = 'Choose Public or Connections Only visibility.';
    }
    return errors;
  };

  const handleCreatePost = async (event) => {
    event.preventDefault();
    const errors = validateForm();
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) {
      if (errors.hackathonName) nameInputRef.current?.focus();
      showToast({
        type: 'error',
        title: 'Team post needs corrections',
        message: 'Fix the highlighted fields before creating your post.',
      });
      return;
    }

    setSubmitting(true);
    try {
      await createHackathonTeamPost({
        ...form,
        requiredSkills: parseSkills(form.requiredSkills),
        validityDays: Number(form.validityDays),
      });
      setForm(EMPTY_FORM);
      setFormErrors({});
      showToast({
        type: 'success',
        title: 'Team post created',
        message: 'Students can now discover your team and request to join.',
      });
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Team post was not created',
        message: error?.message || 'Unable to create the team post.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSearch = (event) => {
    event.preventDefault();
    const nextFilters = { search: search.trim(), skill: requiredSkill.trim() };
    setAppliedFilters(nextFilters);
    void refreshHackathons({ ...nextFilters, page: 0, size: 20 });
  };

  const handlePageChange = (page) => {
    void refreshHackathons({
      ...appliedFilters,
      page,
      size: teamPostPage.size || 20,
    });
  };

  return (
    <section className="page-section">
      <PageMeta
        title="Hackathon Teams"
        description="Find Student teams, create a team post, and manage requests to join."
      />
      <div className="container hackathons-layout">
        <h1 className="sr-only">Hackathon Teams</h1>

        <section className="applications-section" aria-labelledby="available-hackathons-heading">
          <div className="page-header-row">
            <div>
              <h2 id="available-hackathons-heading">Available Hackathons</h2>
              <p className="page-subtitle">Browse published events or create a free-text team post.</p>
            </div>
          </div>
          {hackathonLoading ? (
            <div className="card" role="status"><p className="card-muted">Loading Hackathons…</p></div>
          ) : hackathonError ? (
            <div className="card" role="alert">
              <p className="card-muted">{hackathonError}</p>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => refreshHackathons()}
              >
                Try Again
              </button>
            </div>
          ) : hackathons.length === 0 ? (
            <div className="card">
              <p className="card-muted">No published Hackathon events are currently available.</p>
            </div>
          ) : (
            <div className="card-grid">
              {hackathons.map((hackathon) => (
                <article key={hackathon.id} className="card">
                  <h3 className="card-heading">{hackathon.title}</h3>
                  {hackathon.date && <p className="profile-batch">{hackathon.date}</p>}
                  {hackathon.mode && <p className="card-muted">{hackathon.mode}</p>}
                  <Link className="btn btn-outline btn-sm" to={`/hackathons/${hackathon.id}`}>
                    View Details
                  </Link>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="card hackathon-form-card" aria-labelledby="create-team-post-heading">
          <h2 id="create-team-post-heading">Create a team-finding post</h2>
          <p className="card-muted">
            Your account is the first team member. Capacity is fixed at four people total.
          </p>
          <form className="form-stack" onSubmit={handleCreatePost} noValidate>
            <div className="two-col-grid">
              <div className="form-field">
                <label htmlFor="hack-team-event" className="form-label">Hackathon name</label>
                <input
                  ref={nameInputRef}
                  id="hack-team-event"
                  className={`form-input ${formErrors.hackathonName ? 'input-invalid' : ''}`}
                  value={form.hackathonName}
                  maxLength={200}
                  onChange={(event) => updateForm('hackathonName', event.target.value)}
                  aria-invalid={Boolean(formErrors.hackathonName)}
                  placeholder="e.g. Smart India Hackathon"
                />
                {formErrors.hackathonName && <span className="field-error">{formErrors.hackathonName}</span>}
              </div>

              <div className="form-field">
                <label htmlFor="hack-team-validity" className="form-label">Post validity (days)</label>
                <input
                  id="hack-team-validity"
                  type="number"
                  min="1"
                  max="30"
                  className={`form-input ${formErrors.validityDays ? 'input-invalid' : ''}`}
                  value={form.validityDays}
                  onChange={(event) => updateForm('validityDays', event.target.value)}
                  aria-invalid={Boolean(formErrors.validityDays)}
                />
                {formErrors.validityDays && <span className="field-error">{formErrors.validityDays}</span>}
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="hack-team-description" className="form-label">Team description</label>
              <textarea
                id="hack-team-description"
                className={`form-textarea ${formErrors.description ? 'input-invalid' : ''}`}
                rows={4}
                maxLength={5000}
                value={form.description}
                onChange={(event) => updateForm('description', event.target.value)}
                aria-invalid={Boolean(formErrors.description)}
                placeholder="Describe your idea and the teammates you are looking for."
              />
              {formErrors.description && <span className="field-error">{formErrors.description}</span>}
            </div>

            <div className="form-field">
              <label htmlFor="hack-team-skills" className="form-label">Required skills</label>
              <input
                id="hack-team-skills"
                className={`form-input ${formErrors.requiredSkills ? 'input-invalid' : ''}`}
                value={form.requiredSkills}
                onChange={(event) => updateForm('requiredSkills', event.target.value)}
                aria-invalid={Boolean(formErrors.requiredSkills)}
                placeholder="React, Java, UI/UX"
              />
              {formErrors.requiredSkills && <span className="field-error">{formErrors.requiredSkills}</span>}
            </div>

            <div className="form-field">
              <span className="form-label" id="hack-team-visibility-label">Visibility</span>
              <div
                className="visibility-options-row"
                role="radiogroup"
                aria-labelledby="hack-team-visibility-label"
              >
                {[
                  ['PUBLIC', 'Public'],
                  ['CONNECTIONS_ONLY', 'Connections only'],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={form.visibility === value}
                    className={`btn btn-sm ${form.visibility === value ? 'btn-primary is-selected' : 'btn-outline'}`}
                    onClick={() => updateForm('visibility', value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {formErrors.visibility && <span className="field-error">{formErrors.visibility}</span>}
              <p className="visibility-hint card-muted">
                Public posts are visible to Students. Connections-only posts require an accepted connection.
              </p>
            </div>

            <div>
              <span className="tag">Team capacity: 4 total, including you</span>
            </div>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Creating post…' : 'Create team post'}
            </button>
          </form>
        </section>

        <section className="applications-section" aria-labelledby="team-discovery-heading">
          <div className="page-header-row">
            <div>
              <h2 id="team-discovery-heading">Find a team</h2>
              <p className="page-subtitle">Search active, authorized team posts from the Vistara backend.</p>
            </div>
          </div>
          <form className="hack-search-form" onSubmit={handleSearch}>
            <div className="form-field">
              <label htmlFor="team-post-search" className="form-label">Search</label>
              <input
                id="team-post-search"
                className="form-input"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Hackathon, description, or skill"
              />
            </div>
            <div className="form-field">
              <label htmlFor="team-post-skill" className="form-label">Exact required skill</label>
              <input
                id="team-post-skill"
                className="form-input"
                value={requiredSkill}
                onChange={(event) => setRequiredSkill(event.target.value)}
                placeholder="e.g. React"
              />
            </div>
            <button type="submit" className="btn btn-outline" disabled={hackathonLoading}>
              Search teams
            </button>
          </form>

          <HackathonTeamMatcher
            teamPosts={teamPosts}
            myTeamPosts={myTeamPosts}
            myJoinRequests={myJoinRequests}
            page={teamPostPage.page}
            totalPages={teamPostPage.totalPages}
            loading={hackathonLoading}
            error={hackathonError}
            onRetry={() => refreshHackathons({
              ...appliedFilters,
              page: teamPostPage.page,
              size: teamPostPage.size || 20,
            })}
            onPageChange={handlePageChange}
            onRequestJoin={requestToJoinHackathonTeam}
            onClose={closeHackathonTeamPost}
            onLoadRequests={fetchHackathonTeamJoinRequests}
            onReviewRequest={reviewHackathonTeamJoinRequest}
          />
        </section>
      </div>
    </section>
  );
}
