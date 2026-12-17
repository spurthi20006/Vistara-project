package com.vistara.notification;

import com.vistara.notification.dto.NotificationDto;
import com.vistara.notification.dto.NotificationListResponse;
import com.vistara.notification.dto.UnreadCountResponse;
import com.vistara.security.VistaraUserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/notifications")
@PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY')")
@RequiredArgsConstructor
@Tag(name = "Notifications", description = "Owner-scoped notifications inbox")
public class NotificationController {

    private final NotificationService notificationService;

    @GetMapping
    @Operation(summary = "List notifications for authenticated user")
    public ResponseEntity<NotificationListResponse> listNotifications(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "false") boolean unreadOnly,
            @RequestParam(required = false) String type
    ) {
        if (!unreadOnly && !StringUtils.hasText(type)) {
            return ResponseEntity.ok(notificationService.listForUser(principal.appUserId(), page, size));
        }
        return ResponseEntity.ok(notificationService.listForUser(principal.appUserId(), page, size, unreadOnly, type));
    }

    @GetMapping("/unread-count")
    @Operation(summary = "Get unread notification count for authenticated user")
    public ResponseEntity<UnreadCountResponse> getUnreadCount(
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(notificationService.getUnreadCount(principal.appUserId()));
    }

    @PatchMapping("/{id}/read")
    @Operation(summary = "Mark a notification as read")
    public ResponseEntity<NotificationDto> markRead(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID id
    ) {
        return ResponseEntity.ok(notificationService.markRead(principal.appUserId(), id));
    }

    @PostMapping("/read-all")
    @Operation(summary = "Mark all notifications as read")
    public ResponseEntity<Map<String, Integer>> markAllRead(
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        int updated = notificationService.markAllRead(principal.appUserId());
        return ResponseEntity.ok(Map.of("updatedCount", updated));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete a notification")
    public ResponseEntity<Void> deleteNotification(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID id
    ) {
        notificationService.delete(principal.appUserId(), id);
        return ResponseEntity.noContent().build();
    }
}
