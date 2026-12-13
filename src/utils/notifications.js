import { createInitialCommunityDashboardState } from '../data/communityDashboardSeed';

export const NOTIFICATION_TYPE_META = {
  connection_request: {
    label: 'Connection Request',
    filterGroup: 'connections',
    icon: '🤝',
  },
  connection_accepted: {
    label: 'Connection Accepted',
    filterGroup: 'connections',
    icon: '✅',
  },
  message: {
    label: 'New Message',
    filterGroup: 'messages',
    icon: '💬',
  },
  engagement: {
    label: 'Post & Project Activity',
    filterGroup: 'activity',
    icon: '❤️',
  },
  project_interaction: {
    label: 'Project Collaboration',
    filterGroup: 'activity',
    icon: '🚀',
  },
  hackathon_event: {
    label: 'Hackathon & Event',
    filterGroup: 'events',
    icon: '🏆',
  },
  announcement: {
    label: 'Campus Announcement',
    filterGroup: 'announcements',
    icon: '📢',
  },
  opportunity: {
    label: 'Opportunity',
    filterGroup: 'opportunities',
    icon: '💼',
  },
  community_join_request: {
    label: 'Join Request',
    filterGroup: 'connections',
    icon: '🙋',
  },
  community_event: {
    label: 'Community Event',
    filterGroup: 'events',
    icon: '📅',
  },
  community_feedback: {
    label: 'Discussion & Feedback',
    filterGroup: 'activity',
    icon: '💬',
  },
  community_task: {
    label: 'Community Task',
    filterGroup: 'activity',
    icon: '✅',
  },
  community_update: {
    label: 'Community Update',
    filterGroup: 'announcements',
    icon: '📢',
  },
};

export function createNotificationRecord({
  id,
  type = 'announcement',
  title,
  description,
  timestamp,
  actorId = '',
  actorName = 'Vistara Campus',
  actorRole = '',
  actorAvatar = '',
  communityId = '',
  targetUrl = '/',
  read = false,
}) {
  return {
    id: id || `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    title: String(title || 'Notification').trim(),
    description: String(description || '').trim(),
    timestamp: timestamp || new Date().toISOString().slice(0, 16).replace('T', ' '),
    actorId,
    actorName,
    actorRole,
    actorAvatar,
    communityId,
    targetUrl,
    read: Boolean(read),
  };
}

/**
 * Dynamically seeds a user's initial inbox from real existing Vistara records
 * (messages, connections, projects, alumni posts, community updates, and hackathons)
 * while respecting role-based route permissions.
 */
export function buildInitialNotificationsForUser(
  user,
  {
    alumni = [],
    students = [],
    alumniPosts = [],
    projects = [],
    hackathons = [],
    communityUpdates = [],
    peersByUser = {},
    messagesByThread = {},
  }
) {
  if (!user?.id || user.role === 'admin') return [];

  const allMembers = [
    ...alumni.map((a) => ({ ...a, memberKind: 'alumni' })),
    ...students.map((s) => ({ ...s, memberKind: 'student' })),
  ];
  const findMember = (id, name) =>
    allMembers.find((m) => (id && m.id === id) || (name && m.name === name));

  if (user.role === 'community') {
    const communityItems = [];
    const seed = createInitialCommunityDashboardState(user);

    (seed.joinRequests || []).forEach((req, idx) => {
      const requester = findMember(req.studentId, req.name);
      communityItems.push(
        createNotificationRecord({
          id: `init-com-${user.id}-jreq-${req.id}`,
          type: 'community_join_request',
          title: `Join request: ${req.name}`,
          description: `${req.name} requested to join ${user.name}. ${req.message || ''}`.trim(),
          timestamp: req.requestedAt || '2026-12-11',
          actorId: requester?.id || req.studentId || '',
          actorName: req.name,
          actorRole: `${req.year} · ${req.department}`,
          actorAvatar: requester?.avatar || '',
          communityId: user.id,
          targetUrl: '/profile?section=members',
          read: idx > 0,
        })
      );
    });

    (seed.events || [])
      .filter((ev) => ev.status === 'Upcoming')
      .slice(0, 2)
      .forEach((ev, idx) => {
        communityItems.push(
          createNotificationRecord({
            id: `init-com-${user.id}-evt-${ev.id}`,
            type: 'community_event',
            title: `Upcoming Event: ${ev.title}`,
            description: `${ev.date} at ${ev.time} · ${(ev.registrations || []).length}/${ev.capacity} registered (${ev.venue})`,
            timestamp: '2026-12-11',
            actorName: user.name,
            actorRole: 'Events Management',
            communityId: user.id,
            targetUrl: '/profile?section=events',
            read: idx > 0,
          })
        );
      });

    (seed.discussions || [])
      .filter((d) => d.status !== 'Resolved')
      .slice(0, 2)
      .forEach((disc) => {
        const author = findMember('', disc.author);
        communityItems.push(
          createNotificationRecord({
            id: `init-com-${user.id}-disc-${disc.id}`,
            type: 'community_feedback',
            title: `New ${disc.type}: ${disc.subject}`,
            description: disc.message,
            timestamp: disc.createdAt || '2026-12-10',
            actorId: author?.id || '',
            actorName: disc.author,
            actorRole: disc.authorRole,
            actorAvatar: author?.avatar || '',
            communityId: user.id,
            targetUrl: '/profile?section=discussions',
            read: false,
          })
        );
      });

    (seed.tasks || [])
      .filter((t) => t.status !== 'Completed')
      .slice(0, 1)
      .forEach((task) => {
        communityItems.push(
          createNotificationRecord({
            id: `init-com-${user.id}-task-${task.id}`,
            type: 'community_task',
            title: `Task Due Soon: ${task.title}`,
            description: `Assigned to ${task.assignee} · Deadline ${task.deadline} (${task.status})`,
            timestamp: '2026-12-10',
            actorName: task.assignee,
            actorRole: 'Community Task',
            communityId: user.id,
            targetUrl: '/profile?section=tasks',
            read: true,
          })
        );
      });

    (communityUpdates || [])
      .filter((upd) => upd.communityId === user.id || upd.communityName === user.name)
      .forEach((upd) => {
        communityItems.push(
          createNotificationRecord({
            id: `init-com-${user.id}-upd-${upd.id}`,
            type: 'community_update',
            title: `Community Update: ${upd.title}`,
            description: upd.content,
            timestamp: upd.createdAt || '2026-12-08',
            actorName: upd.author,
            actorRole: upd.authorRole,
            communityId: user.id,
            targetUrl: '/profile?section=announcements',
            read: true,
          })
        );
      });

    return communityItems.sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
  }

  const isAlumni = user.role === 'alumni';
  const items = [];

  // 1. Existing incoming connection requests / connected peers
  const userPeers = peersByUser[user.id] || {};
  Object.entries(userPeers).forEach(([peerId, status]) => {
    const peer = findMember(peerId);
    if (!peer) return;
    const peerUrl = peer.memberKind === 'alumni' ? `/alumni/${peer.id}` : `/students/${peer.id}`;
    if (status === 'incoming') {
      items.push(
        createNotificationRecord({
          id: `init-req-${user.id}-${peer.id}`,
          type: 'connection_request',
          title: 'New connection request',
          description: `${peer.name} wants to connect with you on Vistara.`,
          timestamp: '2026-12-03',
          actorId: peer.id,
          actorName: peer.name,
          actorRole: peer.memberKind === 'alumni' ? `${peer.role} at ${peer.company}` : `${peer.year} Student`,
          actorAvatar: peer.avatar || '',
          targetUrl: peerUrl,
          read: false,
        })
      );
    } else if (status === 'connected') {
      items.push(
        createNotificationRecord({
          id: `init-conn-${user.id}-${peer.id}`,
          type: 'connection_accepted',
          title: 'Connection active',
          description: `You and ${peer.name} are connected on Vistara.`,
          timestamp: peer.updatedAt || '2026-11-28',
          actorId: peer.id,
          actorName: peer.name,
          actorRole: peer.memberKind === 'alumni' ? `${peer.role} at ${peer.company}` : `${peer.year} Student`,
          actorAvatar: peer.avatar || '',
          targetUrl: peerUrl,
          read: true,
        })
      );
    }
  });

  // 2. Latest incoming direct message from existing threads
  Object.entries(messagesByThread || {}).forEach(([threadKey, msgs]) => {
    if (!threadKey.split('__').includes(user.id) || !Array.isArray(msgs) || msgs.length === 0) return;
    const incomingMsgs = msgs.filter((m) => m.senderId !== user.id);
    if (incomingMsgs.length === 0) return;
    const latest = incomingMsgs[incomingMsgs.length - 1];
    const sender = findMember(latest.senderId, latest.senderName);
    items.push(
      createNotificationRecord({
        id: `init-msg-${latest.id}`,
        type: 'message',
        title: `New message from ${latest.senderName}`,
        description: latest.text,
        timestamp: latest.createdAt,
        actorId: latest.senderId,
        actorName: latest.senderName,
        actorRole: sender ? (sender.company ? `${sender.role} at ${sender.company}` : sender.year) : latest.senderRole,
        actorAvatar: sender?.avatar || '',
        targetUrl: `/messages?to=${latest.senderId}`,
        read: false,
      })
    );
  });

  // 3. Project interactions, likes, and showcase updates for both students and alumni
  let showcaseSeeded = 0;
  projects.forEach((proj) => {
    const isOwner = proj.ownerId === user.id;
    const isAlumniSupporter =
      isAlumni && Array.isArray(proj.alumniSupport) && proj.alumniSupport.some((s) => s.id === user.id);
    const owner = findMember(proj.ownerId);

    if (isOwner && Array.isArray(proj.alumniSupport) && proj.alumniSupport.length > 0) {
      proj.alumniSupport.forEach((sup) => {
        const alumniMember = findMember(sup.id, sup.name);
        items.push(
          createNotificationRecord({
            id: `init-proj-sup-${proj.id}-${sup.id || sup.name}`,
            type: 'project_interaction',
            title: `${sup.roleType} ${sup.name}`,
            description: `${sup.name} joined your project "${proj.title}" (${sup.roleType}).`,
            timestamp: sup.joinedAt || proj.updatedAt,
            actorId: sup.id || '',
            actorName: sup.name,
            actorRole: sup.company ? `${sup.jobRole || 'Alumni'} at ${sup.company}` : 'Alumni Mentor',
            actorAvatar: alumniMember?.avatar || '',
            targetUrl: `/projects/${proj.id}`,
            read: false,
          })
        );
      });
    } else if (isOwner && Number(proj.likesCount || 0) > 0) {
      items.push(
        createNotificationRecord({
          id: `init-proj-likes-${proj.id}`,
          type: 'engagement',
          title: `Likes on ${proj.title}`,
          description: `${proj.likesCount} campus members liked your project "${proj.title}".`,
          timestamp: proj.updatedAt,
          actorName: 'Campus Showcase',
          actorRole: proj.domain,
          targetUrl: `/projects/${proj.id}`,
          read: false,
        })
      );
    } else if (isAlumniSupporter) {
      items.push(
        createNotificationRecord({
          id: `init-proj-alm-${proj.id}`,
          type: 'project_interaction',
          title: `Mentoring "${proj.title}"`,
          description: `You are listed as a mentor on ${owner ? owner.name : 'a student team'}'s ${proj.domain} project.`,
          timestamp: proj.updatedAt,
          actorId: proj.ownerId || '',
          actorName: owner?.name || 'Student Team',
          actorRole: owner?.department || proj.domain,
          actorAvatar: owner?.avatar || '',
          targetUrl: `/projects/${proj.id}`,
          read: false,
        })
      );
    } else if (showcaseSeeded < 2) {
      showcaseSeeded += 1;
      items.push(
        createNotificationRecord({
          id: `init-proj-showcase-${proj.id}`,
          type: 'project_interaction',
          title: isAlumni
            ? `Student Project Seeking Feedback: ${proj.title}`
            : `Featured Project: ${proj.title}`,
          description: isAlumni
            ? `${owner ? owner.name : 'A student team'} shared "${proj.title}" (${proj.domain}) — ${proj.summary}`
            : `${owner ? owner.name : 'A student team'} updated "${proj.title}" in ${proj.domain}.`,
          timestamp: showcaseSeeded === 1 ? '2026-12-03' : '2026-12-01',
          actorId: proj.ownerId || '',
          actorName: owner?.name || 'Campus Project Team',
          actorRole: owner?.department || proj.domain,
          actorAvatar: owner?.avatar || '',
          targetUrl: `/projects/${proj.id}`,
          read: showcaseSeeded > 1,
        })
      );
    }
  });

  // 4. Alumni posts -> Opportunity / Announcement & post engagement
  alumniPosts.forEach((post) => {
    const authorMember = findMember(post.authorId, post.author);
    const isAuthor = post.authorId === user.id;
    if (isAuthor && Array.isArray(post.comments) && post.comments.length > 0) {
      const lastCmt = post.comments[post.comments.length - 1];
      if (lastCmt.authorId !== user.id) {
        items.push(
          createNotificationRecord({
            id: `init-cmt-${lastCmt.id}`,
            type: 'engagement',
            title: `New comment on "${post.title}"`,
            description: `${lastCmt.author}: ${lastCmt.text}`,
            timestamp: lastCmt.createdAt || post.createdAt,
            actorId: lastCmt.authorId || '',
            actorName: lastCmt.author,
            actorRole: lastCmt.authorRole || 'Student',
            actorAvatar: lastCmt.authorAvatar || '',
            targetUrl: '/',
            read: false,
          })
        );
      }
    } else if (!isAuthor) {
      const tagsLower = (Array.isArray(post.tags) ? post.tags : []).map((t) => t.toLowerCase());
      const isOpportunity =
        tagsLower.some((t) => t.includes('intern') || t.includes('job') || t.includes('referral')) ||
        (post.category || '').toLowerCase().includes('hiring');
      items.push(
        createNotificationRecord({
          id: `init-apost-${post.id}`,
          type: isOpportunity ? 'opportunity' : 'announcement',
          title: isOpportunity ? `Opportunity: ${post.title}` : `Announcement: ${post.title}`,
          description: post.content,
          timestamp: post.createdAt,
          actorId: post.authorId || '',
          actorName: post.author,
          actorRole: post.authorRole || 'Alumni Mentor',
          actorAvatar: authorMember?.avatar || '',
          targetUrl: '/',
          read: !isOpportunity,
        })
      );
    }
  });

  // 5. Student-only campus hackathons and community announcements
  if (!isAlumni) {
    if (hackathons.length > 0) {
      const hack = hackathons[0];
      items.push(
        createNotificationRecord({
          id: `init-hack-${hack.id}`,
          type: 'hackathon_event',
          title: `Upcoming Hackathon: ${hack.title}`,
          description: `${hack.date} · ${hack.mode} (${hack.prizePool})`,
          timestamp: '2026-12-02',
          actorName: 'BIET Innovation Hub',
          actorRole: 'Campus Events',
          targetUrl: `/hackathons/${hack.id}`,
          read: false,
        })
      );
    }

    if (communityUpdates.length > 0) {
      const upd = communityUpdates[0];
      items.push(
        createNotificationRecord({
          id: `init-cupd-${upd.id}`,
          type: 'announcement',
          title: `${upd.communityName}: ${upd.title}`,
          description: upd.content,
          timestamp: upd.createdAt,
          actorName: upd.author,
          actorRole: upd.authorRole,
          targetUrl: `/communities/${upd.communityId}`,
          read: true,
        })
      );
    }
  }

  return items.sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
}
