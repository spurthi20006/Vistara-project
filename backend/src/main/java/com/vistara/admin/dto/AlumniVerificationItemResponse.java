package com.vistara.admin.dto;

import com.vistara.profile.AlumniProfile;
import com.vistara.profile.AlumniVerificationStatus;
import com.vistara.user.AccountStatus;

import java.time.Instant;
import java.util.UUID;

public record AlumniVerificationItemResponse(
        UUID userId,
        String fullName,
        String email,
        String avatarUrl,
        String usn,
        String branchCode,
        String branchName,
        Integer graduationYear,
        String company,
        String jobRole,
        String linkedinUrl,
        String verificationNote,
        AlumniVerificationStatus verificationStatus,
        Instant submittedAt,
        Instant verifiedAt,
        UUID verifiedBy,
        String verificationReason,
        AccountStatus accountStatus
) {
    public static AlumniVerificationItemResponse from(AlumniProfile profile) {
        return new AlumniVerificationItemResponse(
                profile.getUserId(),
                profile.getUser().getFullName(),
                profile.getUser().getEmail(),
                profile.getUser().getAvatarUrl(),
                profile.getUsn(),
                profile.getBranch().getCode(),
                profile.getBranch().getName(),
                profile.getGraduationYear(),
                profile.getCompany(),
                profile.getJobRole(),
                profile.getLinkedinUrl(),
                profile.getVerificationNote(),
                profile.getVerificationStatus(),
                profile.getSubmittedAt(),
                profile.getVerifiedAt(),
                profile.getVerifiedBy(),
                profile.getVerificationReason(),
                profile.getUser().getAccountStatus()
        );
    }
}
