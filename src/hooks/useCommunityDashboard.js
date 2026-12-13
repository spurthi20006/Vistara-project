import { useCallback, useMemo } from 'react';
import { useLocalStorage } from './useLocalStorage';
import { createInitialCommunityDashboardState } from '../data/communityDashboardSeed';

function formatNowTimestamp() {
  const now = new Date();
  const datePart = now.toISOString().slice(0, 10);
  const timePart = now.toTimeString().slice(0, 5);
  return `${datePart} ${timePart}`;
}

export function useCommunityDashboard(communityUser, actorUser = null) {
  const communityId = communityUser?.id || 'default-community';
  const actingIdentity = actorUser || communityUser;
  const actorName = actingIdentity?.name || 'Community Admin';

  const [stateByCommunity, setStateByCommunity] = useLocalStorage(
    'vistara-community-dashboard-v1',
    {}
  );

  const dashboardState = useMemo(() => {
    const fallback = createInitialCommunityDashboardState(communityUser);
    const existing = stateByCommunity?.[communityId];
    if (existing && typeof existing === 'object') {
      return {
        ...fallback,
        ...existing,
        joinRequests: Array.isArray(existing.joinRequests)
          ? existing.joinRequests
          : fallback.joinRequests,
      };
    }
    return fallback;
  }, [stateByCommunity, communityId, communityUser]);

  const mutateState = useCallback(
    (updater, logEntry) => {
      setStateByCommunity((prev) => {
        const safePrev = prev && typeof prev === 'object' ? prev : {};
        const fallback = createInitialCommunityDashboardState(communityUser);
        const existing = safePrev[communityId];
        const base =
          existing && typeof existing === 'object'
            ? {
                ...fallback,
                ...existing,
                joinRequests: Array.isArray(existing.joinRequests)
                  ? existing.joinRequests
                  : fallback.joinRequests,
              }
            : fallback;
        const nextState = updater(base);
        const nextLog = logEntry
          ? [
              {
                id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                timestamp: formatNowTimestamp(),
                actor: actorName,
                actorId: actingIdentity?.id || '',
                actorRole: actingIdentity?.role || 'community',
                ...logEntry,
              },
              ...(nextState.activityLog || []),
            ]
          : nextState.activityLog || [];

        return {
          ...safePrev,
          [communityId]: {
            ...nextState,
            activityLog: nextLog,
          },
        };
      });
    },
    [setStateByCommunity, communityId, communityUser, actorName, actingIdentity?.id, actingIdentity?.role]
  );

  // 2. Member Management
  const addMember = useCallback(
    (member) => {
      const created = {
        id: `mem-${Date.now()}`,
        name: member.name.trim(),
        email: member.email.trim(),
        department: member.department.trim() || 'Computer Science & Engineering',
        year: member.year.trim() || '2nd Year B.E',
        role: member.role.trim() || 'Member',
        responsibility: member.responsibility.trim() || 'General community participation',
        status: member.status || 'Active',
        joinedAt: new Date().toISOString().slice(0, 10),
        engagementScore: member.status === 'Inactive' ? 40 : 78,
      };
      mutateState(
        (curr) => ({ ...curr, members: [created, ...curr.members] }),
        {
          category: 'Member',
          action: 'Added member',
          detail: `Added ${created.name} as ${created.role}`,
        }
      );
      return created;
    },
    [mutateState]
  );

  const updateMember = useCallback(
    (memberId, updates) => {
      mutateState(
        (curr) => ({
          ...curr,
          members: curr.members.map((m) => (m.id === memberId ? { ...m, ...updates } : m)),
        }),
        {
          category: 'Member',
          action: 'Updated member role/details',
          detail: `Updated ${updates.name || 'member'} (${updates.role || 'Role updated'})`,
        }
      );
    },
    [mutateState]
  );

  const removeMember = useCallback(
    (member) => {
      mutateState(
        (curr) => ({
          ...curr,
          members: curr.members.filter((m) => m.id !== member.id),
        }),
        {
          category: 'Member',
          action: 'Removed member',
          detail: `Removed ${member.name} (${member.role}) from roster`,
        }
      );
    },
    [mutateState]
  );

  const approveJoinRequest = useCallback(
    (request, assignedRole = 'Member') => {
      mutateState(
        (curr) => {
          const alreadyMember = (curr.members || []).some(
            (m) =>
              m.email?.toLowerCase() === request.email?.toLowerCase() ||
              (request.studentId && m.studentId === request.studentId)
          );
          const nextMembers = alreadyMember
            ? curr.members
            : [
                {
                  id: `mem-${Date.now()}`,
                  studentId: request.studentId || '',
                  name: request.name,
                  email: request.email,
                  department: request.department || 'Computer Science & Engineering',
                  year: request.year || '2nd Year B.E',
                  role: assignedRole || 'Member',
                  responsibility: 'Community participation & upcoming workshops',
                  status: 'Active',
                  joinedAt: new Date().toISOString().slice(0, 10),
                  engagementScore: 75,
                },
                ...(curr.members || []),
              ];
          return {
            ...curr,
            members: nextMembers,
            joinRequests: (curr.joinRequests || []).filter((r) => r.id !== request.id),
          };
        },
        {
          category: 'Member',
          action: 'Approved join request',
          detail: `Approved ${request.name} as ${assignedRole || 'Member'}`,
        }
      );
    },
    [mutateState]
  );

  const declineJoinRequest = useCallback(
    (request) => {
      mutateState(
        (curr) => ({
          ...curr,
          joinRequests: (curr.joinRequests || []).filter((r) => r.id !== request.id),
        }),
        {
          category: 'Member',
          action: 'Declined join request',
          detail: `Declined join request from ${request.name}`,
        }
      );
    },
    [mutateState]
  );

  // 3. Announcements
  const saveAnnouncement = useCallback(
    (payload, editingId = null) => {
      const clean = {
        title: payload.title.trim(),
        content: payload.content.trim(),
        audience: payload.audience || 'All Members',
        status: payload.status || 'Published',
        scheduledFor: payload.scheduledFor || '',
        pinned: Boolean(payload.pinned),
      };

      if (editingId) {
        mutateState(
          (curr) => ({
            ...curr,
            announcements: curr.announcements.map((a) =>
              a.id === editingId ? { ...a, ...clean } : a
            ),
          }),
          {
            category: 'Announcement',
            action: `Updated announcement (${clean.status})`,
            detail: `Edited "${clean.title}"`,
          }
        );
        return editingId;
      }

      const created = {
        id: `ann-${Date.now()}`,
        ...clean,
        createdAt: new Date().toISOString().slice(0, 10),
        views: clean.status === 'Published' ? 1 : 0,
      };
      mutateState(
        (curr) => ({ ...curr, announcements: [created, ...curr.announcements] }),
        {
          category: 'Announcement',
          action:
            clean.status === 'Scheduled'
              ? 'Scheduled announcement'
              : clean.status === 'Draft'
              ? 'Saved draft announcement'
              : 'Published announcement',
          detail: `"${created.title}" (${created.audience})`,
        }
      );
      return created;
    },
    [mutateState]
  );

  const deleteAnnouncement = useCallback(
    (ann) => {
      mutateState(
        (curr) => ({
          ...curr,
          announcements: curr.announcements.filter((a) => a.id !== ann.id),
        }),
        {
          category: 'Announcement',
          action: 'Deleted announcement',
          detail: `Removed "${ann.title}"`,
        }
      );
    },
    [mutateState]
  );

  // 4. Events Management
  const saveEvent = useCallback(
    (payload, editingId = null) => {
      const clean = {
        title: payload.title.trim(),
        date: payload.date,
        time: payload.time || '17:00',
        venue: payload.venue.trim(),
        capacity: Math.max(1, Number(payload.capacity) || 50),
        description: payload.description.trim(),
        status: payload.status || 'Upcoming',
      };

      if (editingId) {
        mutateState(
          (curr) => ({
            ...curr,
            events: curr.events.map((ev) => (ev.id === editingId ? { ...ev, ...clean } : ev)),
          }),
          {
            category: 'Event',
            action: 'Updated event',
            detail: `Updated "${clean.title}" (${clean.date})`,
          }
        );
        return;
      }

      const created = {
        id: `evt-${Date.now()}`,
        ...clean,
        registrations: [],
      };
      mutateState(
        (curr) => ({ ...curr, events: [created, ...curr.events] }),
        {
          category: 'Event',
          action: 'Created event',
          detail: `Scheduled "${created.title}" on ${created.date} at ${created.venue}`,
        }
      );
    },
    [mutateState]
  );

  const addEventRegistration = useCallback(
    (eventId, eventTitle, registrant) => {
      const entry = {
        id: `reg-${Date.now()}`,
        memberName: registrant.memberName.trim(),
        email: registrant.email.trim(),
        status: 'Registered',
      };
      mutateState(
        (curr) => ({
          ...curr,
          events: curr.events.map((ev) =>
            ev.id === eventId
              ? { ...ev, registrations: [entry, ...(ev.registrations || [])] }
              : ev
          ),
        }),
        {
          category: 'Event',
          action: 'Added event registration',
          detail: `Registered ${entry.memberName} for "${eventTitle}"`,
        }
      );
    },
    [mutateState]
  );

  const updateRegistrationStatus = useCallback(
    (eventId, eventTitle, regId, memberName, status) => {
      mutateState(
        (curr) => ({
          ...curr,
          events: curr.events.map((ev) =>
            ev.id === eventId
              ? {
                  ...ev,
                  registrations: (ev.registrations || []).map((r) =>
                    r.id === regId ? { ...r, status } : r
                  ),
                }
              : ev
          ),
        }),
        {
          category: 'Event',
          action: 'Updated event attendance',
          detail: `Marked ${memberName} as ${status} for "${eventTitle}"`,
        }
      );
    },
    [mutateState]
  );

  const deleteEvent = useCallback(
    (ev) => {
      mutateState(
        (curr) => ({
          ...curr,
          events: curr.events.filter((item) => item.id !== ev.id),
        }),
        {
          category: 'Event',
          action: 'Removed event',
          detail: `Deleted "${ev.title}"`,
        }
      );
    },
    [mutateState]
  );

  // 5. Task Management
  const saveTask = useCallback(
    (payload, editingId = null) => {
      const clean = {
        title: payload.title.trim(),
        assignee: payload.assignee.trim() || 'Unassigned',
        priority: payload.priority || 'Medium',
        deadline: payload.deadline,
        status: payload.status || 'Pending',
        notes: (payload.notes || '').trim(),
      };
      if (editingId) {
        mutateState(
          (curr) => ({
            ...curr,
            tasks: curr.tasks.map((t) => (t.id === editingId ? { ...t, ...clean } : t)),
          }),
          {
            category: 'Task',
            action: 'Updated task',
            detail: `Updated "${clean.title}" (${clean.status})`,
          }
        );
        return;
      }
      const created = { id: `task-${Date.now()}`, ...clean };
      mutateState(
        (curr) => ({ ...curr, tasks: [created, ...curr.tasks] }),
        {
          category: 'Task',
          action: 'Created task',
          detail: `Assigned "${created.title}" to ${created.assignee} (Due ${created.deadline})`,
        }
      );
    },
    [mutateState]
  );

  const updateTaskStatus = useCallback(
    (task, status) => {
      mutateState(
        (curr) => ({
          ...curr,
          tasks: curr.tasks.map((t) => (t.id === task.id ? { ...t, status } : t)),
        }),
        {
          category: 'Task',
          action: 'Updated task progress',
          detail: `Changed "${task.title}" status to ${status}`,
        }
      );
    },
    [mutateState]
  );

  const deleteTask = useCallback(
    (task) => {
      mutateState(
        (curr) => ({
          ...curr,
          tasks: curr.tasks.filter((t) => t.id !== task.id),
        }),
        {
          category: 'Task',
          action: 'Deleted task',
          detail: `Removed "${task.title}"`,
        }
      );
    },
    [mutateState]
  );

  // 6. Discussions & Feedback
  const addDiscussion = useCallback(
    (payload) => {
      const created = {
        id: `disc-${Date.now()}`,
        author: payload.author.trim() || actorName,
        authorRole: payload.authorRole.trim() || 'Community Member',
        type: payload.type || 'Query',
        subject: payload.subject.trim(),
        message: payload.message.trim(),
        status: 'Open',
        createdAt: new Date().toISOString().slice(0, 10),
        reply: '',
      };
      mutateState(
        (curr) => ({ ...curr, discussions: [created, ...curr.discussions] }),
        {
          category: 'Discussion',
          action: `Logged ${created.type.toLowerCase()}`,
          detail: `"${created.subject}" from ${created.author}`,
        }
      );
    },
    [mutateState, actorName]
  );

  const updateDiscussion = useCallback(
    (item, updates) => {
      mutateState(
        (curr) => ({
          ...curr,
          discussions: curr.discussions.map((d) =>
            d.id === item.id ? { ...d, ...updates } : d
          ),
        }),
        {
          category: 'Discussion',
          action: updates.status ? `Marked discussion ${updates.status}` : 'Replied to discussion',
          detail: `Updated "${item.subject}"`,
        }
      );
    },
    [mutateState]
  );

  // 7. Resources Management
  const addResource = useCallback(
    (payload) => {
      const created = {
        id: `res-${Date.now()}`,
        title: payload.title.trim(),
        category: payload.category || 'Document',
        fileName: payload.fileName || 'resource-link',
        fileSize: payload.fileSize || 'External Link',
        url: payload.url.trim(),
        uploadedBy: actorName,
        uploadedAt: new Date().toISOString().slice(0, 10),
        description: (payload.description || '').trim(),
      };
      mutateState(
        (curr) => ({ ...curr, resources: [created, ...curr.resources] }),
        {
          category: 'Resource',
          action: 'Uploaded resource',
          detail: `Added "${created.title}" (${created.category})`,
        }
      );
    },
    [mutateState, actorName]
  );

  const deleteResource = useCallback(
    (res) => {
      mutateState(
        (curr) => ({
          ...curr,
          resources: curr.resources.filter((r) => r.id !== res.id),
        }),
        {
          category: 'Resource',
          action: 'Removed resource',
          detail: `Deleted "${res.title}"`,
        }
      );
    },
    [mutateState]
  );

  // 8. Meeting Management
  const saveMeeting = useCallback(
    (payload, editingId = null) => {
      const agendaItems = Array.isArray(payload.agenda)
        ? payload.agenda
        : String(payload.agendaText || '')
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);
      const decisionsList = Array.isArray(payload.decisions)
        ? payload.decisions
        : String(payload.decisionsText || '')
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);

      const clean = {
        title: payload.title.trim(),
        date: payload.date,
        time: payload.time || '17:00',
        location: payload.location.trim(),
        status: payload.status || 'Scheduled',
        attendeesCount: Math.max(1, Number(payload.attendeesCount) || 5),
        agenda: agendaItems,
        minutes: (payload.minutes || '').trim(),
        decisions: decisionsList,
      };

      if (editingId) {
        mutateState(
          (curr) => ({
            ...curr,
            meetings: curr.meetings.map((m) => (m.id === editingId ? { ...m, ...clean } : m)),
          }),
          {
            category: 'Meeting',
            action: 'Updated meeting minutes & decisions',
            detail: `Updated "${clean.title}" (${clean.status})`,
          }
        );
        return;
      }

      const created = { id: `mtg-${Date.now()}`, ...clean };
      mutateState(
        (curr) => ({ ...curr, meetings: [created, ...curr.meetings] }),
        {
          category: 'Meeting',
          action: 'Scheduled meeting',
          detail: `Scheduled "${created.title}" on ${created.date} at ${created.location}`,
        }
      );
    },
    [mutateState]
  );

  const deleteMeeting = useCallback(
    (mtg) => {
      mutateState(
        (curr) => ({
          ...curr,
          meetings: curr.meetings.filter((m) => m.id !== mtg.id),
        }),
        {
          category: 'Meeting',
          action: 'Cancelled meeting',
          detail: `Removed "${mtg.title}"`,
        }
      );
    },
    [mutateState]
  );

  return {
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
  };
}
