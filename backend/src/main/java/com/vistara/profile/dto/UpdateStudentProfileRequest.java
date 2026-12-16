package com.vistara.profile.dto;

import com.vistara.profile.TeammateVisibility;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.util.List;

public record UpdateStudentProfileRequest(
        @NotBlank(message = "Full name is required.")
        @Size(min = 2, max = 150)
        String fullName,

        String avatarUrl,

        @Pattern(regexp = "^[A-Za-z0-9]{5,20}$", message = "Enter a valid USN (5-20 alphanumeric characters).")
        String usn,

        @NotBlank(message = "Branch code is required.")
        String branchCode,

        @Size(max = 50)
        String academicYear,

        @Min(2000) @Max(2100)
        Integer graduationYear,

        @Size(max = 2000)
        String bio,

        List<String> skills,
        List<String> interests,
        String linkedinUrl,
        String githubUrl,
        String portfolioUrl,
        boolean lookingForTeam,
        @Size(max = 120) String preferredTrack,
        LocalDate teammateDeadline,
        @Size(max = 1000) String teammateNote,
        TeammateVisibility teammateVisibility,
        List<String> teammateBranches
) {
}
