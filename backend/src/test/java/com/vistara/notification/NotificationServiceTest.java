package com.vistara.notification;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.community.CommunityMembership;
import com.vistara.community.CommunityMembershipRepository;
import com.vistara.community.CommunityRepository;
import com.vistara.community.MemberStatus;
import com.vistara.community.MembershipApplicationStatus;
import com.vistara.connection.UserConnectionRepository;
import com.vistara.notification.dto.NotificationDto;
import com.vistara.notification.dto.NotificationListResponse;
import com.vistara.notification.dto.UnreadCountResponse;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class NotificationServiceTest {

    @Mock private NotificationRepository notificationRepository;
    @Mock private AppUserRepository appUserRepository;
    @Mock private CommunityRepository communityRepository;
    @Mock private UserConnectionRepository userConnectionRepository;
    @Mock private CommunityMembershipRepository communityMembershipRepository;

    private NotificationService notificationService;

    @BeforeEach
    void setUp() {
        notificationService = new NotificationService(
                notificationRepository,
                appUserRepository,
                communityRepository,
                userConnectionRepository,
                communityMembershipRepository
        );
    }

    @Test
    void createsValidNotificationAndNormalizesLegacyLowercaseType() {
        UUID recipientId = UUID.randomUUID();
        UUID actorId = UUID.randomUUID();
        AppUser recipient = activeUser(recipientId, UserRole.STUDENT);
        AppUser actor = activeUser(actorId, UserRole.ALUMNI);

        when(appUserRepository.findById(actorId)).thenReturn(Optional.of(actor));
        when(appUserRepository.findById(recipientId)).thenReturn(Optional.of(recipient));
        when(notificationRepository.save(any(Notification.class))).thenAnswer(inv -> {
            Notification saved = inv.getArgument(0);
            saved.setId(UUID.randomUUID());
            saved.setCreatedAt(Instant.now());
            return saved;
        });

        NotificationDto dto = notificationService.notifyUser(
                recipientId,
                "connection_request",
                "  New connection request  ",
                "  Ananya sent you a connection request.  ",
                actorId,
                null,
                "/alumni/" + actorId
        );

        assertThat(dto).isNotNull();
        assertThat(dto.notificationType()).isEqualTo("CONNECTION_REQUEST");
        assertThat(dto.title()).isEqualTo("New connection request");
        assertThat(dto.description()).isEqualTo("Ananya sent you a connection request.");
        assertThat(dto.targetUrl()).isEqualTo("/alumni/" + actorId);
        verify(notificationRepository).save(any(Notification.class));
    }

    @Test
    void skipsInvalidAndInactiveOrDeletedRecipientsSafely() {
        UUID missingRecipientId = UUID.randomUUID();
        UUID suspendedId = UUID.randomUUID();
        UUID deletedId = UUID.randomUUID();
        UUID adminId = UUID.randomUUID();

        when(appUserRepository.findById(missingRecipientId)).thenReturn(Optional.empty());
        assertThat(notificationService.notifyUser(
                missingRecipientId, "CONNECTION_REQUEST", "Title", "Description", null, null, "/notifications"
        )).isNull();

        AppUser suspended = activeUser(suspendedId, UserRole.STUDENT);
        suspended.setAccountStatus(AccountStatus.SUSPENDED);
        when(appUserRepository.findById(suspendedId)).thenReturn(Optional.of(suspended));
        assertThat(notificationService.notifyUser(
                suspendedId, "CONNECTION_REQUEST", "Title", "Description", null, null, "/notifications"
        )).isNull();

        AppUser deleted = activeUser(deletedId, UserRole.ALUMNI);
        deleted.setDeletedAt(Instant.now());
        when(appUserRepository.findById(deletedId)).thenReturn(Optional.of(deleted));
        assertThat(notificationService.notifyUser(
                deletedId, "CONNECTION_REQUEST", "Title", "Description", null, null, "/notifications"
        )).isNull();

        AppUser admin = activeUser(adminId, UserRole.ADMIN);
        when(appUserRepository.findById(adminId)).thenReturn(Optional.of(admin));
        assertThat(notificationService.notifyUser(
                adminId, "OFFICIAL_ANNOUNCEMENT", "Title", "Description", null, null, "/home"
        )).isNull();

        verify(notificationRepository, never()).save(any());
    }

    @Test
    void rejectsInvalidTypeBlankFieldsAndTitleExceedingLimit() {
        UUID recipientId = UUID.randomUUID();

        assertThatThrownBy(() -> notificationService.notifyUser(
                recipientId, "UNKNOWN_TYPE", "Title", "Description", null, null, "/home"
        )).isInstanceOf(BadRequestException.class);

        assertThatThrownBy(() -> notificationService.notifyUser(
                recipientId, "OFFICIAL_ANNOUNCEMENT", "   ", "Description", null, null, "/home"
        )).isInstanceOf(BadRequestException.class);

        assertThatThrownBy(() -> notificationService.notifyUser(
                recipientId, "OFFICIAL_ANNOUNCEMENT", "Title", "   ", null, null, "/home"
        )).isInstanceOf(BadRequestException.class);

        String overLimitTitle = "a".repeat(181);
        assertThatThrownBy(() -> notificationService.notifyUser(
                recipientId, "OFFICIAL_ANNOUNCEMENT", overLimitTitle, "Description", null, null, "/home"
        )).isInstanceOf(BadRequestException.class);

        assertThatThrownBy(() -> notificationService.notifyUser(
                recipientId, "OFFICIAL_ANNOUNCEMENT", "Title", "Description", null, null, "https://evil.example"
        )).isInstanceOf(BadRequestException.class);
    }

    @Test
    void allowsSystemGeneratedNotificationWithNullActorAndPreventsSelfNotification() {
        UUID recipientId = UUID.randomUUID();
        AppUser recipient = activeUser(recipientId, UserRole.STUDENT);

        when(appUserRepository.findById(recipientId)).thenReturn(Optional.of(recipient));
        when(notificationRepository.save(any(Notification.class))).thenAnswer(inv -> {
            Notification saved = inv.getArgument(0);
            saved.setId(UUID.randomUUID());
            saved.setCreatedAt(Instant.now());
            return saved;
        });

        NotificationDto systemDto = notificationService.notifyUser(
                recipientId,
                "OFFICIAL_ANNOUNCEMENT",
                "System Maintenance",
                "Scheduled maintenance tonight.",
                null,
                null,
                "/home"
        );
        assertThat(systemDto).isNotNull();
        assertThat(systemDto.actorUserId()).isNull();

        NotificationDto selfDto = notificationService.notifyUser(
                recipientId,
                "ENGAGEMENT",
                "Self Like",
                "Liked own project.",
                recipientId,
                null,
                "/projects/" + UUID.randomUUID()
        );
        assertThat(selfDto).isNull();
    }

    @Test
    void enforcesHomeFeedConnectionEligibilityAndAdminExceptions() {
        UUID actorId = UUID.randomUUID();
        UUID connectedId = UUID.randomUUID();
        UUID nonConnectedId = UUID.randomUUID();
        UUID adminId = UUID.randomUUID();

        AppUser actor = activeUser(actorId, UserRole.ALUMNI);
        AppUser connected = activeUser(connectedId, UserRole.STUDENT);
        AppUser nonConnected = activeUser(nonConnectedId, UserRole.STUDENT);
        AppUser admin = activeUser(adminId, UserRole.ADMIN);

        when(appUserRepository.findById(actorId)).thenReturn(Optional.of(actor));
        when(appUserRepository.findById(connectedId)).thenReturn(Optional.of(connected));
        when(appUserRepository.findById(nonConnectedId)).thenReturn(Optional.of(nonConnected));
        when(appUserRepository.findById(adminId)).thenReturn(Optional.of(admin));
        when(notificationRepository.save(any(Notification.class))).thenAnswer(inv -> {
            Notification saved = inv.getArgument(0);
            saved.setId(UUID.randomUUID());
            saved.setCreatedAt(Instant.now());
            return saved;
        });

        // Student/Alumni feed activity requires CONNECTED relationship
        when(userConnectionRepository.areUsersConnected(actorId, connectedId)).thenReturn(true);
        when(userConnectionRepository.areUsersConnected(actorId, nonConnectedId)).thenReturn(false);

        assertThat(notificationService.notifyUser(
                connectedId, "FEED_POST", "New post", "Shared a post", actorId, null, "/home"
        )).isNotNull();
        assertThat(notificationService.notifyUser(
                nonConnectedId, "FEED_POST", "New post", "Shared a post", actorId, null, "/home"
        )).isNull();

        // Admin announcement and admin pin bypass connection check
        assertThat(notificationService.notifyUser(
                nonConnectedId, "OFFICIAL_ANNOUNCEMENT", "Campus Notice", "Details", adminId, null, "/home"
        )).isNotNull();
        assertThat(notificationService.notifyUser(
                nonConnectedId, "POST_PINNED", "Pinned Post", "Important post pinned", adminId, null, "/home"
        )).isNotNull();
    }

    @Test
    void enforcesCommunityMembershipEligibilityForCommunityHomeFeedPosts() {
        UUID communityId = UUID.randomUUID();
        UUID communityUserId = UUID.randomUUID();
        UUID memberId = UUID.randomUUID();
        UUID nonMemberId = UUID.randomUUID();
        UUID pendingMemberId = UUID.randomUUID();

        AppUser communityUser = activeUser(communityUserId, UserRole.COMMUNITY);
        AppUser member = activeUser(memberId, UserRole.STUDENT);
        AppUser nonMember = activeUser(nonMemberId, UserRole.STUDENT);
        AppUser pendingMember = activeUser(pendingMemberId, UserRole.STUDENT);

        when(communityRepository.existsById(communityId)).thenReturn(true);
        when(appUserRepository.findById(communityUserId)).thenReturn(Optional.of(communityUser));
        when(appUserRepository.findById(memberId)).thenReturn(Optional.of(member));
        when(appUserRepository.findById(nonMemberId)).thenReturn(Optional.of(nonMember));
        when(appUserRepository.findById(pendingMemberId)).thenReturn(Optional.of(pendingMember));

        CommunityMembership activeMembership = new CommunityMembership();
        activeMembership.setApplicationStatus(MembershipApplicationStatus.APPROVED);
        activeMembership.setMemberStatus(MemberStatus.ACTIVE);

        CommunityMembership pendingMembership = new CommunityMembership();
        pendingMembership.setApplicationStatus(MembershipApplicationStatus.PENDING);
        pendingMembership.setMemberStatus(MemberStatus.ACTIVE);

        when(communityMembershipRepository.findByCommunityIdAndStudentUserId(communityId, memberId))
                .thenReturn(Optional.of(activeMembership));
        when(communityMembershipRepository.findByCommunityIdAndStudentUserId(communityId, nonMemberId))
                .thenReturn(Optional.empty());
        when(communityMembershipRepository.findByCommunityIdAndStudentUserId(communityId, pendingMemberId))
                .thenReturn(Optional.of(pendingMembership));

        when(notificationRepository.save(any(Notification.class))).thenAnswer(inv -> {
            Notification saved = inv.getArgument(0);
            saved.setId(UUID.randomUUID());
            saved.setCreatedAt(Instant.now());
            return saved;
        });

        assertThat(notificationService.notifyUser(
                memberId, "COMMUNITY_POST", "Club Update", "Meeting tomorrow", communityUserId, communityId, "/home"
        )).isNotNull();
        assertThat(notificationService.notifyUser(
                nonMemberId, "COMMUNITY_POST", "Club Update", "Meeting tomorrow", communityUserId, communityId, "/home"
        )).isNull();
        assertThat(notificationService.notifyUser(
                pendingMemberId, "COMMUNITY_POST", "Club Update", "Meeting tomorrow", communityUserId, communityId, "/home"
        )).isNull();
    }

    @Test
    void setsReadAtWhenMarkingReadAndMarkAllRead() {
        UUID recipientId = UUID.randomUUID();
        UUID notificationId = UUID.randomUUID();
        AppUser recipient = activeUser(recipientId, UserRole.STUDENT);

        Notification unread = new Notification();
        unread.setId(notificationId);
        unread.setRecipientUser(recipient);
        unread.setNotificationType("CONNECTION_REQUEST");
        unread.setTitle("Title");
        unread.setDescription("Description");
        unread.setRead(false);
        unread.setCreatedAt(Instant.now());

        when(notificationRepository.findByIdAndRecipientUserId(notificationId, recipientId))
                .thenReturn(Optional.of(unread));
        when(notificationRepository.save(any(Notification.class))).thenAnswer(inv -> inv.getArgument(0));
        when(notificationRepository.markAllReadForRecipient(org.mockito.ArgumentMatchers.eq(recipientId), any(Instant.class)))
                .thenReturn(3);

        NotificationDto marked = notificationService.markRead(recipientId, notificationId);
        assertThat(marked.read()).isTrue();
        Instant originalReadAt = unread.getReadAt();
        assertThat(originalReadAt).isNotNull();

        // Marking an already-read notification preserves its original readAt timestamp
        NotificationDto alreadyRead = notificationService.markRead(recipientId, notificationId);
        assertThat(alreadyRead.read()).isTrue();
        assertThat(unread.getReadAt()).isEqualTo(originalReadAt);

        int updated = notificationService.markAllRead(recipientId);
        assertThat(updated).isEqualTo(3);
        verify(notificationRepository).markAllReadForRecipient(
                org.mockito.ArgumentMatchers.eq(recipientId),
                any(Instant.class)
        );
    }

    @Test
    void batchNotificationsDeduplicateFilterIneligibleAndSaveInChunks() {
        UUID adminId = UUID.randomUUID();
        UUID student1Id = UUID.randomUUID();
        UUID student2Id = UUID.randomUUID();
        UUID suspendedId = UUID.randomUUID();
        UUID missingId = UUID.randomUUID();

        AppUser admin = activeUser(adminId, UserRole.ADMIN);
        AppUser student1 = activeUser(student1Id, UserRole.STUDENT);
        AppUser student2 = activeUser(student2Id, UserRole.ALUMNI);
        AppUser suspended = activeUser(suspendedId, UserRole.STUDENT);
        suspended.setAccountStatus(AccountStatus.SUSPENDED);

        when(appUserRepository.findById(adminId)).thenReturn(Optional.of(admin));
        when(appUserRepository.findAllById(any())).thenReturn(List.of(student1, student2, suspended));
        when(notificationRepository.saveAll(anyList())).thenAnswer(inv -> inv.getArgument(0));

        // Includes duplicate student1Id, null, self (adminId), suspended, and missing
        int saved = notificationService.notifyUsersBatch(
                java.util.Arrays.asList(student1Id, student1Id, null, adminId, student2Id, suspendedId, missingId),
                "OFFICIAL_ANNOUNCEMENT",
                "Campus Notice",
                "Important update",
                adminId,
                null,
                "/home"
        );

        assertThat(saved).isEqualTo(2);
        verify(notificationRepository, times(1)).saveAll(anyList());
        verify(notificationRepository, never()).save(any());

        // Verify >500 recipients are chunked into 2 batches (500 + 5)
        List<UUID> manyIds = new ArrayList<>();
        List<AppUser> manyUsers = new ArrayList<>();
        for (int i = 0; i < 505; i++) {
            UUID id = UUID.randomUUID();
            manyIds.add(id);
            manyUsers.add(activeUser(id, UserRole.STUDENT));
        }
        when(appUserRepository.findAllById(anyList())).thenAnswer(inv -> {
            List<UUID> chunk = inv.getArgument(0);
            return manyUsers.stream().filter(u -> chunk.contains(u.getId())).toList();
        });

        int chunkedSaved = notificationService.notifyUsersBatch(
                manyIds,
                "OFFICIAL_ANNOUNCEMENT",
                "Large Notice",
                "Sent to all students",
                adminId,
                null,
                "/home"
        );
        assertThat(chunkedSaved).isEqualTo(505);
        verify(notificationRepository, times(3)).saveAll(anyList());
    }

    @Test
    void supportsFilteredListingUnreadCountAndCrossUserGuards() {
        UUID recipientId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        UUID notifId = UUID.randomUUID();
        AppUser recipient = activeUser(recipientId, UserRole.STUDENT);

        Notification n = new Notification();
        n.setId(notifId);
        n.setRecipientUser(recipient);
        n.setNotificationType("CONNECTION_REQUEST");
        n.setTitle("Request");
        n.setDescription("Someone sent a request");
        n.setRead(false);
        n.setCreatedAt(Instant.now());

        when(notificationRepository.findFilteredForRecipient(
                recipientId,
                true,
                true,
                List.of("CONNECTION_REQUEST", "connection_request"),
                PageRequest.of(0, 20)
        )).thenReturn(new PageImpl<>(List.of(n), PageRequest.of(0, 20), 1));
        when(notificationRepository.countByRecipientUserIdAndReadFalse(recipientId)).thenReturn(4L);

        NotificationListResponse list = notificationService.listForUser(
                recipientId, 0, 20, true, "connection_request"
        );
        assertThat(list.totalElements()).isEqualTo(1);
        assertThat(list.unreadCount()).isEqualTo(4L);
        assertThat(list.content().get(0).notificationType()).isEqualTo("CONNECTION_REQUEST");

        assertThatThrownBy(() -> notificationService.listForUser(recipientId, 0, 20, false, "NOT_A_TYPE"))
                .isInstanceOf(BadRequestException.class);

        UnreadCountResponse countResp = notificationService.getUnreadCount(recipientId);
        assertThat(countResp.unreadCount()).isEqualTo(4L);

        when(notificationRepository.findByIdAndRecipientUserId(notifId, otherUserId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> notificationService.markRead(otherUserId, notifId))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> notificationService.delete(otherUserId, notifId))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    private static AppUser activeUser(UUID id, UserRole role) {
        AppUser user = new AppUser();
        user.setId(id);
        user.setSupabaseUserId(UUID.randomUUID());
        user.setEmail(role.name().toLowerCase() + "@biet.edu");
        user.setFullName("Test " + role.name());
        user.setRole(role);
        user.setAccountStatus(AccountStatus.ACTIVE);
        return user;
    }
}
