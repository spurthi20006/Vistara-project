package com.vistara.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record AlumniRegisterRequest(
        @NotBlank(message = "Full name is required.")
        @Size(min = 2, max = 150, message = "Full name must be between 2 and 150 characters.")
        String fullName,

        @Email(message = "Enter a valid email address.")
        String email,

        @NotBlank(message = "Branch code is required.")
        String branchCode,

        @NotNull(message = "Graduation year is required.")
        @Min(value = 1970, message = "Graduation year must be valid.")
        @Max(value = 2100, message = "Graduation year must be valid.")
        Integer graduationYear,

        @NotBlank(message = "Company is required.")
        @Size(max = 150, message = "Company must not exceed 150 characters.")
        String company,

        @NotBlank(message = "Job role is required.")
        @Size(max = 150, message = "Job role must not exceed 150 characters.")
        String jobRole,

        @Pattern(regexp = "^[A-Za-z0-9]{5,20}$", message = "Enter a valid USN (5-20 alphanumeric characters).")
        String usn,

        @Size(max = 500) String linkedinUrl,
        @Size(max = 1000) String verificationNote,
        @Size(max = 120) String utmSource,
        @Size(max = 120) String utmMedium,
        @Size(max = 120) String utmCampaign
) {
}
