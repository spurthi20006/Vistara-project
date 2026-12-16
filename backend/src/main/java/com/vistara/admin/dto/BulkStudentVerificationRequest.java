package com.vistara.admin.dto;

import com.vistara.profile.StudentVerificationStatus;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public record BulkStudentVerificationRequest(
        @NotEmpty(message = "At least one student user ID is required.")
        @Size(max = 200, message = "Cannot update more than 200 students in a single bulk request.")
        List<UUID> userIds,

        @NotNull(message = "Verification status is required.")
        StudentVerificationStatus verificationStatus,

        @Size(max = 500)
        String reason
) {
}
