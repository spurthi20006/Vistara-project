package com.vistara.profile.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;

public record UpdateAlumniProfileRequest(
        @NotBlank(message = "Full name is required.")
        @Size(min = 2, max = 150)
        String fullName,

        String avatarUrl,

        @Pattern(regexp = "^[A-Za-z0-9]{5,20}$", message = "Enter a valid USN (5-20 alphanumeric characters).")
        String usn,

        @NotBlank(message = "Branch code is required.")
        String branchCode,

        @NotNull(message = "Graduation year is required.")
        @Min(1970) @Max(2100)
        Integer graduationYear,

        @NotBlank(message = "Company is required.")
        @Size(max = 150)
        String company,

        @NotBlank(message = "Job role is required.")
        @Size(max = 150)
        String jobRole,

        @Size(max = 150)
        String location,

        @Size(max = 2000)
        String bio,

        List<String> skills,
        List<String> mentorshipTopics,
        String linkedinUrl,
        String githubUrl,
        String portfolioUrl
) {
}
