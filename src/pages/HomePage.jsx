import { PageMeta } from '../components/PageMeta';
import { TypewriterText } from '../components/TypewriterText';
import { CampusFeed } from '../components/CampusFeed';
import { UNIVERSITY_CONTACT } from '../data/mockData';
import './HomePage.css';

export function HomePage() {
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
    </div>
  );
}
