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

    @Test
    void rejectsDeletedStudentAndAlumniWith403AccountDeletedAndStoredReason() throws Exception {
        UUID studentSub = UUID.fromString("33333333-3333-3333-3333-333333333333");
        Jwt studentJwt = new Jwt(
                "deleted-student-token",
                Instant.now(),
                Instant.now().plusSeconds(300),
                Map.of("alg", "ES256", "kid", "ec-key-1"),
                Map.of("sub", studentSub.toString(), "aud", List.of("authenticated"))
        );
        AppUser deletedStudent = new AppUser();
        deletedStudent.setId(UUID.randomUUID());
        deletedStudent.setSupabaseUserId(studentSub);
        deletedStudent.setEmail("deleted.student@biet.edu");
        deletedStudent.setFullName("Deleted Student");
        deletedStudent.setRole(UserRole.STUDENT);
        deletedStudent.setAccountStatus(AccountStatus.ACTIVE);
        deletedStudent.setDeletedAt(Instant.now());
        deletedStudent.setDeletionReason("Violated campus conduct policy.");

        when(jwtDecoder.decode("deleted-student-token")).thenReturn(studentJwt);
        when(appUserRepository.findBySupabaseUserId(studentSub)).thenReturn(Optional.of(deletedStudent));

        mockMvc.perform(get("/api/v1/probe/me")
                        .header("Authorization", "Bearer deleted-student-token"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403))
                .andExpect(jsonPath("$.error").value("ACCOUNT_DELETED"))
                .andExpect(jsonPath("$.message").value("Your Vistara account has been deactivated by an administrator."))
                .andExpect(jsonPath("$.reason").value("Violated campus conduct policy."));

        UUID alumniSub = UUID.fromString("44444444-4444-4444-4444-444444444444");
        Jwt alumniJwt = new Jwt(
                "deleted-alumni-token",
                Instant.now(),
                Instant.now().plusSeconds(300),
                Map.of("alg", "ES256", "kid", "ec-key-1"),
                Map.of("sub", alumniSub.toString(), "aud", List.of("authenticated"))
        );
        AppUser deletedAlumni = new AppUser();
        deletedAlumni.setId(UUID.randomUUID());
        deletedAlumni.setSupabaseUserId(alumniSub);
        deletedAlumni.setEmail("deleted.alumni@biet.edu");
        deletedAlumni.setFullName("Deleted Alumni");
        deletedAlumni.setRole(UserRole.ALUMNI);
        deletedAlumni.setAccountStatus(AccountStatus.ACTIVE);
        deletedAlumni.setDeletedAt(Instant.now());
        deletedAlumni.setDeletionReason("Duplicate alumni account deactivated.");

        when(jwtDecoder.decode("deleted-alumni-token")).thenReturn(alumniJwt);
        when(appUserRepository.findBySupabaseUserId(alumniSub)).thenReturn(Optional.of(deletedAlumni));

        mockMvc.perform(get("/api/v1/probe/me")
                        .header("Authorization", "Bearer deleted-alumni-token"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403))
                .andExpect(jsonPath("$.error").value("ACCOUNT_DELETED"))
                .andExpect(jsonPath("$.reason").value("Duplicate alumni account deactivated."));

        // Another authenticated user's token only resolves their own active account, never another user's deletion reason
        UUID otherSub = UUID.fromString("55555555-5555-5555-5555-555555555555");
        Jwt otherJwt = new Jwt(
                "other-active-token",
                Instant.now(),
                Instant.now().plusSeconds(300),
                Map.of("alg", "ES256", "kid", "ec-key-1"),
                Map.of("sub", otherSub.toString(), "aud", List.of("authenticated"))
        );
        AppUser otherUser = new AppUser();
        otherUser.setId(UUID.randomUUID());
        otherUser.setSupabaseUserId(otherSub);
        otherUser.setEmail("active.other@biet.edu");
        otherUser.setFullName("Active Other");
        otherUser.setRole(UserRole.STUDENT);
        otherUser.setAccountStatus(AccountStatus.ACTIVE);

        when(jwtDecoder.decode("other-active-token")).thenReturn(otherJwt);
        when(appUserRepository.findBySupabaseUserId(otherSub)).thenReturn(Optional.of(otherUser));

        mockMvc.perform(get("/api/v1/probe/me")
                        .header("Authorization", "Bearer other-active-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sub").value(otherSub.toString()))
                .andExpect(jsonPath("$.reason").doesNotExist());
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
