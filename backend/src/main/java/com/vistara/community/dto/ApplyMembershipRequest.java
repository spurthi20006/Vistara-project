package com.vistara.community.dto;

import jakarta.validation.constraints.Size;

public record ApplyMembershipRequest(
        @Size(max = 500, message = "Application message must not exceed 500 characters.")
        String message
) {
}
