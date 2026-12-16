package com.vistara.admin.dto;

import java.util.List;

public record StudentVerificationListResponse(
        List<StudentVerificationItemResponse> content,
        int page,
        int size,
        long totalElements,
        int totalPages,
        StudentVerificationStatsResponse stats
) {
}
