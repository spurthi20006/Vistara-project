package com.vistara.user.dto;

import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentVerificationStatus;

import java.util.List;
import java.util.UUID;

public record StudentSummaryResponse(
        UUID userId,
        String fullName,
        String avatarUrl,
        String usn,
        String branchCode,
        String branchName,
        String academicYear,
        Integer graduationYear,
        String bio,
        List<String> skills,
        boolean lookingForTeam,
        StudentVerificationStatus verificationStatus
) {
    public static StudentSummaryResponse from(StudentProfile profile) {
        return new StudentSummaryResponse(
                profile.getUserId(),
                profile.getUser().getFullName(),
                profile.getUser().getAvatarUrl(),
                profile.getUsn(),
                profile.getBranch().getCode(),
                profile.getBranch().getName(),
                profile.getAcademicYear(),
                profile.getGraduationYear(),
                profile.getBio(),
                profile.getSkills(),
                profile.isLookingForTeam(),
                profile.getVerificationStatus()
        );
    }
}
