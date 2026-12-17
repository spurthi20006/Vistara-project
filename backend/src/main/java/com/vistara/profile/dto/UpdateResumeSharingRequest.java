package com.vistara.profile.dto;

import jakarta.validation.constraints.NotNull;

public record UpdateResumeSharingRequest(
        @NotNull(message = "allowAlumniAccess is required.")
        Boolean allowAlumniAccess
) {
}
