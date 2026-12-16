import { Link, useLocation, useParams } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { SkeletonDetail } from '../components/Skeleton';
import { useAppData } from '../context/AppDataContext';
import { useDetailFetch, hasText, hasItems } from '../hooks/useDetailFetch';
import './DetailPages.css';

export function HackathonDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const { hackathons, fetchHackathonById } = useAppData();
  const { status, errorMessage, retry } = useDetailFetch(id, fetchHackathonById);
  const hackathon = hackathons.find((item) => item.id === id);
  const backTarget = location.state?.from || '/hackathons';

  if (status === 'loading') {
    return (
      <section className="page-section">
        <PageMeta title="Loading Hackathon" description="Loading campus hackathon details." />
        <div className="container detail-page-container">
          <div className="page-header-row">
            <Link to={backTarget} className="btn btn-outline btn-sm">
              &larr; Back to Hackathons
            </Link>
          </div>
          <SkeletonDetail label="Loading hackathon details" />
        </div>
      </section>
    );
  }

  if (status === 'error') {
    return (
      <section className="page-section">
        <PageMeta title="Unable to Load Hackathon" description="An error occurred while loading this hackathon." />
        <div className="container detail-page-container">
          <div className="card detail-state-card" role="alert">
            <h1>Something went wrong</h1>
            <p className="card-muted">
              {errorMessage || 'We could not load this hackathon right now. Please try again.'}
            </p>
            <div className="card-actions-row">
              <button type="button" className="btn btn-primary" onClick={retry}>
                Try Again
              </button>
              <Link to={backTarget} className="btn btn-outline">
                Back to Hackathons
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (status === 'not-found' || !hackathon) {
    return (
      <section className="page-section">
        <PageMeta title="Hackathon Not Found" description="The requested Vistara hackathon could not be found." />
        <div className="container detail-page-container">
          <div className="card detail-state-card">
            <h1>Hackathon not found</h1>
            <p className="card-muted">
              This hackathon may have ended or the address may be incorrect.
            </p>
            <Link to={backTarget} className="btn btn-primary">
              Back to Hackathons
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const hackathonName = hackathon.title || hackathon.name;
  const hackathonDates = hackathon.date || hackathon.dates;
  const hackathonLocation = hackathon.location || hackathon.mode;
  const hasDistinctMode =
    hasText(hackathon.mode) &&
    hasText(hackathon.location) &&
    hackathon.mode.trim() !== hackathon.location.trim();
  const teamSearchUrl = `/hackathons?search=${encodeURIComponent(hackathonName)}`;
  const hasOverviewGrid =
    hasText(hackathonDates) ||
    hasText(hackathonLocation) ||
    hasText(hackathon.prizePool) ||
    hasText(hackathon.registrationDeadline);

  return (
    <section className="page-section">
      <PageMeta
        title={hackathonName}
        description={hasText(hackathon.description) ? hackathon.description : `${hackathonName} details.`}
      />
      <div className="container detail-page-container">
        <div className="page-header-row no-print">
          <Link to={backTarget} className="btn btn-outline btn-sm">
            &larr; Back to Hackathons
          </Link>
          <Link to={teamSearchUrl} className="btn btn-primary btn-sm">
            Find Teammates
          </Link>
        </div>

        <article className="card detail-panel">
          <header className="detail-hero">
            <div className="detail-hero-text">
              {(hasText(hackathonDates) || hasText(hackathon.mode)) && (
                <div className="detail-badges-row">
                  {hasText(hackathonDates) && <span className="tag">{hackathonDates}</span>}
                  {hasText(hackathon.mode) && <span className="tag">{hackathon.mode}</span>}
                </div>
              )}
              <h1 className="detail-title">{hackathonName}</h1>
            </div>
          </header>

          {hasText(hackathon.description) && (
            <section className="detail-section" aria-labelledby="hack-about-heading">
              <h2 id="hack-about-heading" className="detail-section-heading">Overview</h2>
              <p className="card-muted">{hackathon.description}</p>
            </section>
          )}

          {hasOverviewGrid && (
            <section className="detail-section" aria-labelledby="hack-logistics-heading">
              <h2 id="hack-logistics-heading" className="detail-section-heading">Key Details</h2>
              <div className="detail-meta-grid">
                {hasText(hackathonDates) && (
                  <div className="detail-meta-item">
                    <span className="detail-meta-label">Dates</span>
                    <span className="detail-meta-value">{hackathonDates}</span>
                  </div>
                )}
                {hasText(hackathonLocation) && (
                  <div className="detail-meta-item">
                    <span className="detail-meta-label">Location / Format</span>
                    <span className="detail-meta-value">
                      {hackathonLocation}{hasDistinctMode ? ` (${hackathon.mode})` : ''}
                    </span>
                  </div>
                )}
                {hasText(hackathon.prizePool) && (
                  <div className="detail-meta-item">
                    <span className="detail-meta-label">Prize Pool</span>
                    <span className="detail-meta-value">{hackathon.prizePool}</span>
                  </div>
                )}
                {hasText(hackathon.registrationDeadline) && (
                  <div className="detail-meta-item">
                    <span className="detail-meta-label">Registration Deadline</span>
                    <span className="detail-meta-value">{hackathon.registrationDeadline}</span>
                  </div>
                )}
              </div>
            </section>
          )}

          {hasItems(hackathon.tracks) && (
            <section className="detail-section" aria-labelledby="hack-tracks-heading">
              <h2 id="hack-tracks-heading" className="detail-section-heading">Tracks</h2>
              <div className="tag-list">
                {hackathon.tracks.map((item) => <span key={item} className="tag">{item}</span>)}
              </div>
            </section>
          )}

          {hasText(hackathon.eligibility) && (
            <section className="detail-section" aria-labelledby="hack-eligibility-heading">
              <h2 id="hack-eligibility-heading" className="detail-section-heading">Eligibility</h2>
              <p className="card-muted">{hackathon.eligibility}</p>
            </section>
          )}

          {hasItems(hackathon.schedule) && (
            <section className="detail-section" aria-labelledby="hack-schedule-heading">
              <h2 id="hack-schedule-heading" className="detail-section-heading">Schedule</h2>
              <div className="detail-timeline">
                {hackathon.schedule.map((slot) => (
                  <div key={`${slot.time}-${slot.title}`} className="detail-timeline-item">
                    <div className="detail-timeline-head">
                      <h3 className="detail-subcard-title">{slot.title}</h3>
                      {hasText(slot.time) && <span className="tag">{slot.time}</span>}
                    </div>
                    {hasText(slot.detail) && <p className="detail-subcard-desc">{slot.detail}</p>}
                  </div>
                ))}
              </div>
            </section>
          )}

          {hasItems(hackathon.sponsors) && (
            <section className="detail-section" aria-labelledby="hack-sponsors-heading">
              <h2 id="hack-sponsors-heading" className="detail-section-heading">Sponsors &amp; Partners</h2>
              <div className="detail-cards-grid">
                {hackathon.sponsors.map((sponsor) => {
                  const sponsorName = typeof sponsor === 'string' ? sponsor : sponsor.name;
                  const sponsorTier = typeof sponsor === 'string' ? '' : sponsor.tier;
                  if (!hasText(sponsorName)) return null;
                  return (
                    <div key={sponsorName} className="detail-sponsor-card">
                      <span className="detail-subcard-title">{sponsorName}</span>
                      {hasText(sponsorTier) && <span className="detail-subcard-meta">{sponsorTier}</span>}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </article>
      </div>
    </section>
  );
}

export default HackathonDetailPage;
