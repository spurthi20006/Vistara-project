import { useCallback, useEffect, useMemo, useState } from 'react';
import * as communityService from '../services/communityService.js';

function toBackendStatus(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');
}

function toInstant(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function useCommunityDashboard(communityUser, actorUser = null) {
  const [dashboard, setDashboard] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const actingUser = actorUser || communityUser;
  const isCommunityAccount = actingUser?.role === 'community';

  const refreshDashboard = useCallback(async () => {
    if (!isCommunityAccount) {
      setDashboard(null);
      setIsLoading(false);
      return null;
    }

    setIsLoading(true);
    setError('');
    try {
      const nextDashboard = await communityService.getCommunityDashboard();
      setDashboard(nextDashboard);
      return nextDashboard;
    } catch (requestError) {
      setError(requestError?.message || 'Unable to load the Community Dashboard.');
      throw requestError;
    } finally {
      setIsLoading(false);
    }
  }, [isCommunityAccount]);

  useEffect(() => {
    if (!isCommunityAccount) {
      setIsLoading(false);
      return undefined;
    }
    let active = true;
    refreshDashboard().catch(() => {
      if (!active) return;
    });
    return () => {
      active = false;
    };
  }, [isCommunityAccount, refreshDashboard]);

  const dashboardState = useMemo(
    () =>
      dashboard || {
        community: null,
        stats: {},
        members: [],
        joinRequests: [],
        announcements: [],
        events: [],
        tasks: [],
        discussions: [],
        resources: [],
        meetings: [],
        activityLog: [],
      },
    [dashboard]
  );

  const runMutation = useCallback(
    async (operation) => {
      setError('');
      try {
        const result = await operation();
        await refreshDashboard();
        return result;
      } catch (requestError) {
        setError(requestError?.message || 'The Community Dashboard update failed.');
        throw requestError;
      }
    },
    [refreshDashboard]
  );

  const retry = useCallback(async () => {
    try {
      return await refreshDashboard();
    } catch {
      return null;
    }
  }, [refreshDashboard]);

  const updateCommunityProfile = useCallback(
    (payload) => runMutation(() => communityService.updateCommunityProfile(payload)),
    [runMutation]
  );

  const addMember = useCallback(
    (member) =>
      runMutation(() =>
        communityService.addCommunityMember({
          name: String(member.name || '').trim(),
          email: String(member.email || '').trim(),
          department: String(member.department || '').trim() || null,
          academicYear: String(member.year || '').trim() || null,
          memberRole: String(member.role || 'Member').trim(),
          responsibility: String(member.responsibility || '').trim() || null,
          memberStatus: toBackendStatus(member.status || 'Active'),
        })
      ),
    [runMutation]
  );

  const updateMember = useCallback(
    (memberId, updates) =>
      runMutation(() =>
        communityService.updateCommunityMember(memberId, {
          memberRole: updates.role,
          responsibility: updates.responsibility,
          memberStatus: updates.status ? toBackendStatus(updates.status) : undefined,
        })
      ),
    [runMutation]
  );

  const removeMember = useCallback(
    (member) => runMutation(() => communityService.removeCommunityMember(member.id)),
    [runMutation]
  );

  const approveJoinRequest = useCallback(
    (request, assignedRole = 'Member') =>
      runMutation(() =>
        communityService.approveMembershipRequest(request.id, assignedRole)
      ),
    [runMutation]
  );

  const declineJoinRequest = useCallback(
    (request) =>
      runMutation(() => communityService.rejectMembershipRequest(request.id)),
    [runMutation]
  );

  const saveAnnouncement = useCallback(
    (payload, editingId = null) =>
      runMutation(() =>
        communityService.saveCommunityAnnouncement(editingId, {
          title: String(payload.title || '').trim(),
          content: String(payload.content || '').trim(),
          audience: payload.audience || 'All Members',
          status: toBackendStatus(payload.status || 'Published'),
          scheduledFor:
            toBackendStatus(payload.status) === 'SCHEDULED'
              ? toInstant(payload.scheduledFor)
              : null,
          pinned: Boolean(payload.pinned),
        })
      ),
    [runMutation]
  );

  const deleteAnnouncement = useCallback(
    (announcement) =>
      runMutation(() => communityService.deleteCommunityAnnouncement(announcement.id)),
    [runMutation]
  );

  const saveEvent = useCallback(
    (payload, editingId = null) =>
      runMutation(() =>
        communityService.saveCommunityEvent(editingId, {
          title: String(payload.title || '').trim(),
          eventDate: payload.date,
          eventTime: payload.time || null,
          venue: String(payload.venue || '').trim(),
          capacity: Math.max(1, Number(payload.capacity) || 1),
          description: String(payload.description || '').trim() || null,
          status: toBackendStatus(payload.status || 'Upcoming'),
        })
      ),
    [runMutation]
  );

  const addEventRegistration = useCallback(
    (eventId, _eventTitle, registrant) =>
      runMutation(() =>
        communityService.addCommunityEventRegistration(eventId, {
          memberName: String(registrant.memberName || '').trim(),
          memberEmail: String(registrant.email || '').trim(),
        })
      ),
    [runMutation]
  );

  const updateRegistrationStatus = useCallback(
    (eventId, _eventTitle, registrationId, _memberName, status) =>
      runMutation(() =>
        communityService.updateCommunityEventRegistration(eventId, registrationId, {
          attendanceStatus: toBackendStatus(status),
        })
      ),
    [runMutation]
  );

  const deleteEvent = useCallback(
    (event) => runMutation(() => communityService.deleteCommunityEvent(event.id)),
    [runMutation]
  );

  const saveTask = useCallback(
    (payload, editingId = null) => {
      const assigneeName = String(payload.assignee || '').trim() || 'Unassigned';
      const assignee = dashboardState.members.find((member) => member.name === assigneeName);
      return runMutation(() =>
        communityService.saveCommunityTask(editingId, {
          title: String(payload.title || '').trim(),
          assigneeName,
          assigneeUserId: assignee?.studentId || null,
          priority: toBackendStatus(payload.priority || 'Medium'),
          deadline: payload.deadline || null,
          status: toBackendStatus(payload.status || 'Pending'),
          notes: String(payload.notes || '').trim() || null,
        })
      );
    },
    [dashboardState.members, runMutation]
  );

  const updateTaskStatus = useCallback(
    (task, status) =>
      runMutation(() =>
        communityService.updateCommunityTaskStatus(task.id, toBackendStatus(status))
      ),
    [runMutation]
  );

  const deleteTask = useCallback(
    (task) => runMutation(() => communityService.deleteCommunityTask(task.id)),
    [runMutation]
  );

  const addDiscussion = useCallback(
    (payload) =>
      runMutation(() =>
        communityService.createCommunityDiscussion({
          discussionType: toBackendStatus(payload.type || 'Query'),
          subject: String(payload.subject || '').trim(),
          message: String(payload.message || '').trim(),
        })
      ),
    [runMutation]
  );

  const updateDiscussion = useCallback(
    (item, updates) =>
      runMutation(() =>
        communityService.updateCommunityDiscussion(item.id, {
          status: updates.status ? toBackendStatus(updates.status) : undefined,
          reply: updates.reply,
        })
      ),
    [runMutation]
  );

  const addResource = useCallback(
    (resource) =>
      runMutation(() =>
        communityService.addCommunityResource({
          title: String(resource.title || '').trim(),
          category: resource.category || 'Document',
          fileName: resource.fileName || null,
          fileSizeLabel: resource.fileSize || null,
          externalUrl: String(resource.url || '').trim() || null,
          description: String(resource.description || '').trim() || null,
        })
      ),
    [runMutation]
  );

  const deleteResource = useCallback(
    (resource) => runMutation(() => communityService.deleteCommunityResource(resource.id)),
    [runMutation]
  );

  const saveMeeting = useCallback(
    (payload, editingId = null) => {
      const agenda = Array.isArray(payload.agenda)
        ? payload.agenda
        : String(payload.agendaText || '').split('\n').map((item) => item.trim()).filter(Boolean);
      const decisions = Array.isArray(payload.decisions)
        ? payload.decisions
        : String(payload.decisionsText || '').split('\n').map((item) => item.trim()).filter(Boolean);
      return runMutation(() =>
        communityService.saveCommunityMeeting(editingId, {
          title: String(payload.title || '').trim(),
          meetingDate: payload.date,
          meetingTime: payload.time || null,
          location: String(payload.location || '').trim(),
          status: toBackendStatus(payload.status || 'Scheduled'),
          attendeesCount: Math.max(0, Number(payload.attendeesCount) || 0),
          agenda,
          minutes: String(payload.minutes || '').trim() || null,
          decisions,
        })
      );
    },
    [runMutation]
  );

  const deleteMeeting = useCallback(
    (meeting) => runMutation(() => communityService.deleteCommunityMeeting(meeting.id)),
    [runMutation]
  );

  return {
    dashboardState,
    isLoading,
    error,
    retry,
    refreshDashboard,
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
  };
}
