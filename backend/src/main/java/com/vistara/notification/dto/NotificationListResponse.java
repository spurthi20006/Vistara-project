package com.vistara.notification.dto;

import java.util.List;

public record NotificationListResponse(
        List<NotificationDto> content,
        int page,
        int size,
        long totalElements,
        int totalPages,
        long unreadCount
) {
}
