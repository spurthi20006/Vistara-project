package com.vistara.phase11;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ConflictException;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.connection.UserConnectionRepository;
import com.vistara.hackathon.HackathonJoinRequest;
import com.vistara.hackathon.HackathonJoinRequestRepository;
import com.vistara.hackathon.HackathonJoinRequestStatus;
import com.vistara.hackathon.HackathonTeamPost;
import com.vistara.hackathon.HackathonTeamPostRepository;
import com.vistara.hackathon.HackathonTeamPostStatus;
import com.vistara.hackathon.HackathonTeamService;
import com.vistara.hackathon.HackathonTeamVisibility;
import com.vistara.hackathon.dto.HackathonTeamDtos;
import com.vistara.notification.NotificationService;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class HackathonTeamServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-15T00:00:00Z");

    @Mock private HackathonTeamPostRepository teamPostRepository;
    @Mock private HackathonJoinRequestRepository joinRequestRepository;
    @Mock private AppUserRepository appUserRepository;
    @Mock private UserConnectionRepository userConnectionRepository;
    @Mock private NotificationService notificationService;
    @Mock private Clock hackathonClock;
    @InjectMocks private HackathonTeamService teamService;

    @BeforeEach
    void setUp() {
        lenient().when(hackathonClock.instant()).thenReturn(NOW);
        lenient().when(joinRequestRepository.findAllByTeamPostIdAndStatusOrderByCreatedAtAsc(
                any(), eq(HackathonJoinRequestStatus.ACCEPTED)
        )).thenReturn(List.of());
        lenient().when(joinRequestRepository.findAllByTeamPostIdOrderByCreatedAtAsc(any())).thenReturn(List.of());
    }

    @Test
    void createTeamPostUsesPrincipalOwnerFixedCapacityAndServerExpiration() {
        UUID creatorId = UUID.randomUUID();
        AppUser creator = activeUser(creatorId, UserRole.STUDENT);
        when(appUserRepository.findById(creatorId)).thenReturn(Optional.of(creator));
        when(teamPostRepository.save(any(HackathonTeamPost.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        HackathonTeamDtos.TeamPostResponse response = teamService.createTeamPost(
                creatorId,
                createRequest(HackathonTeamVisibility.PUBLIC, 3)
        );

        verify(teamPostRepository).save(any(HackathonTeamPost.class));
        assertEquals(creatorId, response.creator().userId());
        assertEquals(4, response.capacity());
        assertEquals(NOW.plusSeconds(3L * 24L * 60L * 60L), response.expiresAt());
        assertEquals(HackathonTeamPostStatus.OPEN, response.status());
        assertEquals(1, response.currentMemberCount());
        assertEquals(3, response.availableCapacity());
    }

    @Test
    void createTeamPostRejectsNonStudent() {
        UUID alumniId = UUID.randomUUID();
        when(appUserRepository.findById(alumniId))
                .thenReturn(Optional.of(activeUser(alumniId, UserRole.ALUMNI)));

        assertThrows(ForbiddenException.class, () ->
                teamService.createTeamPost(alumniId, createRequest(HackathonTeamVisibility.PUBLIC, 7)));
        verify(teamPostRepository, never()).save(any());
    }

    @Test
    void createTeamPostPersistsTrimmedNameAndDescription() {
        UUID creatorId = UUID.randomUUID();
        AppUser creator = activeUser(creatorId, UserRole.STUDENT);
        when(appUserRepository.findById(creatorId)).thenReturn(Optional.of(creator));
        when(teamPostRepository.save(any(HackathonTeamPost.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
        HackathonTeamDtos.CreateTeamPostRequest request = new HackathonTeamDtos.CreateTeamPostRequest(
                "  Campus Buildathon  ",
                "  Building an accessible campus navigation tool.  ",
                List.of("React"),
                HackathonTeamVisibility.PUBLIC,
                7
        );

        HackathonTeamDtos.TeamPostResponse response = teamService.createTeamPost(creatorId, request);

        assertEquals("Campus Buildathon", response.hackathonName());
        assertEquals("Building an accessible campus navigation tool.", response.description());
    }

    @Test
    void aStudentCannotAccessAnUnconnectedConnectionsOnlyPostByGuessingItsId() {
        UUID viewerId = UUID.randomUUID();
        UUID creatorId = UUID.randomUUID();
        UUID postId = UUID.randomUUID();
        HackathonTeamPost post = teamPost(postId, activeUser(creatorId, UserRole.STUDENT),
                HackathonTeamVisibility.CONNECTIONS_ONLY, NOW.plusSeconds(300));
        when(appUserRepository.findById(viewerId))
                .thenReturn(Optional.of(activeUser(viewerId, UserRole.STUDENT)));
        when(teamPostRepository.findById(postId)).thenReturn(Optional.of(post));
        when(userConnectionRepository.areUsersConnected(viewerId, creatorId)).thenReturn(false);

        assertThrows(ResourceNotFoundException.class, () -> teamService.getTeamPost(postId, viewerId));
    }

    @Test
    void suspendedCreatorsPublicPostsAreUnavailableToOrdinaryStudents() {
        UUID viewerId = UUID.randomUUID();
        UUID creatorId = UUID.randomUUID();
        UUID postId = UUID.randomUUID();
        AppUser suspendedCreator = activeUser(creatorId, UserRole.STUDENT);
        suspendedCreator.setAccountStatus(AccountStatus.SUSPENDED);
        HackathonTeamPost post = teamPost(
                postId, suspendedCreator, HackathonTeamVisibility.PUBLIC, NOW.plusSeconds(300)
        );
        when(appUserRepository.findById(viewerId))
                .thenReturn(Optional.of(activeUser(viewerId, UserRole.STUDENT)));
        when(teamPostRepository.findById(postId)).thenReturn(Optional.of(post));
        when(teamPostRepository.findByIdForUpdate(postId)).thenReturn(Optional.of(post));

        assertThrows(ResourceNotFoundException.class, () -> teamService.getTeamPost(postId, viewerId));
        assertThrows(ResourceNotFoundException.class, () -> teamService.submitJoinRequest(
                postId, viewerId, new HackathonTeamDtos.CreateJoinRequest(null)
        ));
        verify(joinRequestRepository, never()).saveAndFlush(any());
        verify(notificationService, never()).notifyUser(any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void softDeletedCreatorsPostsAreUnavailableToOrdinaryStudents() {
        UUID viewerId = UUID.randomUUID();
        UUID creatorId = UUID.randomUUID();
        UUID postId = UUID.randomUUID();
        AppUser deletedCreator = activeUser(creatorId, UserRole.STUDENT);
        deletedCreator.setDeletedAt(NOW.minusSeconds(10));
        HackathonTeamPost post = teamPost(
                postId, deletedCreator, HackathonTeamVisibility.PUBLIC, NOW.plusSeconds(300)
        );
        when(appUserRepository.findById(viewerId))
                .thenReturn(Optional.of(activeUser(viewerId, UserRole.STUDENT)));
        when(teamPostRepository.findById(postId)).thenReturn(Optional.of(post));

        assertThrows(ResourceNotFoundException.class, () -> teamService.getTeamPost(postId, viewerId));
    }

    @Test
    void connectionsOnlyVisibilityDoesNotBypassCreatorEligibility() {
        UUID viewerId = UUID.randomUUID();
        UUID creatorId = UUID.randomUUID();
        UUID postId = UUID.randomUUID();
        AppUser deletedCreator = activeUser(creatorId, UserRole.STUDENT);
        deletedCreator.setDeletedAt(NOW.minusSeconds(10));
        HackathonTeamPost post = teamPost(
                postId, deletedCreator, HackathonTeamVisibility.CONNECTIONS_ONLY, NOW.plusSeconds(300)
        );
        when(appUserRepository.findById(viewerId))
                .thenReturn(Optional.of(activeUser(viewerId, UserRole.STUDENT)));
        when(teamPostRepository.findById(postId)).thenReturn(Optional.of(post));
        when(teamPostRepository.findByIdForUpdate(postId)).thenReturn(Optional.of(post));

        assertThrows(ResourceNotFoundException.class, () -> teamService.getTeamPost(postId, viewerId));
        assertThrows(ResourceNotFoundException.class, () -> teamService.submitJoinRequest(
                postId, viewerId, new HackathonTeamDtos.CreateJoinRequest(null)
        ));
        verify(joinRequestRepository, never()).saveAndFlush(any());
        verify(userConnectionRepository, never()).areUsersConnected(viewerId, creatorId);
    }

    @Test
    void acceptedMembersRetainHistoricalAccessAfterCreatorBecomesIneligible() {
        UUID viewerId = UUID.randomUUID();
        UUID creatorId = UUID.randomUUID();
        UUID postId = UUID.randomUUID();
        AppUser suspendedCreator = activeUser(creatorId, UserRole.STUDENT);
        suspendedCreator.setAccountStatus(AccountStatus.SUSPENDED);
        HackathonTeamPost post = teamPost(
                postId, suspendedCreator, HackathonTeamVisibility.PUBLIC, NOW.plusSeconds(300)
        );
        HackathonJoinRequest accepted = joinRequest(UUID.randomUUID(), post, activeUser(viewerId, UserRole.STUDENT));
        accepted.setStatus(HackathonJoinRequestStatus.ACCEPTED);
        when(appUserRepository.findById(viewerId))
                .thenReturn(Optional.of(activeUser(viewerId, UserRole.STUDENT)));
        when(teamPostRepository.findById(postId)).thenReturn(Optional.of(post));
        when(joinRequestRepository.existsByTeamPostIdAndApplicantIdAndStatus(
                postId, viewerId, HackathonJoinRequestStatus.ACCEPTED
        )).thenReturn(true);
        when(joinRequestRepository.findAllByTeamPostIdAndStatusOrderByCreatedAtAsc(
                postId, HackathonJoinRequestStatus.ACCEPTED
        )).thenReturn(List.of(accepted));
        when(joinRequestRepository.findAllByTeamPostIdOrderByCreatedAtAsc(postId)).thenReturn(List.of(accepted));

        HackathonTeamDtos.TeamPostResponse response = teamService.getTeamPost(postId, viewerId);

        assertEquals(2, response.currentMemberCount());
        assertEquals(viewerId, response.roster().get(1).userId());
    }

    @Test
    void duplicatePendingJoinRequestIsRejectedWithoutSendingNotification() {
        UUID viewerId = UUID.randomUUID();
        UUID creatorId = UUID.randomUUID();
        UUID postId = UUID.randomUUID();
        HackathonTeamPost post = teamPost(postId, activeUser(creatorId, UserRole.STUDENT),
                HackathonTeamVisibility.PUBLIC, NOW.plusSeconds(300));
        when(appUserRepository.findById(viewerId))
                .thenReturn(Optional.of(activeUser(viewerId, UserRole.STUDENT)));
        when(teamPostRepository.findByIdForUpdate(postId)).thenReturn(Optional.of(post));
        when(joinRequestRepository.countByTeamPostIdAndStatus(postId, HackathonJoinRequestStatus.ACCEPTED))
                .thenReturn(0L);
        when(joinRequestRepository.existsByTeamPostIdAndApplicantIdAndStatus(
                postId, viewerId, HackathonJoinRequestStatus.ACCEPTED
        )).thenReturn(false);
        when(joinRequestRepository.existsByTeamPostIdAndApplicantIdAndStatus(
                postId, viewerId, HackathonJoinRequestStatus.PENDING
        )).thenReturn(true);

        assertThrows(ConflictException.class, () -> teamService.submitJoinRequest(
                postId, viewerId, new HackathonTeamDtos.CreateJoinRequest("I can contribute React.")
        ));
        verify(notificationService, never()).notifyUser(any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void selfJoinRequestIsRejected() {
        UUID creatorId = UUID.randomUUID();
        HackathonTeamPost post = teamPost(UUID.randomUUID(), activeUser(creatorId, UserRole.STUDENT),
                HackathonTeamVisibility.PUBLIC, NOW.plusSeconds(300));
        when(appUserRepository.findById(creatorId))
                .thenReturn(Optional.of(activeUser(creatorId, UserRole.STUDENT)));
        when(teamPostRepository.findByIdForUpdate(post.getId())).thenReturn(Optional.of(post));

        assertThrows(BadRequestException.class, () -> teamService.submitJoinRequest(
                post.getId(), creatorId, new HackathonTeamDtos.CreateJoinRequest(null)
        ));
    }

    @Test
    void requestSubmissionPersistsPendingRequestAndNotifiesCreator() {
        UUID creatorId = UUID.randomUUID();
        UUID applicantId = UUID.randomUUID();
        UUID postId = UUID.randomUUID();
        AppUser creator = activeUser(creatorId, UserRole.STUDENT);
        AppUser applicant = activeUser(applicantId, UserRole.STUDENT);
        HackathonTeamPost post = teamPost(postId, creator, HackathonTeamVisibility.PUBLIC, NOW.plusSeconds(300));
        when(appUserRepository.findById(applicantId)).thenReturn(Optional.of(applicant));
        when(teamPostRepository.findByIdForUpdate(postId)).thenReturn(Optional.of(post));
        when(joinRequestRepository.countByTeamPostIdAndStatus(postId, HackathonJoinRequestStatus.ACCEPTED))
                .thenReturn(0L);
        HackathonJoinRequest savedRequest = new HackathonJoinRequest();
        savedRequest.setId(UUID.randomUUID());
        savedRequest.setTeamPost(post);
        savedRequest.setApplicant(applicant);
        savedRequest.setStatus(HackathonJoinRequestStatus.PENDING);
        savedRequest.setCreatedAt(NOW);
        when(joinRequestRepository.saveAndFlush(any(HackathonJoinRequest.class))).thenReturn(savedRequest);

        HackathonTeamDtos.JoinRequestResponse response = teamService.submitJoinRequest(
                postId, applicantId, new HackathonTeamDtos.CreateJoinRequest("I can build the UI.")
        );

        assertEquals(HackathonJoinRequestStatus.PENDING, response.status());
        verify(notificationService).notifyUser(
                eq(creatorId),
                eq("HACKATHON_JOIN_REQUEST"),
                eq("New request to join your team"),
                any(),
                eq(applicantId),
                eq(null),
                eq("/hackathons?teamPostId=" + postId + "&requests=1")
        );
    }

    @Test
    void creatorCanClosePostAndOnlyPendingRequestsAreRejectedAndNotified() {
        UUID ownerId = UUID.randomUUID();
        UUID pendingApplicantId = UUID.randomUUID();
        UUID acceptedApplicantId = UUID.randomUUID();
        UUID rejectedApplicantId = UUID.randomUUID();
        UUID postId = UUID.randomUUID();
        AppUser owner = activeUser(ownerId, UserRole.STUDENT);
        AppUser acceptedApplicant = activeUser(acceptedApplicantId, UserRole.STUDENT);
        AppUser rejectedApplicant = activeUser(rejectedApplicantId, UserRole.STUDENT);
        HackathonTeamPost post = teamPost(
                postId, owner, HackathonTeamVisibility.PUBLIC, NOW.plusSeconds(300)
        );
        HackathonJoinRequest pending = joinRequest(
                UUID.randomUUID(), post, activeUser(pendingApplicantId, UserRole.STUDENT)
        );
        HackathonJoinRequest accepted = joinRequest(UUID.randomUUID(), post, acceptedApplicant);
        accepted.setStatus(HackathonJoinRequestStatus.ACCEPTED);
        accepted.setReviewedAt(NOW.minusSeconds(20));
        accepted.setReviewer(owner);
        HackathonJoinRequest rejected = joinRequest(UUID.randomUUID(), post, rejectedApplicant);
        rejected.setStatus(HackathonJoinRequestStatus.REJECTED);
        rejected.setReviewedAt(NOW.minusSeconds(30));
        AppUser previousReviewer = activeUser(UUID.randomUUID(), UserRole.STUDENT);
        rejected.setReviewer(previousReviewer);

        when(appUserRepository.findById(ownerId)).thenReturn(Optional.of(owner));
        when(teamPostRepository.findByIdForUpdate(postId)).thenReturn(Optional.of(post));
        when(joinRequestRepository.findAllByTeamPostIdAndStatusOrderByCreatedAtAsc(
                postId, HackathonJoinRequestStatus.PENDING
        )).thenReturn(List.of(pending));
        when(joinRequestRepository.saveAllAndFlush(List.of(pending))).thenReturn(List.of(pending));
        when(joinRequestRepository.findAllByTeamPostIdAndStatusOrderByCreatedAtAsc(
                postId, HackathonJoinRequestStatus.ACCEPTED
        )).thenReturn(List.of(accepted));
        when(joinRequestRepository.findAllByTeamPostIdOrderByCreatedAtAsc(postId))
                .thenReturn(List.of(pending, accepted, rejected));
        when(teamPostRepository.save(post)).thenReturn(post);

        teamService.closeTeamPost(postId, ownerId);

        assertEquals(HackathonTeamPostStatus.CLOSED, post.getStatus());
        assertEquals(HackathonJoinRequestStatus.REJECTED, pending.getStatus());
        assertEquals(NOW, pending.getReviewedAt());
        assertEquals(owner, pending.getReviewer());
        assertEquals(HackathonJoinRequestStatus.ACCEPTED, accepted.getStatus());
        assertEquals(NOW.minusSeconds(20), accepted.getReviewedAt());
        assertEquals(owner, accepted.getReviewer());
        assertEquals(HackathonJoinRequestStatus.REJECTED, rejected.getStatus());
        assertEquals(NOW.minusSeconds(30), rejected.getReviewedAt());
        assertEquals(previousReviewer, rejected.getReviewer());
        verify(notificationService).notifyUser(
                eq(pendingApplicantId),
                eq("HACKATHON_TEAM_CLOSED"),
                eq("Hackathon team post closed"),
                any(),
                eq(ownerId),
                eq(null),
                eq("/hackathons?teamPostId=" + postId)
        );
        assertThrows(ConflictException.class, () -> teamService.closeTeamPost(postId, ownerId));
        verify(teamPostRepository, org.mockito.Mockito.times(1)).save(post);
    }

    @Test
    void onlyCreatorCanClosePost() {
        UUID ownerId = UUID.randomUUID();
        UUID callerId = UUID.randomUUID();
        UUID postId = UUID.randomUUID();
        HackathonTeamPost post = teamPost(
                postId, activeUser(ownerId, UserRole.STUDENT), HackathonTeamVisibility.PUBLIC, NOW.plusSeconds(300)
        );
        when(appUserRepository.findById(callerId))
                .thenReturn(Optional.of(activeUser(callerId, UserRole.STUDENT)));
        when(teamPostRepository.findByIdForUpdate(postId)).thenReturn(Optional.of(post));

        assertThrows(ForbiddenException.class, () -> teamService.closeTeamPost(postId, callerId));
        verify(teamPostRepository, never()).save(any());
        verify(notificationService, never()).notifyUser(any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void onlyPostCreatorCanReviewJoinRequests() {
        UUID ownerId = UUID.randomUUID();
        UUID actorId = UUID.randomUUID();
        UUID postId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();
        HackathonTeamPost post = teamPost(postId, activeUser(ownerId, UserRole.STUDENT),
                HackathonTeamVisibility.PUBLIC, NOW.plusSeconds(300));
        when(appUserRepository.findById(actorId))
                .thenReturn(Optional.of(activeUser(actorId, UserRole.STUDENT)));
        when(joinRequestRepository.findTeamPostIdById(requestId)).thenReturn(Optional.of(postId));
        when(teamPostRepository.findByIdForUpdate(postId)).thenReturn(Optional.of(post));

        assertThrows(ForbiddenException.class, () ->
                teamService.reviewJoinRequest(requestId, actorId, HackathonJoinRequestStatus.ACCEPTED));
        verify(joinRequestRepository, never()).saveAndFlush(any());
    }

    @Test
    void reachingCapacityRejectsOtherPendingRequestsAndNotifiesTheirApplicants() {
        UUID ownerId = UUID.randomUUID();
        UUID applicantId = UUID.randomUUID();
        UUID otherApplicantId = UUID.randomUUID();
        UUID postId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();
        AppUser owner = activeUser(ownerId, UserRole.STUDENT);
        AppUser applicant = activeUser(applicantId, UserRole.STUDENT);
        AppUser otherApplicant = activeUser(otherApplicantId, UserRole.STUDENT);
        HackathonTeamPost post = teamPost(postId, owner, HackathonTeamVisibility.PUBLIC, NOW.plusSeconds(300));
        HackathonJoinRequest selected = joinRequest(requestId, post, applicant);
        HackathonJoinRequest remaining = joinRequest(UUID.randomUUID(), post, otherApplicant);

        when(appUserRepository.findById(ownerId)).thenReturn(Optional.of(owner));
        when(joinRequestRepository.findTeamPostIdById(requestId)).thenReturn(Optional.of(postId));
        when(teamPostRepository.findByIdForUpdate(postId)).thenReturn(Optional.of(post));
        when(joinRequestRepository.findById(requestId)).thenReturn(Optional.of(selected));
        when(joinRequestRepository.countByTeamPostIdAndStatus(postId, HackathonJoinRequestStatus.ACCEPTED))
                .thenReturn(2L, 3L);
        when(joinRequestRepository.saveAndFlush(selected)).thenReturn(selected);
        when(joinRequestRepository.findAllByTeamPostIdAndStatusOrderByCreatedAtAsc(
                postId, HackathonJoinRequestStatus.PENDING
        )).thenReturn(List.of(remaining));
        when(joinRequestRepository.saveAllAndFlush(List.of(remaining))).thenReturn(List.of(remaining));

        HackathonTeamDtos.JoinRequestResponse response = teamService.reviewJoinRequest(
                requestId, ownerId, HackathonJoinRequestStatus.ACCEPTED
        );

        assertEquals(HackathonTeamPostStatus.FULL, response.teamStatus());
        assertEquals(HackathonJoinRequestStatus.ACCEPTED, selected.getStatus());
        assertEquals(HackathonJoinRequestStatus.REJECTED, remaining.getStatus());
        verify(notificationService).notifyUser(
                eq(otherApplicantId),
                eq("HACKATHON_TEAM_FULL"),
                eq("Hackathon team became full"),
                any(),
                eq(ownerId),
                eq(null),
                eq("/hackathons?teamPostId=" + postId)
        );
        verify(notificationService).notifyUser(
                eq(applicantId),
                eq("HACKATHON_JOIN_ACCEPTED"),
                any(),
                any(),
                eq(ownerId),
                eq(null),
                eq("/hackathons?teamPostId=" + postId)
        );
    }

    @Test
    void expiredPostsCannotReceiveRequestsAtTheExactBoundary() {
        UUID applicantId = UUID.randomUUID();
        UUID creatorId = UUID.randomUUID();
        UUID postId = UUID.randomUUID();
        HackathonTeamPost post = teamPost(postId, activeUser(creatorId, UserRole.STUDENT),
                HackathonTeamVisibility.PUBLIC, NOW);
        when(appUserRepository.findById(applicantId))
                .thenReturn(Optional.of(activeUser(applicantId, UserRole.STUDENT)));
        when(teamPostRepository.findByIdForUpdate(postId)).thenReturn(Optional.of(post));

        assertThrows(ConflictException.class, () -> teamService.submitJoinRequest(
                postId, applicantId, new HackathonTeamDtos.CreateJoinRequest(null)
        ));
        verify(joinRequestRepository, never()).saveAndFlush(any());
    }

    @Test
    void schedulerTransitionsOnlyDueOpenPostsToExpired() {
        HackathonTeamPost post = teamPost(UUID.randomUUID(), activeUser(UUID.randomUUID(), UserRole.STUDENT),
                HackathonTeamVisibility.PUBLIC, NOW);
        when(teamPostRepository.findAllByStatusAndExpiresAtLessThanEqualOrderByExpiresAtAsc(
                HackathonTeamPostStatus.OPEN, NOW
        )).thenReturn(List.of(post));

        int updated = teamService.expireDueTeamPosts();

        assertEquals(1, updated);
        assertEquals(HackathonTeamPostStatus.EXPIRED, post.getStatus());
        verify(teamPostRepository).saveAll(List.of(post));
    }

    private HackathonTeamDtos.CreateTeamPostRequest createRequest(
            HackathonTeamVisibility visibility,
            int validityDays
    ) {
        return new HackathonTeamDtos.CreateTeamPostRequest(
                "Campus Buildathon",
                "Building an accessible campus navigation tool.",
                List.of("React", "Java"),
                visibility,
                validityDays
        );
    }

    private HackathonTeamPost teamPost(
            UUID id,
            AppUser creator,
            HackathonTeamVisibility visibility,
            Instant expiresAt
    ) {
        HackathonTeamPost post = new HackathonTeamPost();
        post.setId(id);
        post.setCreator(creator);
        post.setHackathonName("Campus Buildathon");
        post.setDescription("Building an accessible campus navigation tool.");
        post.setRequiredSkills(List.of("React", "Java"));
        post.setVisibility(visibility);
        post.setStatus(HackathonTeamPostStatus.OPEN);
        post.setValidityDays((short) 7);
        post.setExpiresAt(expiresAt);
        post.setCreatedAt(NOW.minusSeconds(30));
        post.setUpdatedAt(NOW.minusSeconds(30));
        return post;
    }

    private HackathonJoinRequest joinRequest(UUID id, HackathonTeamPost post, AppUser applicant) {
        HackathonJoinRequest request = new HackathonJoinRequest();
        request.setId(id);
        request.setTeamPost(post);
        request.setApplicant(applicant);
        request.setStatus(HackathonJoinRequestStatus.PENDING);
        request.setCreatedAt(NOW.minusSeconds(10));
        return request;
    }

    private AppUser activeUser(UUID id, UserRole role) {
        AppUser user = new AppUser();
        user.setId(id);
        user.setRole(role);
        user.setAccountStatus(AccountStatus.ACTIVE);
        user.setFullName("Test Student");
        user.setEmail("test@example.edu");
        return user;
    }
}
