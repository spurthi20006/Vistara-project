package com.vistara.messaging;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.connection.UserConnectionRepository;
import com.vistara.messaging.dto.MessagingDtos;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ConversationService {

    private static final int MAX_PAGE_SIZE = 100;

    private final ConversationRepository conversationRepository;
    private final ConversationParticipantRepository participantRepository;
    private final MessageRepository messageRepository;
    private final UserConnectionRepository connectionRepository;
    private final AppUserRepository appUserRepository;

    @Transactional(readOnly = true)
    public List<MessagingDtos.ConversationResponse> listConversations(UUID viewerId) {
        requireMessagingUser(viewerId);
        return conversationRepository.findAllForParticipant(viewerId).stream()
                .map(conversation -> mapConversation(conversation, viewerId))
                .toList();
    }

    @Transactional
    public MessagingDtos.ConversationResponse createOrGetConversation(UUID viewerId, UUID targetId) {
        AppUser viewer = requireMessagingUser(viewerId);
        if (targetId == null || viewerId.equals(targetId)) {
            throw new BadRequestException("Choose another Student or Alumni to message.");
        }

        AppUser target = appUserRepository.findById(targetId)
                .filter(AppUser::isActiveAndNotDeleted)
                .orElseThrow(() -> new ResourceNotFoundException("Target user not found."));
        requireMessagingRole(target);
        requireAcceptedConnection(viewerId, targetId);

        UUID lowId = compareUuid(viewerId, targetId) < 0 ? viewerId : targetId;
        UUID highId = compareUuid(viewerId, targetId) < 0 ? targetId : viewerId;
        int inserted = conversationRepository.insertIfAbsent(UUID.randomUUID(), lowId, highId);
        Conversation conversation = conversationRepository.findBetweenUsers(lowId, highId)
                .orElseThrow(() -> new IllegalStateException("Conversation insert did not produce a conversation."));

        if (inserted > 0) {
            saveParticipant(conversation, viewer);
            saveParticipant(conversation, target);
        }
        return mapConversation(conversation, viewerId);
    }

    @Transactional(readOnly = true)
    public Page<MessagingDtos.MessageResponse> getHistory(
            UUID viewerId,
            UUID conversationId,
            int page,
            int size
    ) {
        requireMessagingUser(viewerId);
        validatePage(page, size);
        Conversation conversation = requireParticipant(viewerId, conversationId);
        Pageable pageable = PageRequest.of(page, size);
        ConversationParticipant viewerParticipant = participantRepository
                .findByConversation_IdAndUser_Id(conversationId, viewerId)
                .orElseThrow(() -> new ForbiddenException("You are not a participant in this conversation."));
        ConversationParticipant otherParticipant = participantRepository
                .findOtherParticipant(conversationId, viewerId)
                .orElseThrow(() -> new IllegalStateException("Conversation must have two participants."));
        return messageRepository.findHistory(conversation.getId(), pageable)
                .map(message -> mapMessage(message, viewerId, viewerParticipant, otherParticipant));
    }

    @Transactional
    public MessagingDtos.MessageResponse sendMessage(UUID senderId, UUID conversationId, String text) {
        AppUser sender = requireMessagingUser(senderId);
        String normalizedText = text == null ? "" : text.trim();
        if (!StringUtils.hasText(normalizedText)) {
            throw new BadRequestException("Message text must not be empty.");
        }
        if (normalizedText.length() > 5000) {
            throw new BadRequestException("Message text cannot exceed 5000 characters.");
        }

        Conversation conversation = requireParticipant(senderId, conversationId);
        AppUser recipient = conversation.getOtherParticipant(senderId);
        if (!recipient.isActiveAndNotDeleted()) {
            throw new ForbiddenException("Messages cannot be sent to an inactive account.");
        }
        requireMessagingRole(recipient);
        requireAcceptedConnection(senderId, recipient.getId());

        Message message = new Message();
        message.setConversation(conversation);
        message.setSender(sender);
        message.setText(normalizedText);
        messageRepository.save(message);

        conversation.setUpdatedAt(Instant.now());
        conversationRepository.save(conversation);

        ConversationParticipant senderParticipant = participantRepository
                .findByConversation_IdAndUser_Id(conversationId, senderId)
                .orElseThrow(() -> new ForbiddenException("You are not a participant in this conversation."));
        ConversationParticipant recipientParticipant = participantRepository
                .findOtherParticipant(conversationId, senderId)
                .orElseThrow(() -> new IllegalStateException("Conversation must have two participants."));
        return mapMessage(message, senderId, senderParticipant, recipientParticipant);
    }

    @Transactional
    public Instant markRead(UUID viewerId, UUID conversationId) {
        requireMessagingUser(viewerId);
        requireParticipant(viewerId, conversationId);
        Instant readAt = Instant.now();
        participantRepository.updateLastReadAt(conversationId, viewerId, readAt);
        return participantRepository.findByConversation_IdAndUser_Id(conversationId, viewerId)
                .map(ConversationParticipant::getLastReadAt)
                .orElseThrow(() -> new ForbiddenException("You are not a participant in this conversation."));
    }

    private MessagingDtos.ConversationResponse mapConversation(Conversation conversation, UUID viewerId) {
        ConversationParticipant viewerParticipant = participantRepository
                .findByConversation_IdAndUser_Id(conversation.getId(), viewerId)
                .orElseThrow(() -> new ForbiddenException("You are not a participant in this conversation."));
        ConversationParticipant otherParticipant = participantRepository
                .findOtherParticipant(conversation.getId(), viewerId)
                .orElseThrow(() -> new IllegalStateException("Conversation must have two participants."));
        AppUser peer = otherParticipant.getUser();
        boolean canSend = peer.isActiveAndNotDeleted()
                && isMessagingRole(peer.getRole())
                && connectionRepository.areUsersConnected(viewerId, peer.getId());
        Message latestMessage = messageRepository.findLatest(conversation.getId(), PageRequest.of(0, 1))
                .stream()
                .findFirst()
                .orElse(null);
        MessagingDtos.MessageResponse lastMessage = latestMessage == null
                ? null
                : mapMessage(latestMessage, viewerId, viewerParticipant, otherParticipant);

        return new MessagingDtos.ConversationResponse(
                conversation.getId(),
                new MessagingDtos.ConversationPeerResponse(
                        peer.getId(),
                        peer.getFullName(),
                        peer.getRole(),
                        peer.getAvatarUrl()
                ),
                canSend,
                lastMessage,
                messageRepository.countUnread(
                        conversation.getId(),
                        viewerId,
                        viewerParticipant.getLastReadAt()
                ),
                messageRepository.countByConversation_Id(conversation.getId()),
                conversation.getUpdatedAt()
        );
    }

    private MessagingDtos.MessageResponse mapMessage(
            Message message,
            UUID viewerId,
            ConversationParticipant viewerParticipant,
            ConversationParticipant otherParticipant
    ) {
        Instant readAt = message.getSender().getId().equals(viewerId)
                ? otherParticipant.getLastReadAt()
                : viewerParticipant.getLastReadAt();
        if (readAt != null && readAt.isBefore(message.getCreatedAt())) {
            readAt = null;
        }
        return new MessagingDtos.MessageResponse(
                message.getId(),
                message.getConversation().getId(),
                message.getSender().getId(),
                message.getSender().getFullName(),
                message.getSender().getRole(),
                message.getText(),
                message.getCreatedAt(),
                readAt
        );
    }

    private Conversation requireParticipant(UUID viewerId, UUID conversationId) {
        Conversation conversation = conversationRepository.findByIdWithUsers(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation not found."));
        if (!conversation.involves(viewerId)
                || !participantRepository.existsByConversation_IdAndUser_Id(conversationId, viewerId)) {
            throw new ForbiddenException("You are not a participant in this conversation.");
        }
        return conversation;
    }

    private void saveParticipant(Conversation conversation, AppUser user) {
        ConversationParticipant participant = new ConversationParticipant();
        participant.setConversation(conversation);
        participant.setUser(user);
        participantRepository.save(participant);
    }

    private AppUser requireMessagingUser(UUID userId) {
        AppUser user = appUserRepository.findById(userId)
                .filter(AppUser::isActiveAndNotDeleted)
                .orElseThrow(() -> new ResourceNotFoundException("User account not found."));
        requireMessagingRole(user);
        return user;
    }

    private void requireMessagingRole(AppUser user) {
        if (!isMessagingRole(user.getRole())) {
            throw new ForbiddenException("Only Student and Alumni accounts can use direct messaging.");
        }
    }

    private boolean isMessagingRole(UserRole role) {
        return role == UserRole.STUDENT || role == UserRole.ALUMNI;
    }

    private void requireAcceptedConnection(UUID userA, UUID userB) {
        if (connectionRepository.findConnectedBetweenUsersForUpdate(userA, userB).isEmpty()) {
            throw new ForbiddenException("An accepted connection is required to message this user.");
        }
    }

    private void validatePage(int page, int size) {
        if (page < 0 || size < 1 || size > MAX_PAGE_SIZE) {
            throw new BadRequestException("Message history page must be non-negative and page size must be between 1 and 100.");
        }
    }

    private static int compareUuid(UUID first, UUID second) {
        int mostSignificant = Long.compareUnsigned(first.getMostSignificantBits(), second.getMostSignificantBits());
        return mostSignificant != 0
                ? mostSignificant
                : Long.compareUnsigned(first.getLeastSignificantBits(), second.getLeastSignificantBits());
    }
}
