package com.vistara.notification.dto;

import com.vistara.notification.Notification;
import com.vistara.notification.NotificationType;

import java.time.Instant;
import java.util.UUID;

public record NotificationDto(
        UUID id,
        String notificationType,
        String title,
        String description,
        UUID actorUserId,
        UUID communityId,
        String targetUrl,
        boolean read,
        Instant createdAt
) {
    public static NotificationDto from(Notification entity) {
        return new NotificationDto(
                entity.getId(),
                NotificationType.normalizeForRead(entity.getNotificationType()),
                entity.getTitle(),
                entity.getDescription(),
                entity.getActorUserId(),
                entity.getCommunityId(),
                entity.getTargetUrl(),
                entity.isRead(),
                entity.getCreatedAt()
        );
    }
}
