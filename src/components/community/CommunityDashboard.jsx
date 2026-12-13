import { useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { PageMeta } from '../PageMeta';
import { useAppData } from '../../context/AppDataContext';
import { useToast } from '../../hooks/useToast';
import { useCommunityDashboard } from '../../hooks/useCommunityDashboard';
import { canManageCommunity } from '../../utils/communityRequests';
import {
  FEED_POST_TYPES,
  canUserPublishCommunityPost,
} from '../../utils/announcementsFeed';
import { OverviewSection, AnalyticsSection, ActivityLogSection } from './OverviewAndAnalytics';
import { MembersSection, TasksSection } from './MembersAndTasks';
import { AnnouncementsSection, DiscussionsSection } from './AnnouncementsAndDiscussions';
import { EventsSection, ResourcesSection, MeetingsSection } from './EventsResourcesMeetings';
import './CommunityDashboard.css';

const VALID_DASHBOARD_SECTIONS = new Set([
  'overview',
  'members',
  'announcements',
  'events',
  'tasks',
  'discussions',
  'resources',
  'meetings',
  'analytics',
  'activity',
]);

export function CommunityDashboard() {
  const { id: routeCommunityId } = useParams();
  const {
    currentUser,
    communities,
    students,
    alumni,
    communityUpdates,
    updateManagedCommunityProfile,
    addCommunityUpdate,
    updateCommunityUpdate,
    deleteCommunityUpdate,
    togglePinFeedPost,
  } = useAppData();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramSection = searchParams.get('section');
  const activeSection =
    paramSection && VALID_DASHBOARD_SECTIONS.has(paramSection) ? paramSection : 'overview';

  const managedCommunity = routeCommunityId
    ? (communities || []).find((c) => c.id === routeCommunityId) || null
    : (communities || []).find((c) => c.id === currentUser?.id) || currentUser;

  const isAuthorizedManager = Boolean(
    managedCommunity && canManageCommunity(managedCommunity, currentUser)
  );

  const handleSelectSection = (nextSection) => {
    const next = new URLSearchParams(searchParams);
    if (!nextSection || nextSection === 'overview') {
      next.delete('section');
    } else {
      next.set('section', nextSection);
    }
    setSearchParams(next, { replace: true });
  };
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    name: managedCommunity?.name || '',
    category: managedCommunity?.category || 'Engineering',
    location: managedCommunity?.location || '',
    meetingSchedule: managedCommunity?.meetingSchedule || '',
    bio: managedCommunity?.description || managedCommunity?.bio || '',
  });

  const {
    dashboardState,
    addMember,
    updateMember,
    removeMember,
    approveJoinRequest,
    declineJoinRequest,
    saveAnnouncement,
    deleteAnnouncement,
    saveEvent,
    addEventRegistration,
    updateRegistrationStatus,
    deleteEvent,
    saveTask,
    updateTaskStatus,
    deleteTask,
    addDiscussion,
    updateDiscussion,
    addResource,
    deleteResource,
    saveMeeting,
    deleteMeeting,
  } = useCommunityDashboard(managedCommunity, currentUser);

  if (routeCommunityId && (!managedCommunity || !isAuthorizedManager)) {
    return (
      <Navigate
        to={managedCommunity ? `/communities/${managedCommunity.id}` : '/communities'}
        replace
      />
    );
  }

  const navGroups = [
    {
      title: 'Overview',
      items: [{ key: 'overview', label: 'Dashboard', icon: '📊' }],
    },
    {
      title: 'Community',
      items: [
        { key: 'members', label: 'Members', icon: '👥', count: dashboardState.members.length },
        {
          key: 'discussions',
          label: 'Discussions & Feedback',
          icon: '💬',
          count: dashboardState.discussions.filter((d) => d.status !== 'Resolved').length,
        },
        {
          key: 'announcements',
          label: 'Announcements',
          icon: '📢',
          count: dashboardState.announcements.length,
        },
      ],
    },
    {
      title: 'Operations',
      items: [
        { key: 'events', label: 'Events', icon: '📅', count: dashboardState.events.length },
        { key: 'meetings', label: 'Meetings', icon: '🗓️', count: dashboardState.meetings.length },
        {
          key: 'tasks',
          label: 'Tasks',
          icon: '✅',
          count: dashboardState.tasks.filter((t) => t.status !== 'Completed').length,
        },
        { key: 'resources', label: 'Resources', icon: '📁', count: dashboardState.resources.length },
      ],
    },
    {
      title: 'Insights',
      items: [
        { key: 'analytics', label: 'Reports & Analytics', icon: '📈' },
        { key: 'activity', label: 'Activity Log', icon: '📝', count: dashboardState.activityLog.length },
      ],
    },
  ];

  const handleSaveCommunityProfile = (e) => {
    e.preventDefault();
    if (profileForm.name.trim().length < 2) {
      showToast({
        type: 'error',
        title: 'Invalid community name',
        message: 'Community name must be at least 2 characters.',
      });
      return;
    }
    updateManagedCommunityProfile(managedCommunity.id, {
      name: profileForm.name.trim(),
      category: profileForm.category.trim(),
      location: profileForm.location.trim(),
      meetingSchedule: profileForm.meetingSchedule.trim(),
      bio: profileForm.bio.trim(),
    });
    setIsEditingProfile(false);
    showToast({
      type: 'success',
      title: 'Community profile updated',
      message: `Saved profile details for ${profileForm.name.trim()}.`,
    });
  };

  return (
    <>
      <PageMeta
        title={`${managedCommunity?.name || 'Community'} Management Dashboard`}
        description="Manage community members, announcements, events, tasks, discussions, resources, meetings, analytics, and activity logs."
      />
      <header className="cdash-hero-band">
        <div className="container cdash-header-inner">
          <div className="cdash-brand">
            <img
              src={
                managedCommunity?.avatar ||
                managedCommunity?.banner ||
                '/images/project-campus-pulse.webp'
              }
              alt={`${managedCommunity?.name || 'Community'} banner`}
              width="60"
              height="60"
              className="cdash-logo"
            />
            <div className="cdash-title-group">
              <span className="cdash-kicker">
                {currentUser?.role === 'student'
                  ? 'Authorized Community Manager Workspace'
                  : 'Community Management Dashboard'}
              </span>
              <h1 className="cdash-title">{managedCommunity?.name || 'Campus Community'}</h1>
              <p className="cdash-subtitle">
                {[
                  managedCommunity?.category,
                  managedCommunity?.location,
                  managedCommunity?.email,
                  currentUser?.role === 'student'
                    ? `Acting Manager: ${currentUser.name}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>
          <div className="cdash-header-actions">
            {routeCommunityId && (
              <Link
                to={`/communities/${managedCommunity.id}`}
                className="btn btn-sm cdash-header-btn"
              >
                &larr; Community Page
              </Link>
            )}
            <button
              type="button"
              className="btn btn-sm cdash-header-btn"
              onClick={() => {
                setProfileForm({
                  name: managedCommunity?.name || '',
                  category: managedCommunity?.category || 'Engineering',
                  location: managedCommunity?.location || '',
                  meetingSchedule: managedCommunity?.meetingSchedule || '',
                  bio: managedCommunity?.description || managedCommunity?.bio || '',
                });
                setIsEditingProfile((prev) => !prev);
              }}
            >
              {isEditingProfile ? 'Close Settings' : 'Edit Community Info'}
            </button>
          </div>
        </div>
      </header>

      <section className="page-section">
        <div className="container cdash-shell">

        {isEditingProfile && (
          <form className="cdash-form-card" onSubmit={handleSaveCommunityProfile}>
            <h2>Edit Community Profile</h2>
            <div className="cdash-form-grid">
              <div className="form-field">
                <label htmlFor="cprof-name" className="form-label">Community Name *</label>
                <input
                  id="cprof-name"
                  type="text"
                  className="form-input"
                  value={profileForm.name}
                  onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="cprof-cat" className="form-label">Category</label>
                <input
                  id="cprof-cat"
                  type="text"
                  className="form-input"
                  value={profileForm.category}
                  onChange={(e) => setProfileForm({ ...profileForm, category: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor="cprof-loc" className="form-label">Campus Location</label>
                <input
                  id="cprof-loc"
                  type="text"
                  className="form-input"
                  value={profileForm.location}
                  onChange={(e) => setProfileForm({ ...profileForm, location: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor="cprof-sched" className="form-label">Meeting Schedule</label>
                <input
                  id="cprof-sched"
                  type="text"
                  className="form-input"
                  value={profileForm.meetingSchedule}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, meetingSchedule: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="form-field">
              <label htmlFor="cprof-bio" className="form-label">Community Description</label>
              <textarea
                id="cprof-bio"
                className="form-textarea"
                rows={2}
                value={profileForm.bio}
                onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
              />
            </div>
            <div className="cdash-actions-row">
              <button type="submit" className="btn btn-primary btn-sm">Save Profile</button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setIsEditingProfile(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="cdash-workspace">
          <nav className="cdash-nav" aria-label="Community management sections">
            {navGroups.map((group) => (
              <div key={group.title} className="cdash-nav-group">
                <span className="cdash-nav-group-title">{group.title}</span>
                {group.items.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`cdash-nav-btn ${activeSection === item.key ? 'is-active' : ''}`}
                    aria-current={activeSection === item.key ? 'page' : undefined}
                    onClick={() => handleSelectSection(item.key)}
                  >
                    <span className="cdash-nav-label">
                      <span className="cdash-nav-icon" aria-hidden="true">{item.icon}</span>
                      <span>{item.label}</span>
                    </span>
                    {item.count !== undefined && (
                      <span className="cdash-nav-count">{item.count}</span>
                    )}
                  </button>
                ))}
              </div>
            ))}
          </nav>

          <div>
            {activeSection === 'overview' && (
              <OverviewSection
                dashboardState={dashboardState}
                onNavigateSection={handleSelectSection}
              />
            )}
            {activeSection === 'members' && (
              <MembersSection
                members={dashboardState.members}
                joinRequests={dashboardState.joinRequests || []}
                students={students}
                alumni={alumni}
                onAddMember={addMember}
                onUpdateMember={updateMember}
                onRemoveMember={removeMember}
                onApproveJoinRequest={approveJoinRequest}
                onDeclineJoinRequest={declineJoinRequest}
              />
            )}
            {activeSection === 'announcements' && (
              <AnnouncementsSection
                announcements={dashboardState.announcements}
                communityUser={managedCommunity}
                communityFeedPosts={(communityUpdates || []).filter(
                  (u) => u.communityId === managedCommunity?.id
                )}
                canPublishFeed={canUserPublishCommunityPost(managedCommunity, currentUser)}
                onSaveAnnouncement={saveAnnouncement}
                onDeleteAnnouncement={deleteAnnouncement}
                onBroadcastCommunityUpdate={addCommunityUpdate}
                onUpdateCommunityUpdate={updateCommunityUpdate}
                onDeleteCommunityUpdate={deleteCommunityUpdate}
                onTogglePinCommunityPost={(postId) =>
                  togglePinFeedPost({ postType: FEED_POST_TYPES.COMMUNITY_POST, postId })
                }
              />
            )}
            {activeSection === 'events' && (
              <EventsSection
                events={dashboardState.events}
                onSaveEvent={saveEvent}
                onDeleteEvent={deleteEvent}
                onAddRegistration={addEventRegistration}
                onUpdateRegistrationStatus={updateRegistrationStatus}
              />
            )}
            {activeSection === 'tasks' && (
              <TasksSection
                tasks={dashboardState.tasks}
                members={dashboardState.members}
                onSaveTask={saveTask}
                onUpdateTaskStatus={updateTaskStatus}
                onDeleteTask={deleteTask}
              />
            )}
            {activeSection === 'discussions' && (
              <DiscussionsSection
                discussions={dashboardState.discussions}
                onAddDiscussion={addDiscussion}
                onUpdateDiscussion={updateDiscussion}
              />
            )}
            {activeSection === 'resources' && (
              <ResourcesSection
                resources={dashboardState.resources}
                onAddResource={addResource}
                onDeleteResource={deleteResource}
              />
            )}
            {activeSection === 'meetings' && (
              <MeetingsSection
                meetings={dashboardState.meetings}
                onSaveMeeting={saveMeeting}
                onDeleteMeeting={deleteMeeting}
              />
            )}
            {activeSection === 'analytics' && (
              <AnalyticsSection dashboardState={dashboardState} />
            )}
            {activeSection === 'activity' && (
              <ActivityLogSection activityLog={dashboardState.activityLog} />
            )}
          </div>
        </div>
      </div>
    </section>
    </>
  );
}
