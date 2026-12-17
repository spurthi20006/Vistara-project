import { useState, useCallback, useEffect } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { PageMeta } from '../PageMeta';
import { useAppData } from '../../context/AppDataContext';
import { useToast } from '../../hooks/useToast';
import * as feedService from '../../services/feedService';
import {
  STORAGE_LIMITS,
  deleteStorageObject,
  uploadStorageFile,
  validateClientFile,
} from '../../services/storageService';
import { useCommunityDashboard } from '../../hooks/useCommunityDashboard';
import {
  canUserPublishCommunityPost,
} from '../../utils/announcementsFeed';
import { SkeletonDetail } from '../Skeleton';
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
  } = useAppData();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramSection = searchParams.get('section');
  const activeSection =
    paramSection && VALID_DASHBOARD_SECTIONS.has(paramSection) ? paramSection : 'overview';

  const {
    dashboardState,
    isLoading,
    error,
    retry,
    updateCommunityProfile,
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
  } = useCommunityDashboard(currentUser, currentUser);
  const managedCommunity = dashboardState.community;

  const [communityFeedPosts, setCommunityFeedPosts] = useState([]);
  const [communityFeedError, setCommunityFeedError] = useState('');
  const refreshCommunityFeed = useCallback(async () => {
    if (!managedCommunity?.id) {
      setCommunityFeedPosts([]);
      return;
    }

    setCommunityFeedError('');
    try {
      const page = await feedService.getFeed({ postType: 'COMMUNITY_POST', page: 0, size: 100 });
      setCommunityFeedPosts(
        (page?.content || [])
          .filter((post) => post.communityId === managedCommunity.id)
          .map((post) => feedService.mapPostResponseToUi(post, currentUser?.id))
      );
    } catch (err) {
      setCommunityFeedPosts([]);
      setCommunityFeedError(err?.message || 'Unable to load Community feed posts.');
    }
  }, [currentUser?.id, managedCommunity?.id]);

  useEffect(() => {
    refreshCommunityFeed();
  }, [refreshCommunityFeed]);

  const broadcastCommunityUpdate = async (post) => {
    const saved = await feedService.createCommunityPost(post);
    await refreshCommunityFeed();
    return saved;
  };
  const updateCommunityFeedPost = async (postId, post) => {
    const saved = await feedService.updatePost(postId, post);
    await refreshCommunityFeed();
    return saved;
  };
  const deleteCommunityFeedPost = async (postId) => {
    await feedService.deletePost(postId);
    await refreshCommunityFeed();
  };
  const toggleCommunityFeedPin = async (postId) => {
    const updated = await feedService.togglePin(postId);
    await refreshCommunityFeed();
    return updated;
  };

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
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    name: '',
    category: '',
    location: '',
    meetingSchedule: '',
    bio: '',
    logoUrl: '',
    logoStoragePath: '',
    bannerUrl: '',
    bannerStoragePath: '',
  });
  const [logoUpload, setLogoUpload] = useState({
    uploading: false,
    progress: 0,
    error: '',
    pendingOrphan: null,
  });
  const [bannerUpload, setBannerUpload] = useState({
    uploading: false,
    progress: 0,
    error: '',
    pendingOrphan: null,
  });

  const resetProfileFormFromCommunity = useCallback((community) => {
    if (!community) return;
    setProfileForm({
      name: community.name || '',
      category: community.category || '',
      location: community.location || '',
      meetingSchedule: community.meetingSchedule || '',
      bio: community.description || community.bio || '',
      logoUrl: community.logo || '',
      logoStoragePath: community.logoStoragePath || '',
      bannerUrl: community.banner || '',
      bannerStoragePath: community.bannerStoragePath || '',
    });
  }, []);

  useEffect(() => {
    resetProfileFormFromCommunity(managedCommunity);
  }, [managedCommunity, resetProfileFormFromCommunity]);

  const cleanupOrphanQuietly = useCallback(async (orphan) => {
    if (!orphan?.bucket || !orphan?.storagePath) return;
    try {
      await deleteStorageObject(orphan.bucket, orphan.storagePath);
    } catch {
      // Best-effort orphan cleanup
    }
  }, []);

  const cleanupUnsavedOrphans = useCallback(async () => {
    await Promise.all([
      cleanupOrphanQuietly(logoUpload.pendingOrphan),
      cleanupOrphanQuietly(bannerUpload.pendingOrphan),
    ]);
    setLogoUpload({ uploading: false, progress: 0, error: '', pendingOrphan: null });
    setBannerUpload({ uploading: false, progress: 0, error: '', pendingOrphan: null });
  }, [bannerUpload.pendingOrphan, cleanupOrphanQuietly, logoUpload.pendingOrphan]);

  const handleBrandingFileSelect = async (kind, event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const isLogo = kind === 'logo';
    const category = isLogo ? 'COMMUNITY_LOGO' : 'COMMUNITY_BANNER';
    const setUploadState = isLogo ? setLogoUpload : setBannerUpload;
    const currentOrphan = isLogo ? logoUpload.pendingOrphan : bannerUpload.pendingOrphan;

    const validationError = validateClientFile(file, category);
    if (validationError) {
      setUploadState((prev) => ({ ...prev, error: validationError }));
      return;
    }

    setUploadState((prev) => ({ ...prev, uploading: true, progress: 0, error: '' }));
    try {
      const uploaded = await uploadStorageFile(category, file, {
        onProgress: (pct) => {
          setUploadState((prev) => ({ ...prev, progress: pct }));
        },
      });
      if (currentOrphan) {
        await cleanupOrphanQuietly(currentOrphan);
      }
      const nextOrphan = uploaded?.bucket && uploaded?.storagePath
        ? { bucket: uploaded.bucket, storagePath: uploaded.storagePath }
        : null;

      setProfileForm((prev) => (
        isLogo
          ? {
              ...prev,
              logoUrl: uploaded?.url || '',
              logoStoragePath: uploaded?.storagePath || '',
            }
          : {
              ...prev,
              bannerUrl: uploaded?.url || '',
              bannerStoragePath: uploaded?.storagePath || '',
            }
      ));
      setUploadState({ uploading: false, progress: 100, error: '', pendingOrphan: nextOrphan });
    } catch (uploadError) {
      setUploadState((prev) => ({
        ...prev,
        uploading: false,
        progress: 0,
        error: uploadError?.message || `Unable to upload community ${kind}.`,
      }));
    }
  };

  const handleRemoveBranding = async (kind) => {
    const isLogo = kind === 'logo';
    const currentOrphan = isLogo ? logoUpload.pendingOrphan : bannerUpload.pendingOrphan;
    if (currentOrphan) {
      await cleanupOrphanQuietly(currentOrphan);
    }
    if (isLogo) {
      setLogoUpload({ uploading: false, progress: 0, error: '', pendingOrphan: null });
      setProfileForm((prev) => ({ ...prev, logoUrl: '', logoStoragePath: '' }));
    } else {
      setBannerUpload({ uploading: false, progress: 0, error: '', pendingOrphan: null });
      setProfileForm((prev) => ({ ...prev, bannerUrl: '', bannerStoragePath: '' }));
    }
  };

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

  const handleSaveCommunityProfile = async (e) => {
    e.preventDefault();
    if (logoUpload.uploading || bannerUpload.uploading) {
      showToast({
        type: 'error',
        title: 'Upload in progress',
        message: 'Please wait for image uploads to finish before saving.',
      });
      return;
    }
    if (profileForm.name.trim().length < 2) {
      showToast({
        type: 'error',
        title: 'Invalid community name',
        message: 'Community name must be at least 2 characters.',
      });
      return;
    }
    setIsSavingProfile(true);
    try {
      await updateCommunityProfile({
        name: profileForm.name.trim(),
        category: profileForm.category.trim(),
        branchCode: managedCommunity.branchCode || null,
        location: profileForm.location.trim() || null,
        meetingSchedule: profileForm.meetingSchedule.trim() || null,
        description: profileForm.bio.trim(),
        purpose: managedCommunity.purpose || null,
        proposedActivities: managedCommunity.proposedActivities || null,
        logoUrl: profileForm.logoUrl || null,
        logoStoragePath: profileForm.logoStoragePath || null,
        bannerUrl: profileForm.bannerUrl || null,
        bannerStoragePath: profileForm.bannerStoragePath || null,
        tags: managedCommunity.tags || [],
      });
      setLogoUpload({ uploading: false, progress: 0, error: '', pendingOrphan: null });
      setBannerUpload({ uploading: false, progress: 0, error: '', pendingOrphan: null });
      setIsEditingProfile(false);
      showToast({
        type: 'success',
        title: 'Community profile updated',
        message: `Saved profile details for ${profileForm.name.trim()}.`,
      });
    } catch (saveError) {
      await cleanupUnsavedOrphans();
      resetProfileFormFromCommunity(managedCommunity);
      showToast({
        type: 'error',
        title: 'Unable to save profile',
        message: saveError?.message || 'Community profile changes could not be saved.',
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  if (currentUser?.role !== 'community') {
    return <Navigate to="/login" replace />;
  }

  if (isLoading) {
    return (
      <>
        <PageMeta title="Loading Community Dashboard" description="Loading your Community dashboard." />
        <section className="page-section">
          <div className="container">
            <SkeletonDetail label="Loading Community Dashboard" />
          </div>
        </section>
      </>
    );
  }

  if (!managedCommunity && error) {
    return (
      <>
        <PageMeta title="Community Dashboard Unavailable" description="Unable to load your Community dashboard." />
        <section className="page-section">
          <div className="container">
            <div className="card detail-state-card" role="alert">
              <h1>Unable to load Community Dashboard</h1>
              <p className="card-muted">
                {error || 'No Community is linked to this account.'}
              </p>
              <button type="button" className="btn btn-primary" onClick={retry}>
                Try Again
              </button>
            </div>
          </div>
        </section>
      </>
    );
  }

  if (routeCommunityId && routeCommunityId !== managedCommunity.id) {
    return <Navigate to="/profile" replace />;
  }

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
                Community Management Dashboard
              </span>
              <h1 className="cdash-title">{managedCommunity?.name || 'Campus Community'}</h1>
              <p className="cdash-subtitle">
                {[
                  managedCommunity?.category,
                  managedCommunity?.location,
                  currentUser?.email,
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
              onClick={async () => {
                if (isEditingProfile) {
                  await cleanupUnsavedOrphans();
                }
                resetProfileFormFromCommunity(managedCommunity);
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

        {error && (
          <div className="card detail-state-card" role="alert">
            <p className="card-muted">{error}</p>
            <button type="button" className="btn btn-outline btn-sm" onClick={retry}>
              Retry
            </button>
          </div>
        )}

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

            <div className="cdash-branding-grid">
              <div className="cdash-branding-card">
                <span className="form-label">Community Logo</span>
                <p className="cdash-branding-hint">{STORAGE_LIMITS.COMMUNITY_LOGO.description}</p>
                <div className="cdash-branding-preview-row">
                  {profileForm.logoUrl ? (
                    <img
                      src={profileForm.logoUrl}
                      alt="Community logo preview"
                      className="cdash-branding-logo-preview"
                    />
                  ) : (
                    <div className="cdash-branding-logo-placeholder" aria-hidden="true">
                      No logo
                    </div>
                  )}
                  <div className="cdash-branding-actions">
                    <label className="btn btn-outline btn-sm cdash-upload-label">
                      {logoUpload.uploading
                        ? 'Uploading...'
                        : profileForm.logoUrl
                          ? 'Replace Logo'
                          : 'Upload Logo'}
                      <input
                        type="file"
                        accept={STORAGE_LIMITS.COMMUNITY_LOGO.accept}
                        className="cdash-file-input"
                        disabled={logoUpload.uploading || isSavingProfile}
                        onChange={(e) => handleBrandingFileSelect('logo', e)}
                      />
                    </label>
                    {profileForm.logoUrl && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={logoUpload.uploading || isSavingProfile}
                        onClick={() => handleRemoveBranding('logo')}
                      >
                        Remove Logo
                      </button>
                    )}
                  </div>
                </div>
                {logoUpload.uploading && (
                  <div className="cdash-progress-track" aria-label="Logo upload progress">
                    <div
                      className="cdash-progress-fill"
                      style={{ width: `${logoUpload.progress}%` }}
                    />
                  </div>
                )}
                {logoUpload.error && (
                  <p className="cdash-upload-error" role="alert">{logoUpload.error}</p>
                )}
              </div>

              <div className="cdash-branding-card">
                <span className="form-label">Community Banner</span>
                <p className="cdash-branding-hint">{STORAGE_LIMITS.COMMUNITY_BANNER.description}</p>
                {profileForm.bannerUrl ? (
                  <img
                    src={profileForm.bannerUrl}
                    alt="Community banner preview"
                    className="cdash-branding-banner-preview"
                  />
                ) : (
                  <div className="cdash-branding-banner-placeholder" aria-hidden="true">
                    No banner uploaded
                  </div>
                )}
                <div className="cdash-branding-actions">
                  <label className="btn btn-outline btn-sm cdash-upload-label">
                    {bannerUpload.uploading
                      ? 'Uploading...'
                      : profileForm.bannerUrl
                        ? 'Replace Banner'
                        : 'Upload Banner'}
                    <input
                      type="file"
                      accept={STORAGE_LIMITS.COMMUNITY_BANNER.accept}
                      className="cdash-file-input"
                      disabled={bannerUpload.uploading || isSavingProfile}
                      onChange={(e) => handleBrandingFileSelect('banner', e)}
                    />
                  </label>
                  {profileForm.bannerUrl && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={bannerUpload.uploading || isSavingProfile}
                      onClick={() => handleRemoveBranding('banner')}
                    >
                      Remove Banner
                    </button>
                  )}
                </div>
                {bannerUpload.uploading && (
                  <div className="cdash-progress-track" aria-label="Banner upload progress">
                    <div
                      className="cdash-progress-fill"
                      style={{ width: `${bannerUpload.progress}%` }}
                    />
                  </div>
                )}
                {bannerUpload.error && (
                  <p className="cdash-upload-error" role="alert">{bannerUpload.error}</p>
                )}
              </div>
            </div>

            <div className="cdash-actions-row">
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={isSavingProfile || logoUpload.uploading || bannerUpload.uploading}
              >
                {isSavingProfile ? 'Saving...' : 'Save Profile'}
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={isSavingProfile}
                onClick={async () => {
                  await cleanupUnsavedOrphans();
                  resetProfileFormFromCommunity(managedCommunity);
                  setIsEditingProfile(false);
                }}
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
                communityFeedPosts={communityFeedPosts}
                communityFeedError={communityFeedError}
                onRetryCommunityFeed={refreshCommunityFeed}
                canPublishFeed={
                  currentUser?.role === 'community' &&
                  canUserPublishCommunityPost(managedCommunity, currentUser)
                }
                onSaveAnnouncement={saveAnnouncement}
                onDeleteAnnouncement={deleteAnnouncement}
                onBroadcastCommunityUpdate={broadcastCommunityUpdate}
                onUpdateCommunityUpdate={updateCommunityFeedPost}
                onDeleteCommunityUpdate={deleteCommunityFeedPost}
                onTogglePinCommunityPost={toggleCommunityFeedPin}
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
