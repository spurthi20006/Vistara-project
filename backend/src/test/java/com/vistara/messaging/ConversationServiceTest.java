package com.vistara.messaging;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.connection.UserConnectionRepository;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ConversationServiceTest {

    private final ConversationRepository conversationRepository = org.mockito.Mockito.mock(ConversationRepository.class);
    private final ConversationParticipantRepository participantRepository =
            org.mockito.Mockito.mock(ConversationParticipantRepository.class);
    private final MessageRepository messageRepository = org.mockito.Mockito.mock(MessageRepository.class);
    private final UserConnectionRepository connectionRepository =
            org.mockito.Mockito.mock(UserConnectionRepository.class);
    private final AppUserRepository appUserRepository = org.mockito.Mockito.mock(AppUserRepository.class);

    private ConversationService service;

    @BeforeEach
    void setUp() {
        service = new ConversationService(
                conversationRepository,
                participantRepository,
                messageRepository,
                connectionRepository,
                appUserRepository
        );
    }

    @ParameterizedTest
    @CsvSource({
            "STUDENT,STUDENT",
            "STUDENT,ALUMNI",
            "ALUMNI,STUDENT",
            "ALUMNI,ALUMNI"
    })
    void createsConversationForEveryStudentAlumniRolePair(String senderRole, String targetRole) {
        AppUser sender = user(UserRole.valueOf(senderRole));
        AppUser target = user(UserRole.valueOf(targetRole));
        UUID lowId = compareUuid(sender.getId(), target.getId()) < 0 ? sender.getId() : target.getId();
        UUID highId = compareUuid(sender.getId(), target.getId()) < 0 ? target.getId() : sender.getId();
        Conversation conversation = conversation(sender, target);

        when(appUserRepository.findById(sender.getId())).thenReturn(Optional.of(sender));
        when(appUserRepository.findById(target.getId())).thenReturn(Optional.of(target));
        when(connectionRepository.findConnectedBetweenUsersForUpdate(sender.getId(), target.getId()))
                .thenReturn(Optional.of(org.mockito.Mockito.mock(com.vistara.connection.UserConnection.class)));
        when(connectionRepository.areUsersConnected(sender.getId(), target.getId())).thenReturn(true);
        when(conversationRepository.insertIfAbsent(any(), eq(lowId), eq(highId))).thenReturn(1);
        when(conversationRepository.findBetweenUsers(lowId, highId)).thenReturn(Optional.of(conversation));
        when(participantRepository.findByConversation_IdAndUser_Id(conversation.getId(), sender.getId()))
                .thenReturn(Optional.of(participant(conversation, sender)));
        when(participantRepository.findOtherParticipant(conversation.getId(), sender.getId()))
                .thenReturn(Optional.of(participant(conversation, target)));
        when(messageRepository.findLatest(eq(conversation.getId()), any())).thenReturn(List.of());
        when(messageRepository.countUnread(conversation.getId(), sender.getId(), null)).thenReturn(0L);
        when(messageRepository.countByConversation_Id(conversation.getId())).thenReturn(0L);

        var result = service.createOrGetConversation(sender.getId(), target.getId());

        assertThat(result.id()).isEqualTo(conversation.getId());
        assertThat(result.peer().role()).isEqualTo(target.getRole());
        assertThat(result.canSend()).isTrue();
        verify(participantRepository, org.mockito.Mockito.times(2)).save(any(ConversationParticipant.class));
    }

    @ParameterizedTest
    @CsvSource({"COMMUNITY", "ADMIN"})
    void rejectsAccountsOutsideStudentAndAlumniRoles(String role) {
        AppUser user = user(UserRole.valueOf(role));
        when(appUserRepository.findById(user.getId())).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> service.listConversations(user.getId()))
                .isInstanceOf(ForbiddenException.class)
                .hasMessageContaining("Student and Alumni");
    }

    @Test
    void pendingOrRemovedConnectionsCannotStartConversation() {
        AppUser sender = user(UserRole.STUDENT);
        AppUser target = user(UserRole.ALUMNI);
        when(appUserRepository.findById(sender.getId())).thenReturn(Optional.of(sender));
        when(appUserRepository.findById(target.getId())).thenReturn(Optional.of(target));
        when(connectionRepository.findConnectedBetweenUsersForUpdate(sender.getId(), target.getId()))
                .thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.createOrGetConversation(sender.getId(), target.getId()))
                .isInstanceOf(ForbiddenException.class)
                .hasMessageContaining("accepted connection");
        verify(conversationRepository, never()).insertIfAbsent(any(), any(), any());
    }

    @Test
    void existingPairConversationIsReusedWithoutAddingDuplicateParticipants() {
        AppUser sender = user(UserRole.STUDENT);
        AppUser target = user(UserRole.STUDENT);
        UUID lowId = compareUuid(sender.getId(), target.getId()) < 0 ? sender.getId() : target.getId();
        UUID highId = compareUuid(sender.getId(), target.getId()) < 0 ? target.getId() : sender.getId();
        Conversation existing = conversation(sender, target);

        when(appUserRepository.findById(sender.getId())).thenReturn(Optional.of(sender));
        when(appUserRepository.findById(target.getId())).thenReturn(Optional.of(target));
        when(connectionRepository.findConnectedBetweenUsersForUpdate(sender.getId(), target.getId()))
                .thenReturn(Optional.of(org.mockito.Mockito.mock(com.vistara.connection.UserConnection.class)));
        when(connectionRepository.areUsersConnected(sender.getId(), target.getId())).thenReturn(true);
        when(conversationRepository.insertIfAbsent(any(), eq(lowId), eq(highId))).thenReturn(0);
        when(conversationRepository.findBetweenUsers(lowId, highId)).thenReturn(Optional.of(existing));
        when(participantRepository.findByConversation_IdAndUser_Id(existing.getId(), sender.getId()))
                .thenReturn(Optional.of(participant(existing, sender)));
        when(participantRepository.findOtherParticipant(existing.getId(), sender.getId()))
                .thenReturn(Optional.of(participant(existing, target)));
        when(messageRepository.findLatest(eq(existing.getId()), any())).thenReturn(List.of());
        when(messageRepository.countUnread(existing.getId(), sender.getId(), null)).thenReturn(0L);
        when(messageRepository.countByConversation_Id(existing.getId())).thenReturn(0L);

        assertThat(service.createOrGetConversation(sender.getId(), target.getId()).id())
                .isEqualTo(existing.getId());
        verify(participantRepository, never()).save(any(ConversationParticipant.class));
    }

    @Test
    void sendingRequiresCurrentAcceptedConnectionAndUsesAuthenticatedUserAsSender() {
        AppUser sender = user(UserRole.ALUMNI);
        AppUser target = user(UserRole.ALUMNI);
        Conversation conversation = conversation(sender, target);
        when(appUserRepository.findById(sender.getId())).thenReturn(Optional.of(sender));
        when(conversationRepository.findByIdWithUsers(conversation.getId())).thenReturn(Optional.of(conversation));
        when(participantRepository.existsByConversation_IdAndUser_Id(conversation.getId(), sender.getId()))
                .thenReturn(true);
        when(connectionRepository.findConnectedBetweenUsersForUpdate(sender.getId(), target.getId()))
                .thenReturn(Optional.of(org.mockito.Mockito.mock(com.vistara.connection.UserConnection.class)));
        when(participantRepository.findByConversation_IdAndUser_Id(conversation.getId(), sender.getId()))
                .thenReturn(Optional.of(participant(conversation, sender)));
        when(participantRepository.findOtherParticipant(conversation.getId(), sender.getId()))
                .thenReturn(Optional.of(participant(conversation, target)));
        when(messageRepository.save(any(Message.class))).thenAnswer(invocation -> {
            Message message = invocation.getArgument(0);
            message.setId(UUID.randomUUID());
            message.setCreatedAt(Instant.now());
            return message;
        });

        var result = service.sendMessage(sender.getId(), conversation.getId(), "  Hello  ");

        ArgumentCaptor<Message> saved = ArgumentCaptor.forClass(Message.class);
        verify(messageRepository).save(saved.capture());
        assertThat(saved.getValue().getSender().getId()).isEqualTo(sender.getId());
        assertThat(saved.getValue().getText()).isEqualTo("Hello");
        assertThat(result.senderId()).isEqualTo(sender.getId());
    }

    @Test
    void removedConnectionPreventsSendingButDoesNotPreventReadingHistory() {
        AppUser sender = user(UserRole.STUDENT);
        AppUser target = user(UserRole.ALUMNI);
        Conversation conversation = conversation(sender, target);
        when(appUserRepository.findById(sender.getId())).thenReturn(Optional.of(sender));
        when(conversationRepository.findByIdWithUsers(conversation.getId())).thenReturn(Optional.of(conversation));
        when(participantRepository.existsByConversation_IdAndUser_Id(conversation.getId(), sender.getId()))
                .thenReturn(true);
        when(connectionRepository.findConnectedBetweenUsersForUpdate(sender.getId(), target.getId()))
                .thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.sendMessage(sender.getId(), conversation.getId(), "Hello"))
                .isInstanceOf(ForbiddenException.class)
                .hasMessageContaining("accepted connection");

        Message oldMessage = message(conversation, target, "Historical");
        ConversationParticipant viewerParticipant = participant(conversation, sender);
        ConversationParticipant otherParticipant = participant(conversation, target);
        when(participantRepository.findByConversation_IdAndUser_Id(conversation.getId(), sender.getId()))
                .thenReturn(Optional.of(viewerParticipant));
        when(participantRepository.findOtherParticipant(conversation.getId(), sender.getId()))
                .thenReturn(Optional.of(otherParticipant));
        when(messageRepository.findHistory(conversation.getId(), PageRequest.of(0, 10)))
                .thenReturn(new PageImpl<>(List.of(oldMessage), PageRequest.of(0, 10), 1));

        var history = service.getHistory(sender.getId(), conversation.getId(), 0, 10);
        assertThat(history.getContent()).extracting("text").containsExactly("Historical");

        when(connectionRepository.findConnectedBetweenUsersForUpdate(sender.getId(), target.getId()))
                .thenReturn(Optional.of(org.mockito.Mockito.mock(com.vistara.connection.UserConnection.class)));
        when(messageRepository.save(any(Message.class))).thenAnswer(invocation -> {
            Message message = invocation.getArgument(0);
            message.setId(UUID.randomUUID());
            message.setCreatedAt(Instant.now());
            return message;
        });
        assertThat(service.sendMessage(sender.getId(), conversation.getId(), "After reconnection").text())
                .isEqualTo("After reconnection");
    }

    @Test
    void historyUsesRequestedPaginationWindow() {
        AppUser viewer = user(UserRole.ALUMNI);
        AppUser peer = user(UserRole.STUDENT);
        Conversation conversation = conversation(viewer, peer);
        PageRequest pageable = PageRequest.of(2, 25);
        when(appUserRepository.findById(viewer.getId())).thenReturn(Optional.of(viewer));
        when(conversationRepository.findByIdWithUsers(conversation.getId())).thenReturn(Optional.of(conversation));
        when(participantRepository.existsByConversation_IdAndUser_Id(conversation.getId(), viewer.getId()))
                .thenReturn(true);
        when(participantRepository.findByConversation_IdAndUser_Id(conversation.getId(), viewer.getId()))
                .thenReturn(Optional.of(participant(conversation, viewer)));
        when(participantRepository.findOtherParticipant(conversation.getId(), viewer.getId()))
                .thenReturn(Optional.of(participant(conversation, peer)));
        when(messageRepository.findHistory(conversation.getId(), pageable))
                .thenReturn(new PageImpl<>(List.of(), pageable, 80));

        var result = service.getHistory(viewer.getId(), conversation.getId(), 2, 25);

        assertThat(result.getNumber()).isEqualTo(2);
        assertThat(result.getSize()).isEqualTo(25);
        verify(messageRepository).findHistory(conversation.getId(), pageable);
    }

    @Test
    void nonParticipantCannotReadHistory() {
        AppUser outsider = user(UserRole.STUDENT);
        AppUser sender = user(UserRole.STUDENT);
        AppUser target = user(UserRole.ALUMNI);
        Conversation conversation = conversation(sender, target);
        when(appUserRepository.findById(outsider.getId())).thenReturn(Optional.of(outsider));
        when(conversationRepository.findByIdWithUsers(conversation.getId())).thenReturn(Optional.of(conversation));
        when(participantRepository.existsByConversation_IdAndUser_Id(conversation.getId(), outsider.getId()))
                .thenReturn(false);

        assertThatThrownBy(() -> service.getHistory(outsider.getId(), conversation.getId(), 0, 10))
                .isInstanceOf(ForbiddenException.class);
    }

    @Test
    void emptyMessageAndInvalidPaginationAreRejected() {
        AppUser sender = user(UserRole.STUDENT);
        when(appUserRepository.findById(sender.getId())).thenReturn(Optional.of(sender));

        assertThatThrownBy(() -> service.sendMessage(sender.getId(), UUID.randomUUID(), "  \n "))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("empty");
        assertThatThrownBy(() -> service.getHistory(sender.getId(), UUID.randomUUID(), 0, 101))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("page size");
    }

    @Test
    void readReceiptUpdatesOnlyTheAuthenticatedParticipantsReadTimestamp() {
        AppUser viewer = user(UserRole.STUDENT);
        AppUser peer = user(UserRole.ALUMNI);
        Conversation conversation = conversation(viewer, peer);
        ConversationParticipant participant = participant(conversation, viewer);
        when(appUserRepository.findById(viewer.getId())).thenReturn(Optional.of(viewer));
        when(conversationRepository.findByIdWithUsers(conversation.getId())).thenReturn(Optional.of(conversation));
        when(participantRepository.existsByConversation_IdAndUser_Id(conversation.getId(), viewer.getId()))
                .thenReturn(true);
        when(participantRepository.findByConversation_IdAndUser_Id(conversation.getId(), viewer.getId()))
                .thenReturn(Optional.of(participant));
        when(participantRepository.updateLastReadAt(eq(conversation.getId()), eq(viewer.getId()), any()))
                .thenAnswer(invocation -> {
                    participant.setLastReadAt(invocation.getArgument(2));
                    return 1;
                });

        Instant readAt = service.markRead(viewer.getId(), conversation.getId());

        assertThat(readAt).isNotNull();
        assertThat(participant.getLastReadAt()).isEqualTo(readAt);
    }

    @Test
    void canonicalPairOrderingMatchesPostgresUuidOrdering() {
        UUID unsignedHigh = new UUID(0x8000000000000000L, 0L);
        UUID unsignedLow = new UUID(0x7fffffffffffffffL, 0L);
        AppUser sender = user(UserRole.STUDENT);
        AppUser target = user(UserRole.STUDENT);
        sender.setId(unsignedHigh);
        target.setId(unsignedLow);
        Conversation conversation = conversation(sender, target);

        when(appUserRepository.findById(sender.getId())).thenReturn(Optional.of(sender));
        when(appUserRepository.findById(target.getId())).thenReturn(Optional.of(target));
        when(connectionRepository.findConnectedBetweenUsersForUpdate(sender.getId(), target.getId()))
                .thenReturn(Optional.of(org.mockito.Mockito.mock(com.vistara.connection.UserConnection.class)));
        when(connectionRepository.areUsersConnected(sender.getId(), target.getId())).thenReturn(true);
        when(conversationRepository.insertIfAbsent(any(), eq(unsignedLow), eq(unsignedHigh))).thenReturn(1);
        when(conversationRepository.findBetweenUsers(unsignedLow, unsignedHigh)).thenReturn(Optional.of(conversation));
        when(participantRepository.findByConversation_IdAndUser_Id(conversation.getId(), sender.getId()))
                .thenReturn(Optional.of(participant(conversation, sender)));
        when(participantRepository.findOtherParticipant(conversation.getId(), sender.getId()))
                .thenReturn(Optional.of(participant(conversation, target)));
        when(messageRepository.findLatest(eq(conversation.getId()), any())).thenReturn(List.of());
        when(messageRepository.countUnread(conversation.getId(), sender.getId(), null)).thenReturn(0L);
        when(messageRepository.countByConversation_Id(conversation.getId())).thenReturn(0L);

        service.createOrGetConversation(sender.getId(), target.getId());

        verify(conversationRepository).insertIfAbsent(any(), eq(unsignedLow), eq(unsignedHigh));
    }

    private static AppUser user(UserRole role) {
        AppUser user = new AppUser();
        user.setId(UUID.randomUUID());
        user.setEmail(UUID.randomUUID() + "@example.test");
        user.setFullName("Messaging " + role);
        user.setRole(role);
        user.setAccountStatus(AccountStatus.ACTIVE);
        return user;
    }

    private static Conversation conversation(AppUser userA, AppUser userB) {
        Conversation conversation = new Conversation();
        conversation.setId(UUID.randomUUID());
        if (compareUuid(userA.getId(), userB.getId()) < 0) {
            conversation.setUserLow(userA);
            conversation.setUserHigh(userB);
        } else {
            conversation.setUserLow(userB);
            conversation.setUserHigh(userA);
        }
        conversation.setCreatedAt(Instant.now());
        conversation.setUpdatedAt(Instant.now());
        return conversation;
    }

    private static int compareUuid(UUID first, UUID second) {
        int mostSignificant = Long.compareUnsigned(first.getMostSignificantBits(), second.getMostSignificantBits());
        return mostSignificant != 0
                ? mostSignificant
                : Long.compareUnsigned(first.getLeastSignificantBits(), second.getLeastSignificantBits());
    }

    private static ConversationParticipant participant(Conversation conversation, AppUser user) {
        ConversationParticipant participant = new ConversationParticipant();
        participant.setId(UUID.randomUUID());
        participant.setConversation(conversation);
        participant.setUser(user);
        return participant;
    }

    private static Message message(Conversation conversation, AppUser sender, String text) {
        Message message = new Message();
        message.setId(UUID.randomUUID());
        message.setConversation(conversation);
        message.setSender(sender);
        message.setText(text);
        message.setCreatedAt(Instant.now());
        return message;
    }
}
