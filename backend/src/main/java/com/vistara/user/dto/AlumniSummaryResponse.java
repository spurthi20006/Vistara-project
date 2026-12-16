package com.vistara.user.dto;

import com.vistara.profile.AlumniProfile;
import com.vistara.profile.AlumniVerificationStatus;

import java.util.List;
import java.util.UUID;

public record AlumniSummaryResponse(
        UUID userId,
        String fullName,
        String avatarUrl,
        String branchCode,
        String branchName,
        Integer graduationYear,
        String company,
        String jobRole,
        String location,
        List<String> skills,
        List<String> mentorshipTopics,
        AlumniVerificationStatus verificationStatus
) {
    public static AlumniSummaryResponse from(AlumniProfile profile) {
        return new AlumniSummaryResponse(
                profile.getUserId(),
                profile.getUser().getFullName(),
                profile.getUser().getAvatarUrl(),
                profile.getBranch().getCode(),
                profile.getBranch().getName(),
                profile.getGraduationYear(),
                profile.getCompany(),
                profile.getJobRole(),
                profile.getLocation(),
                profile.getSkills(),
                profile.getMentorshipTopics(),
                profile.getVerificationStatus()
        );
    }
}
