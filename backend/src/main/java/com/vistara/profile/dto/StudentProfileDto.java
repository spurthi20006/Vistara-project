package com.vistara.profile.dto;

import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentVerificationStatus;
import com.vistara.profile.TeammateVisibility;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record StudentProfileDto(
        UUID userId,
        String fullName,
        String email,
        String avatarUrl,
        String usn,
        String branchCode,
        String branchName,
        String academicYear,
        Integer graduationYear,
        String bio,
        List<String> skills,
        List<String> interests,
        String linkedinUrl,
        String githubUrl,
        String portfolioUrl,
        String resumeUrl,
        String resumeFileName,
        boolean lookingForTeam,
        String preferredTrack,
        LocalDate teammateDeadline,
        String teammateNote,
        TeammateVisibility teammateVisibility,
        List<String> teammateBranches,
        StudentVerificationStatus verificationStatus,
        List<StudentCertificateDto> certificates,
        List<StudentExperienceDto> experiences,
        Instant updatedAt
) {
    public static StudentProfileDto from(
            StudentProfile profile,
            List<StudentCertificateDto> certificates,
            List<StudentExperienceDto> experiences,
            boolean includeTeammateDetails
    ) {
        return new StudentProfileDto(
                profile.getUserId(),
                profile.getUser().getFullName(),
                profile.getUser().getEmail(),
                profile.getUser().getAvatarUrl(),
                profile.getUsn(),
                profile.getBranch().getCode(),
                profile.getBranch().getName(),
                profile.getAcademicYear(),
                profile.getGraduationYear(),
                profile.getBio(),
                profile.getSkills(),
                profile.getInterests(),
                profile.getLinkedinUrl(),
                profile.getGithubUrl(),
                profile.getPortfolioUrl(),
                profile.getResumeUrl(),
                profile.getResumeFileName(),
                includeTeammateDetails && profile.isLookingForTeam(),
                includeTeammateDetails ? profile.getPreferredTrack() : null,
                includeTeammateDetails ? profile.getTeammateDeadline() : null,
                includeTeammateDetails ? profile.getTeammateNote() : null,
                profile.getTeammateVisibility(),
                includeTeammateDetails ? profile.getTeammateBranches() : List.of(),
                profile.getVerificationStatus(),
                certificates,
                experiences,
                profile.getUpdatedAt()
        );
    }
}
