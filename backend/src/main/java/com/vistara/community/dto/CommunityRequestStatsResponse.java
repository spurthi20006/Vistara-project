package com.vistara.community.dto;

public record CommunityRequestStatsResponse(
        long total,
        long pending,
        long approved,
        long rejected
) {
}
