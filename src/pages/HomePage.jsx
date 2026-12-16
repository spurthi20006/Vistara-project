import { Link } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { TypewriterText } from '../components/TypewriterText';
import { CampusFeed } from '../components/CampusFeed';
import { useAppData } from '../context/AppDataContext';
import { UNIVERSITY_CONTACT } from '../data/mockData';
import './HomePage.css';

export function HomePage() {
  const { currentUser } = useAppData();

  return (
    <div>
      <PageMeta
        title="Campus & Alumni Network"
        description="Vistara unites students, alumni mentors, campus communities, student projects, and hackathons in one accessible portal."
      />

      {/* Hero Section */}
      <section className="hero-section">
        <div className="container hero-grid">
          <div className="hero-content">
            <span className="hero-eyebrow">{UNIVERSITY_CONTACT.campusName}</span>
            <h1 className="hero-title">
              <TypewriterText text="Where Campus Ambition Meets Alumni Mentorship" />
            </h1>
            <p className="hero-subtitle">
              Discover verified alumni mentors, collaborate inside student communities, publish
              capstone builds, and join campus hackathons across every engineering and design
              cohort.
            </p>
          </div>

          <figure className="hero-figure">
            <img
              src="/images/biet-campus.jpg"
              alt="Bapuji Institute of Engineering and Technology (BIET) main campus building"
              width="1024"
              height="576"
              loading="eager"
              decoding="sync"
              className="hero-image"
            />
          </figure>
        </div>
      </section>

      {/* Live Campus Feed Section */}
      <CampusFeed />

      {/* Campus Coordinator Desk / Contact Help Band */}
      <section className="page-section home-cta-band" aria-labelledby="campus-help-heading">
        <div className="container home-cta-card">
          <div>
            <h2 id="campus-help-heading">Questions for the Campus Coordinator Desk?</h2>
            <p>
              Reach our student innovation office directly at{' '}
              <a href={UNIVERSITY_CONTACT.phoneHref}>{UNIVERSITY_CONTACT.phoneDisplay}</a> or email{' '}
              <a href={`mailto:${UNIVERSITY_CONTACT.email}`}>{UNIVERSITY_CONTACT.email}</a>.
            </p>
          </div>
          <div className="home-cta-actions">
            <Link to="/questions" className="btn btn-primary">
              Ask in Q&amp;A Forum
            </Link>
            {currentUser?.role === 'student' && (
              <Link to="/hackathons" className="btn btn-outline">
                Explore Hackathons
              </Link>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
