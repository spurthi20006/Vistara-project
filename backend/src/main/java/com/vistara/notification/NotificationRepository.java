package com.vistara.notification;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.Optional;
import java.util.UUID;

public interface NotificationRepository extends JpaRepository<Notification, UUID> {

    Page<Notification> findAllByRecipientUserIdOrderByCreatedAtDesc(UUID recipientUserId, Pageable pageable);

    @Query("""
            SELECT n FROM Notification n
            WHERE n.recipientUser.id = :recipientUserId
              AND (:unreadOnly = false OR n.read = false)
              AND (:filterByType = false OR n.notificationType IN :notificationTypes)
            ORDER BY n.createdAt DESC, n.id DESC
            """)
    Page<Notification> findFilteredForRecipient(
            @Param("recipientUserId") UUID recipientUserId,
            @Param("unreadOnly") boolean unreadOnly,
            @Param("filterByType") boolean filterByType,
            @Param("notificationTypes") Collection<String> notificationTypes,
            Pageable pageable
    );

    long countByRecipientUserIdAndReadFalse(UUID recipientUserId);

    Optional<Notification> findByIdAndRecipientUserId(UUID id, UUID recipientUserId);

    boolean existsByRecipientUserIdAndNotificationTypeInAndActorUserIdAndTargetUrl(
            UUID recipientUserId,
            Collection<String> notificationTypes,
            UUID actorUserId,
            String targetUrl
    );

    boolean existsByNotificationTypeAndTargetUrl(String notificationType, String targetUrl);

    @Modifying
    @Query("UPDATE Notification n SET n.read = true, n.readAt = :readAt WHERE n.recipientUser.id = :recipientUserId AND n.read = false")
    int markAllReadForRecipient(@Param("recipientUserId") UUID recipientUserId, @Param("readAt") Instant readAt);
}
