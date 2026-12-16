package com.vistara.security;

import org.springframework.security.core.AuthenticationException;

/**
 * Thrown when a valid Supabase JWT maps to a suspended or soft-deleted Vistara account.
 */
public class AccountInactiveException extends AuthenticationException {

    public AccountInactiveException(String message) {
        super(message);
    }
}
