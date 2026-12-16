package com.vistara.profile.dto;

import com.vistara.profile.AlumniProfile;
import com.vistara.profile.AlumniVerificationStatus;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record AlumniProfileDto(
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
        String location,
        String bio,
        List<String> skills,
        List<String> mentorshipTopics,
        String linkedinUrl,
        String githubUrl,
        String portfolioUrl,
        AlumniVerificationStatus verificationStatus,
        String verificationNote,
        Instant submittedAt,
        Instant updatedAt
) {
    public static AlumniProfileDto from(AlumniProfile profile) {
        return new AlumniProfileDto(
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
                profile.getLocation(),
                profile.getBio(),
                profile.getSkills(),
                profile.getMentorshipTopics(),
                profile.getLinkedinUrl(),
                profile.getGithubUrl(),
                profile.getPortfolioUrl(),
                profile.getVerificationStatus(),
                profile.getVerificationNote(),
                profile.getSubmittedAt(),
                profile.getUpdatedAt()
        );
    }
}
