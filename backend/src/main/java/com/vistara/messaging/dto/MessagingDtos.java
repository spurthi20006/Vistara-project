package com.vistara.messaging.dto;

import com.fasterxml.jackson.annotation.JsonAnySetter;
import com.vistara.user.UserRole;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

public final class MessagingDtos {

    private MessagingDtos() {
    }

    public static final class CreateConversationRequest {

        @NotNull
        private UUID targetUserId;

        public UUID targetUserId() {
            return targetUserId;
        }

        public void setTargetUserId(UUID targetUserId) {
            this.targetUserId = targetUserId;
        }

        @JsonAnySetter
        public void rejectUnexpectedField(String name, Object value) {
            throw new IllegalArgumentException("Unexpected conversation request field: " + name);
        }
    }

    public static final class SendMessageRequest {

        @NotBlank
        @Size(max = 5000)
        private String text;

        public String getText() {
            return text;
        }

        public void setText(String text) {
            this.text = text;
        }

        @JsonAnySetter
        public void rejectUnexpectedField(String name, Object value) {
            throw new IllegalArgumentException("Unexpected message request field: " + name);
        }
    }

    public record ConversationPeerResponse(
            UUID userId,
            String fullName,
            UserRole role,
            String avatarUrl
    ) {
    }

    public record MessageResponse(
            UUID id,
            UUID conversationId,
            UUID senderId,
            String senderName,
            UserRole senderRole,
            String text,
            Instant createdAt,
            Instant readAt
    ) {
    }

    public record ConversationResponse(
            UUID id,
            ConversationPeerResponse peer,
            boolean canSend,
            MessageResponse lastMessage,
            long unreadCount,
            long messageCount,
            Instant updatedAt
    ) {
    }
}
