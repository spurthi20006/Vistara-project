package com.vistara.community.dto;

import java.util.List;

public record AdminCommunityRequestListResponse(
        List<CommunityRequestDetailResponse> content,
        int page,
        int size,
        long totalElements,
        int totalPages,
        CommunityRequestStatsResponse stats
) {
}
