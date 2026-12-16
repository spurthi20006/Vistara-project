package com.vistara.security;

import com.vistara.user.AccountStatus;
import com.vistara.user.UserRole;

import java.util.UUID;

/**
 * Authenticated Vistara principal resolved from a validated Supabase JWT and {@code app_users}.
 */
public record VistaraUserPrincipal(
        UUID appUserId,
        UUID supabaseUserId,
        String email,
        UserRole role,
        AccountStatus accountStatus
) {
    public boolean isRegistered() {
        return appUserId != null && role != null;
    }
}
