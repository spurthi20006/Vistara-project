package com.vistara.admin.dto;

import com.vistara.profile.StudentVerificationStatus;

public record BulkVerificationResultResponse(
        int updatedCount,
        StudentVerificationStatus verificationStatus
) {
}
