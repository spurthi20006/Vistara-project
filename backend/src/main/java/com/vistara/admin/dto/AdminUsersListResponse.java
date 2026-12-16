package com.vistara.admin.dto;

import java.util.List;

public record AdminUsersListResponse(
        List<AdminUserSummaryResponse> content,
        int page,
        int size,
        long totalElements,
        int totalPages,
        AdminUserStatsResponse stats
) {
}
