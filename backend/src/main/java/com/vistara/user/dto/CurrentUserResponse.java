package com.vistara.user.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.vistara.profile.dto.AlumniProfileDto;
import com.vistara.profile.dto.StudentProfileDto;
import com.vistara.user.AccountStatus;
import com.vistara.user.UserRole;

import java.time.Instant;
import java.util.UUID;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record CurrentUserResponse(
        UUID id,
        UUID supabaseUserId,
        String email,
        String fullName,
        UserRole role,
        AccountStatus accountStatus,
        String avatarUrl,
        Instant createdAt,
        UUID communityId,
        StudentProfileDto studentProfile,
        AlumniProfileDto alumniProfile
) {
    public CurrentUserResponse(
            UUID id,
            UUID supabaseUserId,
            String email,
            String fullName,
            UserRole role,
            AccountStatus accountStatus,
            String avatarUrl,
            Instant createdAt,
            StudentProfileDto studentProfile,
            AlumniProfileDto alumniProfile
    ) {
        this(id, supabaseUserId, email, fullName, role, accountStatus, avatarUrl, createdAt, null, studentProfile, alumniProfile);
    }
}
