package com.vistara.security;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configuration properties for Supabase OAuth2 Resource Server JWT verification.
 * Never holds the Supabase service role key; verification relies solely on public JWKS and issuer metadata.
 */
@Getter
@Setter
@ConfigurationProperties(prefix = "vistara.security.jwt")
public class SupabaseJwtProperties {

    private String issuerUri;
    private String jwksUri;
    private String audience = "authenticated";
    private int jwkConnectTimeoutMs = 5000;
    private int jwkReadTimeoutMs = 5000;
}
