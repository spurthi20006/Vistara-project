package com.vistara.admin.dto;

import com.vistara.user.AccountStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record UpdateAccountStatusRequest(
        @NotNull(message = "Account status is required.")
        AccountStatus accountStatus,

        @Size(max = 500)
        String reason
) {
}
