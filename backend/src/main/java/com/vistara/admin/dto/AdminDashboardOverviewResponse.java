package com.vistara.admin.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record AdminDashboardOverviewResponse(
        UserStats users,
        VerificationStats verifications,
        CommunityStats communities,
        ActivityStats activity,
        List<RecentAuditLogItem> recentAuditLogs
) {
    public AdminDashboardOverviewResponse {
        recentAuditLogs = recentAuditLogs == null ? List.of() : List.copyOf(recentAuditLogs);
    }

    public record UserStats(
            long totalRegistered,
            long nonDeleted,
            long active,
            long suspended,
            long deleted,
            RoleCounts byRole
    ) {
    }

    public record RoleCounts(
            long student,
            long alumni,
            long community,
            long admin
    ) {
    }

    public record VerificationStats(
            StudentVerificationCounts students,
            AlumniVerificationCounts alumni
    ) {
    }

    public record StudentVerificationCounts(
            long total,
            long verified,
            long unverified
    ) {
    }

    public record AlumniVerificationCounts(
            long total,
            long pending,
            long approved,
            long rejected
    ) {
    }

    public record CommunityStats(
            long total,
            long active,
            CommunityRequestCounts requests
    ) {
    }

    public record CommunityRequestCounts(
            long pending,
            long approved,
            long rejected
    ) {
    }

    public record ActivityStats(
            long publishedPosts,
            long publishedQuestions,
            long publishedAnswers,
            long activeProjects,
            long acceptedConnections
    ) {
    }

    public record RecentAuditLogItem(
            UUID id,
            String actionType,
            String adminName,
            String adminEmail,
            String targetEntityType,
            UUID targetId,
            String targetEmail,
            String targetRole,
            String reason,
            Instant createdAt
    ) {
        public static RecentAuditLogItem from(AuditLogDto dto) {
            return new RecentAuditLogItem(
                    dto.id(),
                    dto.actionType(),
                    dto.adminName(),
                    dto.adminEmail(),
                    dto.targetEntityType(),
                    dto.targetId(),
                    dto.targetEmail(),
                    dto.targetRole(),
                    dto.reason(),
                    dto.createdAt()
            );
        }
    }
}
