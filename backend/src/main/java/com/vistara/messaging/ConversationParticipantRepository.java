package com.vistara.messaging;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface ConversationParticipantRepository extends JpaRepository<ConversationParticipant, UUID> {

    boolean existsByConversation_IdAndUser_Id(UUID conversationId, UUID userId);

    Optional<ConversationParticipant> findByConversation_IdAndUser_Id(UUID conversationId, UUID userId);

    @Query("""
            SELECT participant FROM ConversationParticipant participant
            JOIN FETCH participant.user
            WHERE participant.conversation.id = :conversationId
              AND participant.user.id <> :userId
            """)
    Optional<ConversationParticipant> findOtherParticipant(
            @Param("conversationId") UUID conversationId,
            @Param("userId") UUID userId
    );

    @Modifying
    @Query("""
            UPDATE ConversationParticipant participant
            SET participant.lastReadAt = :readAt
            WHERE participant.conversation.id = :conversationId
              AND participant.user.id = :userId
              AND (participant.lastReadAt IS NULL OR participant.lastReadAt < :readAt)
            """)
    int updateLastReadAt(
            @Param("conversationId") UUID conversationId,
            @Param("userId") UUID userId,
            @Param("readAt") Instant readAt
    );
}
