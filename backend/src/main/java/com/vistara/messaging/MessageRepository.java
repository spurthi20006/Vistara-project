package com.vistara.messaging;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface MessageRepository extends JpaRepository<Message, UUID> {

    @Query("""
            SELECT message FROM Message message
            WHERE message.conversation.id = :conversationId
            ORDER BY message.createdAt DESC, message.id DESC
            """)
    Page<Message> findHistory(
            @Param("conversationId") UUID conversationId,
            Pageable pageable
    );

    @Query("""
            SELECT message FROM Message message
            WHERE message.conversation.id = :conversationId
            ORDER BY message.createdAt DESC, message.id DESC
            """)
    List<Message> findLatest(@Param("conversationId") UUID conversationId, Pageable pageable);

    long countByConversation_Id(UUID conversationId);

    long countByConversation_IdAndSender_IdNot(UUID conversationId, UUID senderUserId);

    long countByConversation_IdAndSender_IdNotAndCreatedAtAfter(
            UUID conversationId,
            UUID senderUserId,
            Instant lastReadAt
    );

    default long countUnread(UUID conversationId, UUID userId, Instant lastReadAt) {
        return lastReadAt == null
                ? countByConversation_IdAndSender_IdNot(conversationId, userId)
                : countByConversation_IdAndSender_IdNotAndCreatedAtAfter(conversationId, userId, lastReadAt);
    }
}
