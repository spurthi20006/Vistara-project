package com.vistara.security;

import com.vistara.common.exception.GlobalExceptionHandler;
import com.vistara.config.CorsConfig;
import com.vistara.config.CorsProperties;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = SecurityJwtWebMvcTest.ProtectedProbeController.class)
@Import({
        SecurityConfig.class,
        CorsConfig.class,
        CorsProperties.class,
        GlobalExceptionHandler.class,
        SupabaseJwtAuthenticationConverter.class,
        RestAuthenticationEntryPoint.class,
        RestAccessDeniedHandler.class,
        SecurityJwtWebMvcTest.ProtectedProbeController.class
})
class SecurityJwtWebMvcTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private AppUserRepository appUserRepository;

    @Test
    void acceptsValidBearerJwtAndResolvesAppUserFromDatabase() throws Exception {
        UUID sub = UUID.fromString("11111111-2222-3333-4444-555555555555");
        UUID appId = UUID.fromString("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
        Jwt jwt = new Jwt(
                "valid-token",
                Instant.now(),
                Instant.now().plusSeconds(300),
                Map.of("alg", "ES256", "kid", "ec-key-1"),
                Map.of("sub", sub.toString(), "aud", List.of("authenticated"), "role", "authenticated")
        );
        AppUser user = new AppUser();
        user.setId(appId);
        user.setSupabaseUserId(sub);
        user.setEmail("student@biet.edu");
        user.setFullName("Test Student");
        user.setRole(UserRole.STUDENT);
        user.setAccountStatus(AccountStatus.ACTIVE);

        when(jwtDecoder.decode("valid-token")).thenReturn(jwt);
        when(appUserRepository.findBySupabaseUserId(sub)).thenReturn(Optional.of(user));

        mockMvc.perform(get("/api/v1/probe/me")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sub").value(sub.toString()))
                .andExpect(jsonPath("$.role").value("STUDENT"));
    }

    @Test
    void rejectsSuspendedAccountWith403AccountInactive() throws Exception {
        UUID sub = UUID.fromString("22222222-2222-3333-4444-555555555555");
        Jwt jwt = new Jwt(
                "suspended-token",
                Instant.now(),
                Instant.now().plusSeconds(300),
                Map.of("alg", "ES256", "kid", "ec-key-1"),
                Map.of("sub", sub.toString(), "aud", List.of("authenticated"))
        );
        AppUser user = new AppUser();
        user.setId(UUID.randomUUID());
        user.setSupabaseUserId(sub);
        user.setEmail("suspended@biet.edu");
        user.setFullName("Suspended User");
        user.setRole(UserRole.STUDENT);
        user.setAccountStatus(AccountStatus.SUSPENDED);

        when(jwtDecoder.decode("suspended-token")).thenReturn(jwt);
        when(appUserRepository.findBySupabaseUserId(sub)).thenReturn(Optional.of(user));

        mockMvc.perform(get("/api/v1/probe/me")
                        .header("Authorization", "Bearer suspended-token"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403))
                .andExpect(jsonPath("$.error").value("ACCOUNT_INACTIVE"));
    }

    @Test
    void rejectsInvalidBearerJwtWithStandard401Envelope() throws Exception {
        when(jwtDecoder.decode("bad-token")).thenThrow(new BadJwtException("Invalid signature"));

        mockMvc.perform(get("/api/v1/probe/me")
                        .header("Authorization", "Bearer bad-token"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.error").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.path").value("/api/v1/probe/me"));
    }

    @RestController
    @RequestMapping("/api/v1/probe")
    static class ProtectedProbeController {

        @GetMapping("/me")
        public Map<String, String> me(Authentication authentication) {
            VistaraUserPrincipal principal = (VistaraUserPrincipal) authentication.getPrincipal();
            return Map.of(
                    "sub", principal.supabaseUserId().toString(),
                    "role", principal.role().name()
            );
        }
    }
}
