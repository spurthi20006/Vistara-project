package com.vistara.admin.dto;

import com.vistara.profile.StudentVerificationStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record UpdateStudentVerificationRequest(
        @NotNull(message = "Verification status is required.")
        StudentVerificationStatus verificationStatus,

        @Size(max = 500)
        String reason
) {
}
