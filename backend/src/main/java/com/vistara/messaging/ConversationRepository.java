package com.vistara.messaging;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ConversationRepository extends JpaRepository<Conversation, UUID> {

    @Modifying
    @Query(value = """
            INSERT INTO conversations (id, user_low_id, user_high_id, created_at, updated_at)
            VALUES (:id, :lowId, :highId, NOW(), NOW())
            ON CONFLICT (user_low_id, user_high_id) DO NOTHING
            """, nativeQuery = true)
    int insertIfAbsent(
            @Param("id") UUID id,
            @Param("lowId") UUID lowId,
            @Param("highId") UUID highId
    );

    @Query("""
            SELECT c FROM Conversation c
            JOIN FETCH c.userLow
            JOIN FETCH c.userHigh
            WHERE c.userLow.id = :lowId AND c.userHigh.id = :highId
            """)
    Optional<Conversation> findBetweenUsers(
            @Param("lowId") UUID lowId,
            @Param("highId") UUID highId
    );

    @Query("""
            SELECT DISTINCT c FROM Conversation c
            JOIN FETCH c.userLow
            JOIN FETCH c.userHigh
            JOIN ConversationParticipant participant ON participant.conversation.id = c.id
            WHERE participant.user.id = :userId
            ORDER BY c.updatedAt DESC
            """)
    List<Conversation> findAllForParticipant(@Param("userId") UUID userId);

    @Query("""
            SELECT c FROM Conversation c
            JOIN FETCH c.userLow
            JOIN FETCH c.userHigh
            WHERE c.id = :conversationId
            """)
    Optional<Conversation> findByIdWithUsers(@Param("conversationId") UUID conversationId);
}
