package com.vistara.community;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ConflictException;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.community.dto.ApplyMembershipRequest;
import com.vistara.community.dto.CommunityDashboardDtos;
import com.vistara.community.dto.CommunityDetailResponse;
import com.vistara.community.dto.CommunityMembershipDto;
import com.vistara.community.dto.CommunitySummaryResponse;
import com.vistara.notification.NotificationService;
import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.security.VistaraUserPrincipal;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Student-facing Community discovery, detail view, and membership application lifecycle.
 */
@Service
@RequiredArgsConstructor
public class CommunityDiscoveryService {

    private final CommunityRepository communityRepository;
    private final CommunityMembershipRepository membershipRepository;
    private final CommunityEventRepository eventRepository;
    private final CommunityEventRegistrationRepository eventRegistrationRepository;
    private final CommunityInternalAnnouncementRepository announcementRepository;
    private final CommunityDiscussionRepository discussionRepository;
    private final CommunityActivityLogRepository activityLogRepository;
    private final AppUserRepository appUserRepository;
    private final StudentProfileRepository studentProfileRepository;
    private final NotificationService notificationService;

    @Transactional(readOnly = true)
    public Page<CommunitySummaryResponse> listCommunities(
            UUID viewerUserId,
            String search,
            String category,
            String branchCode,
            int page,
            int size
    ) {
        Pageable pageable = PageRequest.of(
                Math.max(page, 0),
                size <= 0 ? 20 : Math.min(size, 100),
                Sort.by(Sort.Direction.DESC, "createdAt")
        );

        Specification<Community> spec = (root, query, cb) -> {
            if (query != null && query.getResultType() != Long.class && query.getResultType() != long.class) {
                root.fetch("branch", JoinType.LEFT);
            }
            List<Predicate> predicates = new ArrayList<>();
            if (StringUtils.hasText(category)) {
                predicates.add(cb.equal(cb.lower(root.get("category")), category.trim().toLowerCase()));
            }
            if (StringUtils.hasText(branchCode)) {
                predicates.add(cb.equal(root.get("branch").get("code"), branchCode.trim()));
            }
            if (StringUtils.hasText(search)) {
                String pattern = "%" + search.trim().toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("name")), pattern),
                        cb.like(cb.lower(root.get("description")), pattern),
                        cb.like(cb.lower(root.get("category")), pattern)
                ));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        return communityRepository.findAll(spec, pageable).map(c -> toSummary(c, viewerUserId));
    }

    @Transactional(readOnly = true)
    public CommunityDetailResponse getCommunityDetail(UUID communityId, VistaraUserPrincipal viewer) {
        Community community = communityRepository.findById(communityId)
                .orElseThrow(() -> new ResourceNotFoundException("Community not found."));

        boolean isCommunityOwner = viewer.role() == UserRole.COMMUNITY
                && community.getAccountUser().getId().equals(viewer.appUserId());

        if (viewer.role() == UserRole.COMMUNITY && !isCommunityOwner) {
            throw new ForbiddenException("Community accounts can only view their own community detail.");
        }

        CommunitySummaryResponse summary = toSummary(community, viewer.appUserId());
        boolean isApprovedMember = "APPROVED".equals(summary.myMembershipStatus());

        List<CommunityDashboardDtos.EventDto> upcomingEvents = eventRepository
                .findAllByCommunityIdAndStatusOrderByEventDateAsc(communityId, CommunityEvent.Status.UPCOMING)
                .stream()
                .map(e -> CommunityDashboardDtos.EventDto.from(e, List.of()))
                .toList();

        List<CommunityDashboardDtos.AnnouncementDto> announcements = (isApprovedMember || isCommunityOwner)
                ? announcementRepository.findAllByCommunityIdAndStatusOrderByPinnedDescCreatedAtDesc(
                        communityId, CommunityInternalAnnouncement.Status.PUBLISHED
                ).stream().map(CommunityDashboardDtos.AnnouncementDto::from).toList()
                : List.of();

        List<CommunityDashboardDtos.DiscussionDto> discussions = (isApprovedMember || isCommunityOwner)
                ? discussionRepository.findAllByCommunityIdOrderByCreatedAtDesc(communityId)
                .stream().map(CommunityDashboardDtos.DiscussionDto::from).toList()
                : List.of();

        return new CommunityDetailResponse(
                summary,
                community.getPurpose(),
                community.getProposedActivities(),
                upcomingEvents,
                announcements,
                discussions
        );
    }

    @Transactional
    public CommunityMembershipDto applyToJoin(UUID communityId, UUID studentUserId, ApplyMembershipRequest request) {
        Community community = communityRepository.findById(communityId)
                .orElseThrow(() -> new ResourceNotFoundException("Community not found."));

        AppUser student = appUserRepository.findById(studentUserId)
                .filter(u -> u.isActiveAndNotDeleted() && u.getRole() == UserRole.STUDENT)
                .orElseThrow(() -> new ResourceNotFoundException("Active student account not found."));

        StudentProfile studentProfile = studentProfileRepository.findWithUserAndBranchByUserId(studentUserId)
                .orElse(null);

        CommunityMembership membership = membershipRepository.findByCommunityIdAndStudentUserId(communityId, studentUserId)
                .orElse(null);

        if (membership != null) {
            if (membership.getApplicationStatus() == MembershipApplicationStatus.APPROVED) {
                throw new ConflictException("You are already a member of this community.");
            }
            if (membership.getApplicationStatus() == MembershipApplicationStatus.PENDING) {
                throw new ConflictException("You already have a pending membership application for this community.");
            }
            // Re-applying after previous REJECTED application
            membership.setApplicationStatus(MembershipApplicationStatus.PENDING);
            membership.setReviewedAt(null);
            membership.setReviewedByUserId(null);
        } else {
            membership = new CommunityMembership();
            membership.setCommunity(community);
            membership.setStudentUser(student);
            membership.setMemberName(student.getFullName());
            membership.setMemberEmail(student.getEmail());
            membership.setDepartment(studentProfile != null ? studentProfile.getBranch().getName() : null);
            membership.setAcademicYear(studentProfile != null ? studentProfile.getAcademicYear() : null);
        }

        membership.setApplicationMessage(
                request != null && StringUtils.hasText(request.message()) ? request.message().trim() : null
        );
        CommunityMembership saved = membershipRepository.save(membership);

        notificationService.notifyUser(
                community.getAccountUser().getId(),
                "COMMUNITY_MEMBERSHIP_REQUEST",
                "New Membership Application",
                student.getFullName() + " applied to join " + community.getName() + ".",
                student.getId(),
                community.getId(),
                "/community/dashboard"
        );

        CommunityActivityLog log = new CommunityActivityLog();
        log.setCommunity(community);
        log.setCategory("Join Request");
        log.setAction("Membership application received");
        log.setDetail(student.getFullName() + " applied to join " + community.getName());
        log.setActorName(student.getFullName());
        log.setActorUserId(student.getId());
        activityLogRepository.save(log);

        return CommunityMembershipDto.from(saved);
    }

    @Transactional
    public void cancelOrLeaveMembership(UUID communityId, UUID studentUserId) {
        CommunityMembership membership = membershipRepository.findByCommunityIdAndStudentUserId(communityId, studentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Membership record not found for this community."));

        if (membership.getApplicationStatus() == MembershipApplicationStatus.REJECTED) {
            throw new BadRequestException("MEMBERSHIP_REJECTED", "Cannot leave or cancel a rejected application.");
        }
        membershipRepository.delete(membership);
    }

    @Transactional
    public CommunityDashboardDtos.DiscussionDto postMemberDiscussion(
            UUID communityId,
            UUID studentUserId,
            CommunityDashboardDtos.CreateDiscussionRequest request
    ) {
        Community community = communityRepository.findById(communityId)
                .orElseThrow(() -> new ResourceNotFoundException("Community not found."));

        CommunityMembership membership = membershipRepository.findByCommunityIdAndStudentUserId(communityId, studentUserId)
                .filter(m -> m.getApplicationStatus() == MembershipApplicationStatus.APPROVED)
                .orElseThrow(() -> new ForbiddenException("Only approved community members can post discussions."));

        CommunityDiscussion discussion = new CommunityDiscussion();
        discussion.setCommunity(community);
        discussion.setAuthorUserId(studentUserId);
        discussion.setAuthorName(membership.getMemberName());
        discussion.setAuthorRoleLabel(membership.getMemberRole());
        discussion.setDiscussionType(
                request.discussionType() != null ? request.discussionType() : CommunityDiscussion.Type.QUERY
        );
        discussion.setSubject(request.subject().trim());
        discussion.setMessage(request.message().trim());
        discussion.setStatus(CommunityDiscussion.Status.OPEN);

        return CommunityDashboardDtos.DiscussionDto.from(discussionRepository.save(discussion));
    }

    @Transactional
    public CommunityDashboardDtos.EventRegistrationDto registerMemberForEvent(
            UUID communityId,
            UUID eventId,
            UUID studentUserId
    ) {
        CommunityMembership membership = membershipRepository.findByCommunityIdAndStudentUserId(communityId, studentUserId)
                .filter(m -> m.getApplicationStatus() == MembershipApplicationStatus.APPROVED)
                .orElseThrow(() -> new ForbiddenException("Only approved community members can register for community events."));

        CommunityEvent event = eventRepository.findByIdAndCommunityId(eventId, communityId)
                .orElseThrow(() -> new ResourceNotFoundException("Community event not found."));

        if (event.getStatus() != CommunityEvent.Status.UPCOMING) {
            throw new BadRequestException("EVENT_NOT_OPEN", "Registrations are only open for upcoming events.");
        }
        if (eventRegistrationRepository.existsByEventIdAndMemberEmailIgnoreCase(eventId, membership.getMemberEmail())) {
            throw new ConflictException("You are already registered for this event.");
        }
        if (eventRegistrationRepository.countByEventId(eventId) >= event.getCapacity()) {
            throw new ConflictException("This event has reached full capacity.");
        }

        CommunityEventRegistration reg = new CommunityEventRegistration();
        reg.setEvent(event);
        reg.setStudentUserId(studentUserId);
        reg.setMemberName(membership.getMemberName());
        reg.setMemberEmail(membership.getMemberEmail());
        reg.setAttendanceStatus(CommunityEventRegistration.AttendanceStatus.REGISTERED);

        return CommunityDashboardDtos.EventRegistrationDto.from(eventRegistrationRepository.save(reg));
    }

    private CommunitySummaryResponse toSummary(Community community, UUID viewerUserId) {
        long approvedMembersCount = membershipRepository.countByCommunityIdAndApplicationStatus(
                community.getId(), MembershipApplicationStatus.APPROVED
        );
        String myStatus = viewerUserId != null
                ? membershipRepository.findByCommunityIdAndStudentUserId(community.getId(), viewerUserId)
                .map(m -> m.getApplicationStatus().name())
                .orElse("NONE")
                : "NONE";
        return CommunitySummaryResponse.from(community, approvedMembersCount, myStatus);
    }
}
