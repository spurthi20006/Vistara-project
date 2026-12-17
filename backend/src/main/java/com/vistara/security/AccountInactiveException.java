package com.vistara.security;

import org.springframework.security.core.AuthenticationException;

/**
 * Thrown when a valid Supabase JWT maps to a suspended or soft-deleted Vistara account.
 */
public class AccountInactiveException extends AuthenticationException {

    private final String errorCode;
    private final String reason;

    public AccountInactiveException(String message) {
        this("ACCOUNT_INACTIVE", message, null);
    }

    public AccountInactiveException(String errorCode, String message, String reason) {
        super(message);
        this.errorCode = errorCode;
        this.reason = reason;
    }

    public static AccountInactiveException deleted(String reason) {
        String trimmedReason = reason != null && !reason.isBlank() ? reason.trim() : null;
        return new AccountInactiveException(
                "ACCOUNT_DELETED",
                "Your Vistara account has been deactivated by an administrator.",
                trimmedReason
        );
    }

    public String getErrorCode() {
        return errorCode;
    }

    public String getReason() {
        return reason;
    }
}
