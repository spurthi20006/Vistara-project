package com.vistara.admin.dto;

public record AlumniVerificationStatsResponse(
        long total,
        long pending,
        long approved,
        long rejected
) {
}
