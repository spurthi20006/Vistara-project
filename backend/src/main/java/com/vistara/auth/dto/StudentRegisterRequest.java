package com.vistara.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record StudentRegisterRequest(
        @NotBlank(message = "Full name is required.")
        @Size(min = 2, max = 150, message = "Full name must be between 2 and 150 characters.")
        String fullName,

        @Email(message = "Enter a valid email address.")
        String email,

        @NotBlank(message = "Branch code is required.")
        String branchCode,

        @Min(value = 2000, message = "Graduation year must be valid.")
        @Max(value = 2100, message = "Graduation year must be valid.")
        Integer graduationYear,

        @NotBlank(message = "Academic year is required.")
        @Size(max = 50, message = "Academic year must not exceed 50 characters.")
        String academicYear,

        @Pattern(regexp = "^[A-Za-z0-9]{5,20}$", message = "Enter a valid USN (5-20 alphanumeric characters).")
        String usn,

        @Size(max = 120) String utmSource,
        @Size(max = 120) String utmMedium,
        @Size(max = 120) String utmCampaign
) {
}
