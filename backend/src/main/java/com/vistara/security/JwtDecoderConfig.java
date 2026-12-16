package com.vistara.security;

import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestOperations;

import java.time.Duration;

/**
 * Configures Spring Security's {@link JwtDecoder} to verify Supabase ES256 JWTs
 * against the remote JWKS endpoint with automatic key rotation support.
 */
@Configuration
public class JwtDecoderConfig {

    @Bean
    @ConditionalOnMissingBean(JwtDecoder.class)
    public JwtDecoder jwtDecoder(SupabaseJwtProperties properties, RestTemplateBuilder restTemplateBuilder) {
        if (!StringUtils.hasText(properties.getJwksUri())) {
            throw new IllegalStateException(
                    "SUPABASE_JWKS_URI (vistara.security.jwt.jwks-uri) must be configured for JWT verification."
            );
        }
        if (!StringUtils.hasText(properties.getIssuerUri())) {
            throw new IllegalStateException(
                    "SUPABASE_JWT_ISSUER_URI (vistara.security.jwt.issuer-uri) must be configured for JWT verification."
            );
        }

        RestOperations jwkRestOperations = restTemplateBuilder
                .connectTimeout(Duration.ofMillis(properties.getJwkConnectTimeoutMs()))
                .readTimeout(Duration.ofMillis(properties.getJwkReadTimeoutMs()))
                .build();

        // Nimbus RemoteJWKSet caches keys and re-fetches from the JWKS URI when an unknown kid appears (key rotation).
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withJwkSetUri(properties.getJwksUri())
                .jwsAlgorithm(SignatureAlgorithm.ES256)
                .restOperations(jwkRestOperations)
                .build();

        // createDefaultWithIssuer includes JwtTimestampValidator (exp/nbf) and JwtIssuerValidator (iss).
        OAuth2TokenValidator<Jwt> defaultWithIssuer = JwtValidators.createDefaultWithIssuer(properties.getIssuerUri());
        OAuth2TokenValidator<Jwt> audienceValidator = new AudienceValidator(properties.getAudience());
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(defaultWithIssuer, audienceValidator));

        return decoder;
    }
}
