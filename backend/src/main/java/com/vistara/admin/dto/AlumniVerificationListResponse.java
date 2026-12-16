package com.vistara.admin.dto;

import java.util.List;

public record AlumniVerificationListResponse(
        List<AlumniVerificationItemResponse> content,
        int page,
        int size,
        long totalElements,
        int totalPages,
        AlumniVerificationStatsResponse stats
) {
}
