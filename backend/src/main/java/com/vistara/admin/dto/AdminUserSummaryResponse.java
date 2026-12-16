package com.vistara.admin.dto;

import com.vistara.user.AccountStatus;
import com.vistara.user.UserRole;

import java.time.Instant;
import java.util.UUID;

public record AdminUserSummaryResponse(
        UUID id,
        UUID supabaseUserId,
        String email,
        String fullName,
        UserRole role,
        AccountStatus accountStatus,
        String avatarUrl,
        String branchCode,
        String verificationStatus,
        Instant deletedAt,
        Instant createdAt,
        Instant updatedAt
) {
}
