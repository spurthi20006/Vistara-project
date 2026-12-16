package com.vistara.admin.dto;

import jakarta.validation.constraints.Size;

public record DeleteUserRequest(
        @Size(max = 500)
        String reason
) {
}
