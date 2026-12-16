package com.vistara.admin.dto;

import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentVerificationStatus;
import com.vistara.user.AccountStatus;

import java.time.Instant;
import java.util.UUID;

public record StudentVerificationItemResponse(
        UUID userId,
        String fullName,
        String email,
        String avatarUrl,
        String usn,
        String branchCode,
        String branchName,
        String academicYear,
        Integer graduationYear,
        StudentVerificationStatus verificationStatus,
        Instant verifiedAt,
        UUID verifiedBy,
        String verificationReason,
        AccountStatus accountStatus
) {
    public static StudentVerificationItemResponse from(StudentProfile profile) {
        return new StudentVerificationItemResponse(
                profile.getUserId(),
                profile.getUser().getFullName(),
                profile.getUser().getEmail(),
                profile.getUser().getAvatarUrl(),
                profile.getUsn(),
                profile.getBranch().getCode(),
                profile.getBranch().getName(),
                profile.getAcademicYear(),
                profile.getGraduationYear(),
                profile.getVerificationStatus(),
                profile.getVerifiedAt(),
                profile.getVerifiedBy(),
                profile.getVerificationReason(),
                profile.getUser().getAccountStatus()
        );
    }
}
