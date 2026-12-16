package com.vistara.security;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.ECDSASigner;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.KeyUse;
import com.nimbusds.jose.jwk.gen.ECKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidationException;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SupabaseJwtDecoderTest {

    private static final String ISSUER = "https://example.supabase.co/auth/v1";
    private static final String AUDIENCE = "authenticated";

    private static HttpServer jwksServer;
    private static ECKey primaryKey;
    private static ECKey rotatedKey;
    private static AtomicReference<JWKSet> activeJwkSet;
    private static JwtDecoder jwtDecoder;

    @BeforeAll
    static void startMockJwksServer() throws Exception {
        primaryKey = new ECKeyGenerator(Curve.P_256)
                .keyID("ec-key-1")
                .keyUse(KeyUse.SIGNATURE)
                .algorithm(JWSAlgorithm.ES256)
                .generate();

        rotatedKey = new ECKeyGenerator(Curve.P_256)
                .keyID("ec-key-2")
                .keyUse(KeyUse.SIGNATURE)
                .algorithm(JWSAlgorithm.ES256)
                .generate();

        activeJwkSet = new AtomicReference<>(new JWKSet(primaryKey.toPublicJWK()));

        jwksServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        jwksServer.createContext("/auth/v1/.well-known/jwks.json", exchange -> {
            byte[] payload = activeJwkSet.get().toString().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, payload.length);
            exchange.getResponseBody().write(payload);
            exchange.close();
        });
        jwksServer.start();

        int port = jwksServer.getAddress().getPort();
        SupabaseJwtProperties props = new SupabaseJwtProperties();
        props.setIssuerUri(ISSUER);
        props.setJwksUri("http://127.0.0.1:" + port + "/auth/v1/.well-known/jwks.json");
        props.setAudience(AUDIENCE);

        jwtDecoder = new JwtDecoderConfig().jwtDecoder(props, new RestTemplateBuilder());
    }

    @AfterAll
    static void stopMockJwksServer() {
        if (jwksServer != null) {
            jwksServer.stop(0);
        }
    }

    @Test
    void decodesValidEs256TokenAndHandlesKeyRotation() throws Exception {
        activeJwkSet.set(new JWKSet(primaryKey.toPublicJWK()));
        String userId = UUID.randomUUID().toString();
        String token1 = signEs256(primaryKey, userId, ISSUER, List.of(AUDIENCE), Instant.now().plusSeconds(300));

        Jwt decoded1 = jwtDecoder.decode(token1);
        assertThat(decoded1.getSubject()).isEqualTo(userId);
        assertThat(decoded1.getAudience()).contains(AUDIENCE);

        // Simulate Supabase rotating its signing key to ec-key-2
        activeJwkSet.set(new JWKSet(List.of(primaryKey.toPublicJWK(), rotatedKey.toPublicJWK())));
        String token2 = signEs256(rotatedKey, userId, ISSUER, List.of(AUDIENCE), Instant.now().plusSeconds(300));

        Jwt decoded2 = jwtDecoder.decode(token2);
        assertThat(decoded2.getSubject()).isEqualTo(userId);
    }

    @Test
    void rejectsExpiredToken() throws Exception {
        String expired = signEs256(primaryKey, UUID.randomUUID().toString(), ISSUER, List.of(AUDIENCE), Instant.now().minusSeconds(120));

        assertThatThrownBy(() -> jwtDecoder.decode(expired))
                .isInstanceOf(JwtValidationException.class);
    }

    @Test
    void rejectsWrongIssuer() throws Exception {
        String wrongIssuer = signEs256(primaryKey, UUID.randomUUID().toString(), "https://evil.example.com/auth/v1", List.of(AUDIENCE), Instant.now().plusSeconds(300));

        assertThatThrownBy(() -> jwtDecoder.decode(wrongIssuer))
                .isInstanceOf(JwtValidationException.class);
    }

    @Test
    void rejectsWrongAudience() throws Exception {
        String wrongAud = signEs256(primaryKey, UUID.randomUUID().toString(), ISSUER, List.of("anon"), Instant.now().plusSeconds(300));

        assertThatThrownBy(() -> jwtDecoder.decode(wrongAud))
                .isInstanceOf(JwtValidationException.class);
    }

    @Test
    void rejectsTokenSignedByUnknownKey() throws Exception {
        ECKey untrustedKey = new ECKeyGenerator(Curve.P_256)
                .keyID("ec-key-1")
                .algorithm(JWSAlgorithm.ES256)
                .generate();
        String forged = signEs256(untrustedKey, UUID.randomUUID().toString(), ISSUER, List.of(AUDIENCE), Instant.now().plusSeconds(300));

        assertThatThrownBy(() -> jwtDecoder.decode(forged))
                .isInstanceOf(BadJwtException.class);
    }

    private static String signEs256(
            ECKey signingKey,
            String subject,
            String issuer,
            List<String> audiences,
            Instant expiresAt
    ) throws Exception {
        JWSHeader header = new JWSHeader.Builder(JWSAlgorithm.ES256)
                .keyID(signingKey.getKeyID())
                .build();

        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .subject(subject)
                .issuer(issuer)
                .audience(audiences)
                .issueTime(Date.from(expiresAt.minusSeconds(300)))
                .expirationTime(Date.from(expiresAt))
                .build();

        SignedJWT jwt = new SignedJWT(header, claims);
        jwt.sign(new ECDSASigner(signingKey));
        return jwt.serialize();
    }
}
