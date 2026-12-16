package com.vistara.admin.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record UpdateAlumniVerificationRequest(
        @NotNull(message = "Verification action is required.")
        Action action,

        @Size(max = 500)
        String reason
) {
    public enum Action {
        APPROVE,
        REJECT
    }
}
