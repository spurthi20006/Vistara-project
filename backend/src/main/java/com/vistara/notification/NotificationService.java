package com.vistara.notification;

import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.notification.dto.NotificationDto;
import com.vistara.notification.dto.NotificationListResponse;
import com.vistara.user.AppUserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class NotificationService {

    private final NotificationRepository notificationRepository;
    private final AppUserRepository appUserRepository;

    @Transactional
    public NotificationDto notifyUser(
            UUID recipientUserId,
            String notificationType,
            String title,
            String description,
            UUID actorUserId,
            UUID communityId,
            String targetUrl
    ) {
        Notification notification = new Notification();
        notification.setRecipientUser(appUserRepository.getReferenceById(recipientUserId));
        notification.setNotificationType(notificationType);
        notification.setTitle(title);
        notification.setDescription(description);
        notification.setActorUserId(actorUserId);
        notification.setCommunityId(communityId);
        notification.setTargetUrl(targetUrl);
        notification.setRead(false);
        return NotificationDto.from(notificationRepository.save(notification));
    }

    @Transactional(readOnly = true)
    public NotificationListResponse listForUser(UUID recipientUserId, int page, int size) {
        Pageable pageable = PageRequest.of(Math.max(page, 0), size <= 0 ? 20 : Math.min(size, 100));
        Page<Notification> result = notificationRepository.findAllByRecipientUserIdOrderByCreatedAtDesc(
                recipientUserId,
                pageable
        );
        long unreadCount = notificationRepository.countByRecipientUserIdAndReadFalse(recipientUserId);

        return new NotificationListResponse(
                result.getContent().stream().map(NotificationDto::from).toList(),
                result.getNumber(),
                result.getSize(),
                result.getTotalElements(),
                result.getTotalPages(),
                unreadCount
        );
    }

    @Transactional
    public NotificationDto markRead(UUID recipientUserId, UUID notificationId) {
        Notification notification = notificationRepository.findByIdAndRecipientUserId(notificationId, recipientUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Notification not found."));
        if (!notification.isRead()) {
            notification.setRead(true);
            notification = notificationRepository.save(notification);
        }
        return NotificationDto.from(notification);
    }

    @Transactional
    public int markAllRead(UUID recipientUserId) {
        return notificationRepository.markAllReadForRecipient(recipientUserId);
    }

    @Transactional
    public void delete(UUID recipientUserId, UUID notificationId) {
        Notification notification = notificationRepository.findByIdAndRecipientUserId(notificationId, recipientUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Notification not found."));
        notificationRepository.delete(notification);
    }
}
