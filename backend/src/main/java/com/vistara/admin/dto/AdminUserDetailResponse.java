package com.vistara.admin.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.vistara.profile.dto.AlumniProfileDto;
import com.vistara.profile.dto.StudentProfileDto;
import com.vistara.user.AccountStatus;
import com.vistara.user.UserRole;

import java.time.Instant;
import java.util.UUID;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record AdminUserDetailResponse(
        UUID id,
        UUID supabaseUserId,
        String email,
        String fullName,
        UserRole role,
        AccountStatus accountStatus,
        String avatarUrl,
        String suspendedReason,
        Instant suspendedAt,
        UUID suspendedBy,
        Instant deletedAt,
        UUID deletedBy,
        String deletionReason,
        Instant createdAt,
        Instant updatedAt,
        StudentProfileDto studentProfile,
        AlumniProfileDto alumniProfile
) {
}
