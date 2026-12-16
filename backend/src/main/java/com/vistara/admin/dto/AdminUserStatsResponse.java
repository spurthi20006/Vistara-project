package com.vistara.admin.dto;

public record AdminUserStatsResponse(
        long totalUsers,
        long activeUsers,
        long suspendedUsers,
        long students,
        long alumni,
        long communities,
        long admins
) {
}
