package com.vistara.admin.dto;

import com.vistara.admin.AuditLog;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

public record AuditLogDto(
        UUID id,
        String actionType,
        UUID adminUserId,
        String adminName,
        String adminEmail,
        String targetEntityType,
        UUID targetId,
        String targetEmail,
        String targetRole,
        String reason,
        Map<String, Object> details,
        Instant createdAt
) {
    public static AuditLogDto from(AuditLog log) {
        return new AuditLogDto(
                log.getId(),
                log.getActionType(),
                log.getAdminUser().getId(),
                log.getAdminUser().getFullName(),
                log.getAdminUser().getEmail(),
                log.getTargetEntityType(),
                log.getTargetId(),
                log.getTargetEmail(),
                log.getTargetRole(),
                log.getReason(),
                log.getDetailsJson(),
                log.getCreatedAt()
        );
    }
}
