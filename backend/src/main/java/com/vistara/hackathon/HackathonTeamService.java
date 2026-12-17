package com.vistara.hackathon;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ConflictException;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.connection.UserConnectionRepository;
import com.vistara.hackathon.dto.HackathonTeamDtos;
import com.vistara.notification.NotificationService;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class HackathonTeamService {

    private static final String TEAM_REQUEST_NOTIFICATION = "HACKATHON_JOIN_REQUEST";
    private static final String REQUEST_ACCEPTED_NOTIFICATION = "HACKATHON_JOIN_ACCEPTED";
    private static final String REQUEST_REJECTED_NOTIFICATION = "HACKATHON_JOIN_REJECTED";
    private static final String TEAM_FULL_NOTIFICATION = "HACKATHON_TEAM_FULL";
    private static final String TEAM_CLOSED_NOTIFICATION = "HACKATHON_TEAM_CLOSED";

    private final HackathonTeamPostRepository teamPostRepository;
    private final HackathonJoinRequestRepository joinRequestRepository;
    private final AppUserRepository appUserRepository;
    private final UserConnectionRepository userConnectionRepository;
    private final NotificationService notificationService;
    private final Clock hackathonClock;

    @Transactional(readOnly = true)
    public Page<HackathonTeamDtos.TeamPostResponse> listDiscoverable(
            UUID viewerId,
            int page,
            int size,
            String search,
            String skill
    ) {
        AppUser viewer = requireStudent(viewerId);
        Pageable pageable = PageRequest.of(Math.max(page, 0), clampPageSize(size));
        Page<HackathonTeamPost> posts = teamPostRepository.findDiscoverable(
                viewer.getId(),
                hackathonClock.instant(),
                normalizeFilter(search),
                normalizeFilter(skill),
                pageable
        );
        return posts.map(post -> toPostResponse(post, viewer.getId()));
    }

    @Transactional
    public Page<HackathonTeamDtos.TeamPostResponse> listMyPosts(UUID creatorId, int page, int size) {
        requireStudent(creatorId);
        Pageable pageable = PageRequest.of(Math.max(page, 0), clampPageSize(size));
        Page<HackathonTeamPost> posts = teamPostRepository.findAllByCreatorIdOrderByCreatedAtDesc(
                creatorId,
                pageable
        );
        return posts.map(post -> toPostResponse(post, creatorId));
    }

    @Transactional(readOnly = true)
    public Page<HackathonTeamDtos.JoinRequestResponse> listMyRequests(UUID applicantId, int page, int size) {
        requireStudent(applicantId);
        Pageable pageable = PageRequest.of(Math.max(page, 0), clampPageSize(size));
        Page<HackathonJoinRequest> requests =
                joinRequestRepository.findAllByApplicantIdOrderByCreatedAtDesc(applicantId, pageable);
        Instant now = hackathonClock.instant();
        return requests.map(request -> HackathonTeamDtos.JoinRequestResponse.from(
                request,
                effectiveStatus(request.getTeamPost(), now)
        ));
    }

    @Transactional
    public HackathonTeamDtos.TeamPostResponse getTeamPost(UUID teamPostId, UUID viewerId) {
        AppUser viewer = requireStudent(viewerId);
        HackathonTeamPost post = teamPostRepository.findById(teamPostId)
                .orElseThrow(() -> new ResourceNotFoundException("Hackathon team post not found."));
        Instant now = hackathonClock.instant();
        HackathonTeamPostStatus status = effectiveStatus(post, now);
        boolean creator = post.getCreator().getId().equals(viewer.getId());
        boolean acceptedMember = creator || joinRequestRepository.existsByTeamPostIdAndApplicantIdAndStatus(
                teamPostId, viewer.getId(), HackathonJoinRequestStatus.ACCEPTED
        );
        boolean participant = acceptedMember || joinRequestRepository.existsByTeamPostIdAndApplicantIdAndStatus(
                teamPostId, viewer.getId(), HackathonJoinRequestStatus.PENDING
        ) || joinRequestRepository.existsByTeamPostIdAndApplicantIdAndStatus(
                teamPostId, viewer.getId(), HackathonJoinRequestStatus.REJECTED
        );
        if ((!hasEligibleCreator(post) && !acceptedMember)
                || (!participant && (status != HackathonTeamPostStatus.OPEN || !canView(post, viewer.getId())))) {
            throw new ResourceNotFoundException("Hackathon team post not found.");
        }
        return toPostResponse(post, viewer.getId());
    }

    @Transactional
    public HackathonTeamDtos.TeamPostResponse createTeamPost(
            UUID creatorId,
            HackathonTeamDtos.CreateTeamPostRequest request
    ) {
        AppUser creator = requireStudent(creatorId);
        Instant now = hackathonClock.instant();

        HackathonTeamPost post = new HackathonTeamPost();
        post.setCreator(creator);
        post.setHackathonName(request.hackathonName().trim());
        post.setDescription(request.description().trim());
        post.setRequiredSkills(normalizeSkills(request.requiredSkills()));
        post.setCapacity(HackathonTeamPost.TEAM_CAPACITY);
        post.setVisibility(request.visibility());
        post.setStatus(HackathonTeamPostStatus.OPEN);
        post.setValidityDays((short) request.validityDays());
        post.setCreatedAt(now);
        post.setUpdatedAt(now);
        post.setExpiresAt(now.plus(Duration.ofDays(request.validityDays())));
        HackathonTeamPost saved = teamPostRepository.save(post);
        return toPostResponse(saved, creatorId);
    }

    @Transactional
    public HackathonTeamDtos.JoinRequestResponse submitJoinRequest(
            UUID teamPostId,
            UUID applicantId,
            HackathonTeamDtos.CreateJoinRequest request
    ) {
        AppUser applicant = requireStudent(applicantId);
        HackathonTeamPost post = teamPostRepository.findByIdForUpdate(teamPostId)
                .orElseThrow(() -> new ResourceNotFoundException("Hackathon team post not found."));
        Instant now = hackathonClock.instant();
        HackathonTeamPostStatus status = effectiveStatus(post, now);

        if (!canView(post, applicantId)) {
            throw new ResourceNotFoundException("Hackathon team post not found.");
        }
        if (post.getCreator().getId().equals(applicantId)) {
            throw new BadRequestException("You cannot request to join your own team.");
        }
        if (status != HackathonTeamPostStatus.OPEN || !post.getExpiresAt().isAfter(now)) {
            throw new ConflictException("This team is no longer accepting join requests.");
        }

        long acceptedCount = joinRequestRepository.countByTeamPostIdAndStatus(
                teamPostId,
                HackathonJoinRequestStatus.ACCEPTED
        );
        if (1 + acceptedCount >= post.getCapacity()) {
            post.setStatus(HackathonTeamPostStatus.FULL);
            throw new ConflictException("This team has reached its capacity.");
        }
        if (joinRequestRepository.existsByTeamPostIdAndApplicantIdAndStatus(
                teamPostId, applicantId, HackathonJoinRequestStatus.ACCEPTED
        )) {
            throw new ConflictException("You are already a member of this team.");
        }
        if (joinRequestRepository.existsByTeamPostIdAndApplicantIdAndStatus(
                teamPostId, applicantId, HackathonJoinRequestStatus.PENDING
        )) {
            throw new ConflictException("You already have a pending request for this team.");
        }

        HackathonJoinRequest joinRequest = new HackathonJoinRequest();
        joinRequest.setTeamPost(post);
        joinRequest.setApplicant(applicant);
        joinRequest.setJoiningMessage(trimToNull(request.joiningMessage()));
        joinRequest.setStatus(HackathonJoinRequestStatus.PENDING);
        joinRequest.setCreatedAt(now);

        HackathonJoinRequest saved;
        try {
            saved = joinRequestRepository.saveAndFlush(joinRequest);
        } catch (DataIntegrityViolationException ex) {
            throw new ConflictException("A pending request or membership already exists for this team.");
        }

        notificationService.notifyUser(
                post.getCreator().getId(),
                TEAM_REQUEST_NOTIFICATION,
                "New request to join your team",
                applicant.getFullName() + " requested to join your team for " + post.getHackathonName() + ".",
                applicantId,
                null,
                teamTarget(post.getId(), true)
        );
        return HackathonTeamDtos.JoinRequestResponse.from(saved, post.getStatus());
    }

    @Transactional(readOnly = true)
    public List<HackathonTeamDtos.JoinRequestResponse> listPostRequests(UUID teamPostId, UUID creatorId) {
        requireStudent(creatorId);
        HackathonTeamPost post = teamPostRepository.findById(teamPostId)
                .orElseThrow(() -> new ResourceNotFoundException("Hackathon team post not found."));
        if (!post.getCreator().getId().equals(creatorId)) {
            throw new ForbiddenException("Only the team creator can view incoming join requests.");
        }
        HackathonTeamPostStatus status = effectiveStatus(post, hackathonClock.instant());
        return joinRequestRepository.findAllByTeamPostIdOrderByCreatedAtAsc(teamPostId)
                .stream()
                .map(request -> HackathonTeamDtos.JoinRequestResponse.from(request, status))
                .toList();
    }

    @Transactional(noRollbackFor = ConflictException.class)
    public HackathonTeamDtos.JoinRequestResponse reviewJoinRequest(
            UUID requestId,
            UUID reviewerId,
            HackathonJoinRequestStatus nextStatus
    ) {
        AppUser reviewer = requireStudent(reviewerId);
        if (nextStatus == null || nextStatus == HackathonJoinRequestStatus.PENDING) {
            throw new BadRequestException("Request status must be ACCEPTED or REJECTED.");
        }

        UUID teamPostId = joinRequestRepository.findTeamPostIdById(requestId)
                .orElseThrow(() -> new ResourceNotFoundException("Hackathon join request not found."));
        HackathonTeamPost post = teamPostRepository.findByIdForUpdate(teamPostId)
                .orElseThrow(() -> new ResourceNotFoundException("Hackathon team post not found."));
        if (!post.getCreator().getId().equals(reviewerId)) {
            throw new ForbiddenException("Only the team creator can review join requests.");
        }

        HackathonJoinRequest joinRequest = joinRequestRepository.findById(requestId)
                .orElseThrow(() -> new ResourceNotFoundException("Hackathon join request not found."));
        if (joinRequest.getStatus() != HackathonJoinRequestStatus.PENDING) {
            throw new ConflictException("This join request has already been reviewed.");
        }

        Instant now = hackathonClock.instant();
        HackathonTeamPostStatus postStatus = effectiveStatus(post, now);
        if (postStatus != HackathonTeamPostStatus.OPEN || !post.getExpiresAt().isAfter(now)) {
            throw new ConflictException("This team is no longer accepting request decisions.");
        }

        if (nextStatus == HackathonJoinRequestStatus.ACCEPTED) {
            long acceptedCount = joinRequestRepository.countByTeamPostIdAndStatus(
                    teamPostId,
                    HackathonJoinRequestStatus.ACCEPTED
            );
            if (1 + acceptedCount >= post.getCapacity()) {
                post.setStatus(HackathonTeamPostStatus.FULL);
                throw new ConflictException("This team has reached its capacity.");
            }
        }

        joinRequest.setStatus(nextStatus);
        joinRequest.setReviewedAt(now);
        joinRequest.setReviewer(reviewer);
        HackathonJoinRequest saved = joinRequestRepository.saveAndFlush(joinRequest);

        if (nextStatus == HackathonJoinRequestStatus.ACCEPTED) {
            long currentMemberCount = 1 + joinRequestRepository.countByTeamPostIdAndStatus(
                    teamPostId,
                    HackathonJoinRequestStatus.ACCEPTED
            );
            if (currentMemberCount == post.getCapacity()) {
                post.setStatus(HackathonTeamPostStatus.FULL);
                teamPostRepository.save(post);
                rejectPendingRequests(post, reviewer, now, TEAM_FULL_NOTIFICATION,
                        "The team for " + post.getHackathonName()
                                + " became full before your request could be accepted.");
            }
        }

        String notificationType = nextStatus == HackathonJoinRequestStatus.ACCEPTED
                ? REQUEST_ACCEPTED_NOTIFICATION
                : REQUEST_REJECTED_NOTIFICATION;
        String decision = nextStatus.name().toLowerCase(Locale.ROOT);
        notificationService.notifyUser(
                saved.getApplicant().getId(),
                notificationType,
                "Team join request " + decision,
                "Your request to join the team for " + post.getHackathonName() + " was " + decision + ".",
                reviewerId,
                null,
                teamTarget(post.getId(), false)
        );
        return HackathonTeamDtos.JoinRequestResponse.from(saved, post.getStatus());
    }

    @Transactional(noRollbackFor = ConflictException.class)
    public HackathonTeamDtos.TeamPostResponse closeTeamPost(UUID teamPostId, UUID creatorId) {
        requireStudent(creatorId);
        HackathonTeamPost post = teamPostRepository.findByIdForUpdate(teamPostId)
                .orElseThrow(() -> new ResourceNotFoundException("Hackathon team post not found."));
        if (!post.getCreator().getId().equals(creatorId)) {
            throw new ForbiddenException("Only the team creator can close this post.");
        }

        Instant now = hackathonClock.instant();
        HackathonTeamPostStatus status = effectiveStatus(post, now);
        if (status != HackathonTeamPostStatus.OPEN || !post.getExpiresAt().isAfter(now)) {
            throw new ConflictException("Only an open, unexpired team post can be closed.");
        }

        post.setStatus(HackathonTeamPostStatus.CLOSED);
        teamPostRepository.save(post);
        rejectPendingRequests(post, post.getCreator(), now, TEAM_CLOSED_NOTIFICATION,
                "The team post for " + post.getHackathonName()
                        + " was closed before your request could be accepted.");
        return toPostResponse(post, creatorId);
    }

    @Transactional
    public int expireDueTeamPosts() {
        Instant now = hackathonClock.instant();
        List<HackathonTeamPost> posts =
                teamPostRepository.findAllByStatusAndExpiresAtLessThanEqualOrderByExpiresAtAsc(
                        HackathonTeamPostStatus.OPEN,
                        now
                );
        posts.forEach(post -> post.setStatus(HackathonTeamPostStatus.EXPIRED));
        teamPostRepository.saveAll(posts);
        return posts.size();
    }

    private void rejectPendingRequests(
            HackathonTeamPost post,
            AppUser reviewer,
            Instant reviewedAt,
            String notificationType,
            String message
    ) {
        List<HackathonJoinRequest> pending = joinRequestRepository.findAllByTeamPostIdAndStatusOrderByCreatedAtAsc(
                post.getId(),
                HackathonJoinRequestStatus.PENDING
        );
        if (pending.isEmpty()) {
            return;
        }
        pending.forEach(request -> {
            request.setStatus(HackathonJoinRequestStatus.REJECTED);
            request.setReviewedAt(reviewedAt);
            request.setReviewer(reviewer);
        });
        joinRequestRepository.saveAllAndFlush(pending);
        String title = notificationType.equals(TEAM_FULL_NOTIFICATION)
                ? "Hackathon team became full"
                : "Hackathon team post closed";
        String targetUrl = teamTarget(post.getId(), false);
        if (pending.size() == 1) {
            notificationService.notifyUser(
                    pending.get(0).getApplicant().getId(),
                    notificationType,
                    title,
                    message,
                    reviewer.getId(),
                    null,
                    targetUrl
            );
        } else {
            List<UUID> recipientIds = pending.stream()
                    .map(request -> request.getApplicant().getId())
                    .toList();
            notificationService.notifyUsersBatch(
                    recipientIds,
                    notificationType,
                    title,
                    message,
                    reviewer.getId(),
                    null,
                    targetUrl
            );
        }
    }

    private HackathonTeamDtos.TeamPostResponse toPostResponse(HackathonTeamPost post, UUID viewerId) {
        Instant now = hackathonClock.instant();
        HackathonTeamPostStatus status = effectiveStatus(post, now);
        List<HackathonJoinRequest> accepted = joinRequestRepository.findAllByTeamPostIdAndStatusOrderByCreatedAtAsc(
                post.getId(),
                HackathonJoinRequestStatus.ACCEPTED
        );
        long currentMemberCount = 1L + accepted.size();
        List<HackathonTeamDtos.TeamMemberResponse> roster = new ArrayList<>();
        roster.add(HackathonTeamDtos.TeamMemberResponse.from(post.getCreator(), true));
        accepted.stream()
                .map(request -> HackathonTeamDtos.TeamMemberResponse.from(request.getApplicant(), false))
                .forEach(roster::add);

        HackathonJoinRequest ownRequest = viewerId == null ? null
                : joinRequestRepository.findAllByTeamPostIdOrderByCreatedAtAsc(post.getId())
                        .stream()
                        .filter(request -> request.getApplicant().getId().equals(viewerId))
                        .reduce((first, second) -> second)
                        .orElse(null);
        return new HackathonTeamDtos.TeamPostResponse(
                post.getId(),
                post.getHackathonName(),
                post.getDescription(),
                List.copyOf(post.getRequiredSkills()),
                HackathonTeamPost.TEAM_CAPACITY,
                post.getVisibility(),
                status,
                post.getValidityDays(),
                post.getExpiresAt(),
                post.getCreatedAt(),
                post.getUpdatedAt(),
                (int) currentMemberCount,
                (int) Math.max(0, HackathonTeamPost.TEAM_CAPACITY - currentMemberCount),
                HackathonTeamDtos.StudentSummary.from(post.getCreator()),
                List.copyOf(roster),
                ownRequest == null ? null : ownRequest.getId(),
                ownRequest == null ? null : ownRequest.getStatus()
        );
    }

    private HackathonTeamPostStatus effectiveStatus(HackathonTeamPost post, Instant now) {
        if (post.getStatus() == HackathonTeamPostStatus.OPEN && !post.getExpiresAt().isAfter(now)) {
            return HackathonTeamPostStatus.EXPIRED;
        }
        return post.getStatus();
    }

    private boolean canView(HackathonTeamPost post, UUID viewerId) {
        return hasEligibleCreator(post) && (post.getVisibility() == HackathonTeamVisibility.PUBLIC
                || post.getCreator().getId().equals(viewerId)
                || (post.getVisibility() == HackathonTeamVisibility.CONNECTIONS_ONLY
                && userConnectionRepository.areUsersConnected(viewerId, post.getCreator().getId())));
    }

    private boolean hasEligibleCreator(HackathonTeamPost post) {
        return post.getCreator().isActiveAndNotDeleted();
    }

    private AppUser requireStudent(UUID userId) {
        AppUser user = appUserRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("Student account not found."));
        if (user.getRole() != UserRole.STUDENT) {
            throw new ForbiddenException("Only Student accounts can access Hackathon team matching.");
        }
        if (user.getAccountStatus() != AccountStatus.ACTIVE || user.getDeletedAt() != null) {
            throw new ForbiddenException("This account cannot access Hackathon team matching.");
        }
        return user;
    }

    private List<String> normalizeSkills(List<String> skills) {
        if (skills == null || skills.isEmpty()) {
            throw new BadRequestException("At least one required skill must be specified.");
        }
        Map<String, String> normalized = new LinkedHashMap<>();
        for (String skill : skills) {
            if (!StringUtils.hasText(skill)) {
                continue;
            }
            String trimmed = skill.trim();
            normalized.putIfAbsent(trimmed.toLowerCase(Locale.ROOT), trimmed);
        }
        if (normalized.isEmpty() || normalized.size() > 20) {
            throw new BadRequestException("Provide between 1 and 20 required skills.");
        }
        return List.copyOf(normalized.values());
    }

    private String normalizeFilter(String value) {
        return StringUtils.hasText(value) ? value.trim() : null;
    }

    private String trimToNull(String value) {
        return StringUtils.hasText(value) ? value.trim() : null;
    }

    private String teamTarget(UUID teamPostId, boolean reviewRequests) {
        return "/hackathons?teamPostId=" + teamPostId + (reviewRequests ? "&requests=1" : "");
    }

    private int clampPageSize(int size) {
        return size <= 0 ? 20 : Math.min(size, 100);
    }
}
