package com.vistara.security;

import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Converts a validated Supabase {@link Jwt} into a {@link VistaraAuthenticationToken}.
 * Loads authoritative Vistara role and account status from {@code app_users} in PostgreSQL,
 * ignoring any client-editable role claims in the JWT.
 */
@Component
@RequiredArgsConstructor
public class SupabaseJwtAuthenticationConverter implements Converter<Jwt, AbstractAuthenticationToken> {

    private final AppUserRepository appUserRepository;

    @Override
    public AbstractAuthenticationToken convert(Jwt jwt) {
        String subject = jwt.getSubject();
        if (!StringUtils.hasText(subject)) {
            throw new BadJwtException("JWT token is missing required 'sub' claim.");
        }

        UUID supabaseUserId;
        try {
            supabaseUserId = UUID.fromString(subject);
        } catch (IllegalArgumentException ex) {
            throw new BadJwtException("JWT 'sub' claim is not a valid UUID.", ex);
        }

        Optional<AppUser> existingUser = appUserRepository.findBySupabaseUserId(supabaseUserId);
        if (existingUser.isEmpty()) {
            VistaraUserPrincipal unregistered = new VistaraUserPrincipal(
                    null,
                    supabaseUserId,
                    jwt.getClaimAsString("email"),
                    null,
                    null
            );
            List<GrantedAuthority> authorities = List.of(new SimpleGrantedAuthority("ROLE_UNREGISTERED"));
            return new VistaraAuthenticationToken(jwt, authorities, unregistered);
        }

        AppUser user = existingUser.get();
        if (user.getDeletedAt() != null) {
            throw new AccountInactiveException("This account has been deactivated.");
        }
        if (!user.isActiveAndNotDeleted()) {
            throw new AccountInactiveException("This account has been suspended.");
        }

        VistaraUserPrincipal principal = new VistaraUserPrincipal(
                user.getId(),
                user.getSupabaseUserId(),
                user.getEmail(),
                user.getRole(),
                user.getAccountStatus()
        );
        List<GrantedAuthority> authorities = List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole().name()));
        return new VistaraAuthenticationToken(jwt, authorities, principal);
    }
}
