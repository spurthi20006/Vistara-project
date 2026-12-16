package com.vistara.admin.dto;

public record StudentVerificationStatsResponse(
        long total,
        long verified,
        long unverified
) {
}
