package com.vistara.community;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ConflictException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.community.dto.CommunityDashboardDtos;
import com.vistara.community.dto.CommunityMembershipDto;
import com.vistara.community.dto.CommunitySummaryResponse;
import com.vistara.meta.Branch;
import com.vistara.meta.BranchRepository;
import com.vistara.notification.NotificationService;
import com.vistara.notification.NotificationType;
import com.vistara.security.VistaraUserPrincipal;
import com.vistara.storage.StorageAssetCategory;
import com.vistara.storage.StorageService;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Implements the 10-section Community Dashboard strictly for the authenticated {@code COMMUNITY} account.
 * Every query and mutation scopes records to {@code community.accountUser.id == principal.appUserId()}.
 */
@Service
@RequiredArgsConstructor
public class CommunityDashboardService {

    private final CommunityRepository communityRepository;
    private final CommunityMembershipRepository membershipRepository;
    private final CommunityInternalAnnouncementRepository announcementRepository;
    private final CommunityEventRepository eventRepository;
    private final CommunityEventRegistrationRepository registrationRepository;
    private final CommunityTaskRepository taskRepository;
    private final CommunityDiscussionRepository discussionRepository;
    private final CommunityResourceRepository resourceRepository;
    private final CommunityMeetingRepository meetingRepository;
    private final CommunityActivityLogRepository activityLogRepository;
    private final BranchRepository branchRepository;
    private final AppUserRepository appUserRepository;
    private final NotificationService notificationService;
    private final StorageService storageService;

    @Transactional(readOnly = true)
    public CommunityDashboardDtos.DashboardResponse getDashboard(UUID communityAccountUserId) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        UUID cid = c.getId();

        List<CommunityMembershipDto> members = membershipRepository
                .findAllByCommunityIdAndApplicationStatusOrderByJoinedAtDesc(cid, MembershipApplicationStatus.APPROVED)
                .stream().map(CommunityMembershipDto::from).toList();

        List<CommunityMembershipDto> joinRequests = membershipRepository
                .findAllByCommunityIdAndApplicationStatusOrderByRequestedAtDesc(cid, MembershipApplicationStatus.PENDING)
                .stream().map(CommunityMembershipDto::from).toList();

        List<CommunityDashboardDtos.AnnouncementDto> announcements = announcementRepository
                .findAllByCommunityIdOrderByPinnedDescCreatedAtDesc(cid)
                .stream().map(CommunityDashboardDtos.AnnouncementDto::from).toList();

        List<CommunityDashboardDtos.EventDto> events = eventRepository
                .findAllByCommunityIdOrderByEventDateAsc(cid)
                .stream().map(this::toEventDto).toList();

        List<CommunityDashboardDtos.TaskDto> tasks = taskRepository
                .findAllByCommunityIdOrderByDeadlineAscCreatedAtDesc(cid)
                .stream().map(CommunityDashboardDtos.TaskDto::from).toList();

        List<CommunityDashboardDtos.DiscussionDto> discussions = discussionRepository
                .findAllByCommunityIdOrderByCreatedAtDesc(cid)
                .stream().map(CommunityDashboardDtos.DiscussionDto::from).toList();

        List<CommunityDashboardDtos.ResourceDto> resources = resourceRepository
                .findAllByCommunityIdOrderByUploadedAtDesc(cid)
                .stream().map(CommunityDashboardDtos.ResourceDto::from).toList();

        List<CommunityDashboardDtos.MeetingDto> meetings = meetingRepository
                .findAllByCommunityIdOrderByMeetingDateDesc(cid)
                .stream().map(CommunityDashboardDtos.MeetingDto::from).toList();

        List<CommunityDashboardDtos.ActivityLogDto> activity = activityLogRepository
                .findTop50ByCommunityIdOrderByCreatedAtDesc(cid)
                .stream().map(CommunityDashboardDtos.ActivityLogDto::from).toList();

        CommunityDashboardDtos.DashboardStatsDto stats = new CommunityDashboardDtos.DashboardStatsDto(
                members.size(),
                membershipRepository.countByCommunityIdAndApplicationStatusAndMemberStatus(
                        cid, MembershipApplicationStatus.APPROVED, MemberStatus.ACTIVE
                ),
                joinRequests.size(),
                eventRepository.countByCommunityIdAndStatus(cid, CommunityEvent.Status.UPCOMING),
                taskRepository.countByCommunityIdAndStatus(cid, CommunityTask.Status.PENDING),
                discussionRepository.countByCommunityIdAndStatus(cid, CommunityDiscussion.Status.OPEN)
        );

        CommunitySummaryResponse summary = CommunitySummaryResponse.from(c, members.size(), "OWNER");
        return new CommunityDashboardDtos.DashboardResponse(
                summary, stats, members, joinRequests, announcements, events, tasks, discussions, resources, meetings, activity
        );
    }

    @Transactional
    public CommunitySummaryResponse updateProfile(
            VistaraUserPrincipal principal,
            CommunityDashboardDtos.UpdateCommunityProfileRequest req
    ) {
        Community c = requireOwnedCommunity(principal.appUserId());
        Branch branch = null;
        if (StringUtils.hasText(req.branchCode())) {
            branch = branchRepository.findById(req.branchCode().trim())
                    .orElseThrow(() -> new BadRequestException("INVALID_BRANCH", "Unknown branch code: " + req.branchCode()));
        }

        String oldLogoPath = c.getLogoStoragePath();
        String oldBannerPath = c.getBannerStoragePath();

        ResolvedBranding resolvedLogo = resolveBrandingAsset(
                principal,
                req.logoStoragePath(),
                req.logoUrl(),
                StorageAssetCategory.COMMUNITY_LOGO
        );
        ResolvedBranding resolvedBanner = resolveBrandingAsset(
                principal,
                req.bannerStoragePath(),
                req.bannerUrl(),
                StorageAssetCategory.COMMUNITY_BANNER
        );

        c.setName(req.name().trim());
        c.getAccountUser().setFullName(req.name().trim());
        c.setCategory(req.category().trim());
        c.setBranch(branch);
        c.setLocation(trimToNull(req.location()));
        c.setMeetingSchedule(trimToNull(req.meetingSchedule()));
        c.setDescription(req.description().trim());
        c.setPurpose(trimToNull(req.purpose()));
        c.setProposedActivities(trimToNull(req.proposedActivities()));
        c.setLogoUrl(resolvedLogo.url());
        c.setLogoStoragePath(resolvedLogo.storagePath());
        c.setBannerUrl(resolvedBanner.url());
        c.setBannerStoragePath(resolvedBanner.storagePath());
        c.setTags(sanitizeList(req.tags()));

        Community saved = communityRepository.saveAndFlush(c);

        if (StringUtils.hasText(oldLogoPath)
                && !oldLogoPath.equals(resolvedLogo.storagePath())
                && !communityRepository.existsByLogoStoragePathAndIdNot(oldLogoPath, saved.getId())) {
            storageService.deleteObjectQuietly(false, oldLogoPath);
        }
        if (StringUtils.hasText(oldBannerPath)
                && !oldBannerPath.equals(resolvedBanner.storagePath())
                && !communityRepository.existsByBannerStoragePathAndIdNot(oldBannerPath, saved.getId())) {
            storageService.deleteObjectQuietly(false, oldBannerPath);
        }

        recordActivity(saved, "Profile", "Updated community profile", "Updated details for " + saved.getName());
        long membersCount = membershipRepository.countByCommunityIdAndApplicationStatus(
                saved.getId(), MembershipApplicationStatus.APPROVED
        );
        return CommunitySummaryResponse.from(saved, membersCount, "OWNER");
    }

    private record ResolvedBranding(String url, String storagePath) {
    }

    private ResolvedBranding resolveBrandingAsset(
            VistaraUserPrincipal principal,
            String rawStoragePath,
            String rawUrl,
            StorageAssetCategory category
    ) {
        String storagePath = trimToNull(rawStoragePath);
        if (storagePath != null) {
            String normalizedPath = StorageService.validateOwnedStoragePath(storagePath, principal);
            String expectedPrefix = category.getFolder() + "/";
            if (!normalizedPath.startsWith(expectedPrefix)) {
                throw new BadRequestException(
                        "INVALID_STORAGE_PATH",
                        "Storage path must belong to " + expectedPrefix
                );
            }
            return new ResolvedBranding(storageService.buildPublicUrl(normalizedPath), normalizedPath);
        }
        return new ResolvedBranding(trimToNull(rawUrl), null);
    }

    // --- Membership Applications & Roster ---

    @Transactional(readOnly = true)
    public List<CommunityMembershipDto> listMembershipRequests(
            UUID communityAccountUserId,
            MembershipApplicationStatus status
    ) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        MembershipApplicationStatus targetStatus = status != null ? status : MembershipApplicationStatus.PENDING;
        return membershipRepository
                .findAllByCommunityIdAndApplicationStatusOrderByRequestedAtDesc(c.getId(), targetStatus)
                .stream().map(CommunityMembershipDto::from).toList();
    }

    @Transactional
    public CommunityMembershipDto approveJoinRequest(
            UUID communityAccountUserId,
            UUID membershipId,
            CommunityDashboardDtos.ApproveMembershipRequest req
    ) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityMembership membership = membershipRepository.findByIdAndCommunityId(membershipId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Membership request not found."));

        if (membership.getApplicationStatus() != MembershipApplicationStatus.PENDING) {
            throw new ConflictException("Membership request has already been reviewed.");
        }

        String assignedRole = req != null && StringUtils.hasText(req.memberRole())
                ? req.memberRole().trim()
                : "Member";

        Instant now = Instant.now();
        membership.setApplicationStatus(MembershipApplicationStatus.APPROVED);
        membership.setMemberStatus(MemberStatus.ACTIVE);
        membership.setMemberRole(assignedRole);
        membership.setReviewedAt(now);
        membership.setReviewedByUserId(communityAccountUserId);
        membership.setJoinedAt(now);
        membership.setEngagementScore(75);
        CommunityMembership saved = membershipRepository.save(membership);

        if (saved.getStudentUser() != null) {
            notificationService.notifyUser(
                    saved.getStudentUser().getId(),
                    "COMMUNITY_MEMBERSHIP_APPROVED",
                    "Membership Approved",
                    "Your application to join " + c.getName() + " was approved as " + assignedRole + ".",
                    communityAccountUserId,
                    c.getId(),
                    "/communities/" + c.getId()
            );
        }

        recordActivity(c, "Join Request", "Approved join request", "Approved " + saved.getMemberName() + " as " + assignedRole);
        return CommunityMembershipDto.from(saved);
    }

    @Transactional
    public CommunityMembershipDto rejectJoinRequest(UUID communityAccountUserId, UUID membershipId) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityMembership membership = membershipRepository.findByIdAndCommunityId(membershipId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Membership request not found."));

        if (membership.getApplicationStatus() != MembershipApplicationStatus.PENDING) {
            throw new ConflictException("Membership request has already been reviewed.");
        }

        membership.setApplicationStatus(MembershipApplicationStatus.REJECTED);
        membership.setReviewedAt(Instant.now());
        membership.setReviewedByUserId(communityAccountUserId);
        CommunityMembership saved = membershipRepository.save(membership);

        if (saved.getStudentUser() != null) {
            notificationService.notifyUser(
                    saved.getStudentUser().getId(),
                    "COMMUNITY_MEMBERSHIP_REJECTED",
                    "Membership Application Declined",
                    "Your application to join " + c.getName() + " was declined.",
                    communityAccountUserId,
                    c.getId(),
                    "/communities/" + c.getId()
            );
        }

        recordActivity(c, "Join Request", "Declined join request", "Declined application from " + saved.getMemberName());
        return CommunityMembershipDto.from(saved);
    }

    @Transactional
    public CommunityMembershipDto addMember(
            UUID communityAccountUserId,
            CommunityDashboardDtos.AddMemberRequest req
    ) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        String email = req.email().trim().toLowerCase();
        if (membershipRepository.existsByCommunityIdAndMemberEmailIgnoreCase(c.getId(), email)) {
            throw new ConflictException("A member or application with this email already exists in the community.");
        }

        AppUser linkedStudent = appUserRepository.findByEmailIgnoreCase(email).orElse(null);

        CommunityMembership m = new CommunityMembership();
        m.setCommunity(c);
        m.setStudentUser(linkedStudent);
        m.setMemberName(req.name().trim());
        m.setMemberEmail(email);
        m.setDepartment(trimToNull(req.department()));
        m.setAcademicYear(trimToNull(req.academicYear()));
        m.setMemberRole(StringUtils.hasText(req.memberRole()) ? req.memberRole().trim() : "Member");
        m.setResponsibility(StringUtils.hasText(req.responsibility()) ? req.responsibility().trim() : "General community participation");
        m.setMemberStatus(req.memberStatus() != null ? req.memberStatus() : MemberStatus.ACTIVE);
        m.setApplicationStatus(MembershipApplicationStatus.APPROVED);
        m.setReviewedAt(Instant.now());
        m.setReviewedByUserId(communityAccountUserId);
        m.setJoinedAt(Instant.now());
        m.setEngagementScore(m.getMemberStatus() == MemberStatus.INACTIVE ? 40 : 78);

        CommunityMembership saved = membershipRepository.save(m);
        recordActivity(c, "Member", "Added member", "Added " + saved.getMemberName() + " as " + saved.getMemberRole());
        return CommunityMembershipDto.from(saved);
    }

    @Transactional
    public CommunityMembershipDto updateMember(
            UUID communityAccountUserId,
            UUID memberId,
            CommunityDashboardDtos.UpdateMemberRequest req
    ) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityMembership m = membershipRepository.findByIdAndCommunityId(memberId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Community member not found."));

        if (StringUtils.hasText(req.memberRole())) {
            m.setMemberRole(req.memberRole().trim());
        }
        if (StringUtils.hasText(req.responsibility())) {
            m.setResponsibility(req.responsibility().trim());
        }
        if (req.memberStatus() != null) {
            m.setMemberStatus(req.memberStatus());
        }

        CommunityMembership saved = membershipRepository.save(m);
        recordActivity(c, "Member", "Updated member", "Updated " + saved.getMemberName() + " (" + saved.getMemberRole() + ")");
        return CommunityMembershipDto.from(saved);
    }

    @Transactional
    public void removeMember(UUID communityAccountUserId, UUID memberId) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityMembership m = membershipRepository.findByIdAndCommunityId(memberId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Community member not found."));
        membershipRepository.delete(m);
        recordActivity(c, "Member", "Removed member", "Removed " + m.getMemberName() + " from roster");
    }

    // --- Internal Announcements ---

    @Transactional
    public CommunityDashboardDtos.AnnouncementDto saveAnnouncement(
            UUID communityAccountUserId,
            UUID existingId,
            CommunityDashboardDtos.SaveAnnouncementRequest req
    ) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityInternalAnnouncement a = existingId != null
                ? announcementRepository.findByIdAndCommunityId(existingId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Announcement not found."))
                : new CommunityInternalAnnouncement();
        CommunityInternalAnnouncement.Status previousStatus = existingId != null ? a.getStatus() : null;

        a.setCommunity(c);
        a.setTitle(req.title().trim());
        a.setContent(req.content().trim());
        a.setAudience(StringUtils.hasText(req.audience()) ? req.audience().trim() : "All Members");
        a.setStatus(req.status() != null ? req.status() : CommunityInternalAnnouncement.Status.PUBLISHED);
        a.setScheduledFor(req.scheduledFor());
        a.setPinned(req.pinned());

        CommunityInternalAnnouncement saved = announcementRepository.save(a);
        boolean newlyPublished = saved.getStatus() == CommunityInternalAnnouncement.Status.PUBLISHED
                && (existingId == null || previousStatus != CommunityInternalAnnouncement.Status.PUBLISHED);
        if (newlyPublished) {
            List<UUID> memberIds = membershipRepository.findActiveApprovedStudentUserIdsByCommunityId(c.getId());
            if (!memberIds.isEmpty()) {
                String title = c.getName() + ": " + saved.getTitle();
                if (title.length() > 180) {
                    title = title.substring(0, 177) + "...";
                }
                String desc = saved.getContent().length() > 160
                        ? saved.getContent().substring(0, 157) + "..."
                        : saved.getContent();
                notificationService.notifyUsersBatch(
                        memberIds,
                        NotificationType.OFFICIAL_ANNOUNCEMENT.name(),
                        title,
                        desc,
                        communityAccountUserId,
                        c.getId(),
                        "/communities/" + c.getId()
                );
            }
        }
        recordActivity(c, "Announcement", existingId != null ? "Updated announcement" : "Published announcement", saved.getTitle());
        return CommunityDashboardDtos.AnnouncementDto.from(saved);
    }

    @Transactional
    public void deleteAnnouncement(UUID communityAccountUserId, UUID id) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityInternalAnnouncement a = announcementRepository.findByIdAndCommunityId(id, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Announcement not found."));
        announcementRepository.delete(a);
        recordActivity(c, "Announcement", "Deleted announcement", a.getTitle());
    }

    // --- Events & Registrations ---

    @Transactional
    public CommunityDashboardDtos.EventDto saveEvent(
            UUID communityAccountUserId,
            UUID existingId,
            CommunityDashboardDtos.SaveEventRequest req
    ) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityEvent e = existingId != null
                ? eventRepository.findByIdAndCommunityId(existingId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Event not found."))
                : new CommunityEvent();

        e.setCommunity(c);
        e.setTitle(req.title().trim());
        e.setEventDate(req.eventDate());
        e.setEventTime(StringUtils.hasText(req.eventTime()) ? req.eventTime().trim() : "16:00");
        e.setVenue(req.venue().trim());
        e.setCapacity(req.capacity());
        e.setDescription(trimToNull(req.description()));
        e.setStatus(req.status() != null ? req.status() : CommunityEvent.Status.UPCOMING);

        CommunityEvent saved = eventRepository.save(e);
        recordActivity(c, "Event", existingId != null ? "Updated event" : "Created event", saved.getTitle());
        return toEventDto(saved);
    }

    @Transactional
    public void deleteEvent(UUID communityAccountUserId, UUID eventId) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityEvent e = eventRepository.findByIdAndCommunityId(eventId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Event not found."));
        eventRepository.delete(e);
        recordActivity(c, "Event", "Deleted event", e.getTitle());
    }

    @Transactional
    public CommunityDashboardDtos.EventRegistrationDto addEventRegistration(
            UUID communityAccountUserId,
            UUID eventId,
            CommunityDashboardDtos.AddEventRegistrationRequest req
    ) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityEvent e = eventRepository.findByIdAndCommunityId(eventId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Event not found."));

        String email = req.memberEmail().trim().toLowerCase();
        if (registrationRepository.existsByEventIdAndMemberEmailIgnoreCase(eventId, email)) {
            throw new ConflictException("This attendee is already registered for the event.");
        }
        if (registrationRepository.countByEventId(eventId) >= e.getCapacity()) {
            throw new ConflictException("Event capacity reached.");
        }

        UUID studentId = appUserRepository.findByEmailIgnoreCase(email).map(AppUser::getId).orElse(null);

        CommunityEventRegistration reg = new CommunityEventRegistration();
        reg.setEvent(e);
        reg.setStudentUserId(studentId);
        reg.setMemberName(req.memberName().trim());
        reg.setMemberEmail(email);
        reg.setAttendanceStatus(CommunityEventRegistration.AttendanceStatus.REGISTERED);

        CommunityEventRegistration saved = registrationRepository.save(reg);
        recordActivity(c, "Event", "Added event registration", saved.getMemberName() + " for " + e.getTitle());
        return CommunityDashboardDtos.EventRegistrationDto.from(saved);
    }

    @Transactional
    public CommunityDashboardDtos.EventRegistrationDto updateRegistrationStatus(
            UUID communityAccountUserId,
            UUID eventId,
            UUID registrationId,
            CommunityDashboardDtos.UpdateRegistrationStatusRequest req
    ) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityEvent e = eventRepository.findByIdAndCommunityId(eventId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Event not found."));
        CommunityEventRegistration reg = registrationRepository.findByIdAndEventId(registrationId, e.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Event registration not found."));

        reg.setAttendanceStatus(req.attendanceStatus());
        return CommunityDashboardDtos.EventRegistrationDto.from(registrationRepository.save(reg));
    }

    // --- Tasks ---

    @Transactional
    public CommunityDashboardDtos.TaskDto saveTask(
            UUID communityAccountUserId,
            UUID existingId,
            CommunityDashboardDtos.SaveTaskRequest req
    ) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityTask t = existingId != null
                ? taskRepository.findByIdAndCommunityId(existingId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Task not found."))
                : new CommunityTask();

        t.setCommunity(c);
        t.setTitle(req.title().trim());
        t.setAssigneeName(req.assigneeName().trim());
        t.setAssigneeUserId(req.assigneeUserId());
        t.setPriority(req.priority() != null ? req.priority() : CommunityTask.Priority.MEDIUM);
        t.setDeadline(req.deadline());
        t.setStatus(req.status() != null ? req.status() : CommunityTask.Status.PENDING);
        t.setNotes(trimToNull(req.notes()));

        CommunityTask saved = taskRepository.save(t);
        recordActivity(c, "Task", existingId != null ? "Updated task" : "Assigned task", saved.getTitle());
        return CommunityDashboardDtos.TaskDto.from(saved);
    }

    @Transactional
    public CommunityDashboardDtos.TaskDto updateTaskStatus(
            UUID communityAccountUserId,
            UUID taskId,
            CommunityDashboardDtos.UpdateTaskStatusRequest req
    ) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityTask t = taskRepository.findByIdAndCommunityId(taskId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Task not found."));
        t.setStatus(req.status());
        CommunityTask saved = taskRepository.save(t);
        recordActivity(c, "Task", "Updated task status", saved.getTitle() + " -> " + saved.getStatus());
        return CommunityDashboardDtos.TaskDto.from(saved);
    }

    @Transactional
    public void deleteTask(UUID communityAccountUserId, UUID taskId) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityTask t = taskRepository.findByIdAndCommunityId(taskId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Task not found."));
        taskRepository.delete(t);
        recordActivity(c, "Task", "Deleted task", t.getTitle());
    }

    // --- Discussions ---

    @Transactional
    public CommunityDashboardDtos.DiscussionDto createDiscussion(
            UUID communityAccountUserId,
            CommunityDashboardDtos.CreateDiscussionRequest req
    ) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityDiscussion d = new CommunityDiscussion();
        d.setCommunity(c);
        d.setAuthorUserId(communityAccountUserId);
        d.setAuthorName(c.getName());
        d.setAuthorRoleLabel("Community Lead");
        d.setDiscussionType(req.discussionType() != null ? req.discussionType() : CommunityDiscussion.Type.QUERY);
        d.setSubject(req.subject().trim());
        d.setMessage(req.message().trim());
        d.setStatus(CommunityDiscussion.Status.OPEN);

        CommunityDiscussion saved = discussionRepository.save(d);
        recordActivity(c, "Discussion", "Opened discussion", saved.getSubject());
        return CommunityDashboardDtos.DiscussionDto.from(saved);
    }

    @Transactional
    public CommunityDashboardDtos.DiscussionDto updateDiscussion(
            UUID communityAccountUserId,
            UUID discussionId,
            CommunityDashboardDtos.UpdateDiscussionRequest req
    ) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityDiscussion d = discussionRepository.findByIdAndCommunityId(discussionId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Discussion not found."));
        if (req.status() != null) {
            d.setStatus(req.status());
        }
        if (req.reply() != null) {
            d.setReply(trimToNull(req.reply()));
        }
        CommunityDiscussion saved = discussionRepository.save(d);
        recordActivity(c, "Discussion", "Updated discussion", saved.getSubject() + " (" + saved.getStatus() + ")");
        return CommunityDashboardDtos.DiscussionDto.from(saved);
    }

    // --- Resources ---

    @Transactional
    public CommunityDashboardDtos.ResourceDto addResource(
            UUID communityAccountUserId,
            CommunityDashboardDtos.CreateResourceRequest req
    ) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityResource r = new CommunityResource();
        r.setCommunity(c);
        r.setTitle(req.title().trim());
        r.setCategory(req.category().trim());
        r.setFileName(trimToNull(req.fileName()));
        r.setFileSizeLabel(trimToNull(req.fileSizeLabel()));
        r.setSizeBytes(req.sizeBytes());
        r.setStoragePath(trimToNull(req.storagePath()));
        r.setExternalUrl(trimToNull(req.externalUrl()));
        r.setUploadedByName(c.getName());
        r.setDescription(trimToNull(req.description()));

        CommunityResource saved = resourceRepository.save(r);
        recordActivity(c, "Resource", "Uploaded resource", saved.getTitle());
        return CommunityDashboardDtos.ResourceDto.from(saved);
    }

    @Transactional
    public void deleteResource(UUID communityAccountUserId, UUID resourceId) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityResource r = resourceRepository.findByIdAndCommunityId(resourceId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Resource not found."));
        resourceRepository.delete(r);
        recordActivity(c, "Resource", "Deleted resource", r.getTitle());
    }

    // --- Meetings ---

    @Transactional
    public CommunityDashboardDtos.MeetingDto saveMeeting(
            UUID communityAccountUserId,
            UUID existingId,
            CommunityDashboardDtos.SaveMeetingRequest req
    ) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityMeeting m = existingId != null
                ? meetingRepository.findByIdAndCommunityId(existingId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Meeting not found."))
                : new CommunityMeeting();

        m.setCommunity(c);
        m.setTitle(req.title().trim());
        m.setMeetingDate(req.meetingDate());
        m.setMeetingTime(StringUtils.hasText(req.meetingTime()) ? req.meetingTime().trim() : "17:00");
        m.setLocation(req.location().trim());
        m.setStatus(req.status() != null ? req.status() : CommunityMeeting.Status.SCHEDULED);
        m.setAttendeesCount(req.attendeesCount());
        m.setAgenda(sanitizeList(req.agenda()));
        m.setMinutes(trimToNull(req.minutes()));
        m.setDecisions(sanitizeList(req.decisions()));

        CommunityMeeting saved = meetingRepository.save(m);
        recordActivity(c, "Meeting", existingId != null ? "Updated meeting" : "Scheduled meeting", saved.getTitle());
        return CommunityDashboardDtos.MeetingDto.from(saved);
    }

    @Transactional
    public void deleteMeeting(UUID communityAccountUserId, UUID meetingId) {
        Community c = requireOwnedCommunity(communityAccountUserId);
        CommunityMeeting m = meetingRepository.findByIdAndCommunityId(meetingId, c.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Meeting not found."));
        meetingRepository.delete(m);
        recordActivity(c, "Meeting", "Cancelled meeting", m.getTitle());
    }

    private Community requireOwnedCommunity(UUID communityAccountUserId) {
        return communityRepository.findByAccountUserId(communityAccountUserId)
                .orElseThrow(() -> new ResourceNotFoundException("No community is linked to this Community account."));
    }

    private CommunityDashboardDtos.EventDto toEventDto(CommunityEvent e) {
        List<CommunityDashboardDtos.EventRegistrationDto> regs = registrationRepository
                .findAllByEventIdOrderByCreatedAtAsc(e.getId())
                .stream().map(CommunityDashboardDtos.EventRegistrationDto::from).toList();
        return CommunityDashboardDtos.EventDto.from(e, regs);
    }

    private void recordActivity(Community c, String category, String action, String detail) {
        CommunityActivityLog log = new CommunityActivityLog();
        log.setCommunity(c);
        log.setCategory(category);
        log.setAction(action);
        log.setDetail(detail);
        log.setActorName(c.getName());
        log.setActorUserId(c.getAccountUser().getId());
        activityLogRepository.save(log);
    }

    private static List<String> sanitizeList(List<String> items) {
        if (items == null) {
            return List.of();
        }
        return items.stream().filter(StringUtils::hasText).map(String::trim).distinct().toList();
    }

    private static String trimToNull(String value) {
        return StringUtils.hasText(value) ? value.trim() : null;
    }
}
