package com.vistara.security;

import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

import java.util.Collection;

/**
 * {@link JwtAuthenticationToken} carrying a resolved {@link VistaraUserPrincipal}.
 */
public class VistaraAuthenticationToken extends JwtAuthenticationToken {

    private final VistaraUserPrincipal principal;

    public VistaraAuthenticationToken(
            Jwt jwt,
            Collection<? extends GrantedAuthority> authorities,
            VistaraUserPrincipal principal
    ) {
        super(jwt, authorities, principal.supabaseUserId().toString());
        this.principal = principal;
    }

    @Override
    public Object getPrincipal() {
        return principal;
    }
}
