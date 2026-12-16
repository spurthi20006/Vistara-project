package com.vistara.admin.dto;

import com.vistara.user.UserRole;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record AdminUpdateUserRequest(
        @NotBlank(message = "Full name is required.")
        @Size(min = 2, max = 150)
        String fullName,

        @NotNull(message = "Role is required.")
        UserRole role,

        String branchCode,
        @Size(max = 50) String academicYear,
        Integer graduationYear,
        @Pattern(regexp = "^[A-Za-z0-9]{5,20}$", message = "Enter a valid USN (5-20 alphanumeric characters).")
        String usn,
        @Size(max = 150) String company,
        @Size(max = 150) String jobRole
) {
}
