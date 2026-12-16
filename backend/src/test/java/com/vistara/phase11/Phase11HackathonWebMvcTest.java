package com.vistara.phase11;

import com.vistara.common.exception.GlobalExceptionHandler;
import com.vistara.config.CorsConfig;
import com.vistara.config.CorsProperties;
import com.vistara.hackathon.HackathonController;
import com.vistara.hackathon.HackathonService;
import com.vistara.hackathon.HackathonTeamController;
import com.vistara.hackathon.HackathonTeamPostStatus;
import com.vistara.hackathon.HackathonTeamService;
import com.vistara.hackathon.HackathonTeamVisibility;
import com.vistara.hackathon.dto.HackathonTeamDtos;
import com.vistara.security.RestAccessDeniedHandler;
import com.vistara.security.RestAuthenticationEntryPoint;
import com.vistara.security.SecurityConfig;
import com.vistara.security.SupabaseJwtAuthenticationConverter;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.mockito.ArgumentCaptor;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {HackathonController.class, HackathonTeamController.class})
@Import({
        SecurityConfig.class,
        CorsConfig.class,
        CorsProperties.class,
        GlobalExceptionHandler.class,
        SupabaseJwtAuthenticationConverter.class,
        RestAuthenticationEntryPoint.class,
        RestAccessDeniedHandler.class
})
class Phase11HackathonWebMvcTest {

    @Autowired private MockMvc mockMvc;
    @MockitoBean private JwtDecoder jwtDecoder;
    @MockitoBean private AppUserRepository appUserRepository;
    @MockitoBean private HackathonService hackathonService;
    @MockitoBean private HackathonTeamService teamService;

    @Test
    void allHackathonReadEndpointsAreStudentOnly() throws Exception {
        UUID studentId = mockActiveUser("student-jwt", UserRole.STUDENT);
        mockActiveUser("alumni-jwt", UserRole.ALUMNI);
        mockActiveUser("community-jwt", UserRole.COMMUNITY);
        mockActiveUser("admin-jwt", UserRole.ADMIN);
        when(hackathonService.listHackathons()).thenReturn(List.of());
        when(teamService.listDiscoverable(eq(studentId), eq(0), eq(20), eq(null), eq(null)))
                .thenReturn(Page.empty());

        mockMvc.perform(get("/api/v1/hackathons"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/hackathons").header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/hackathons/teams").header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isOk());

        for (String token : List.of("alumni-jwt", "community-jwt", "admin-jwt")) {
            mockMvc.perform(get("/api/v1/hackathons").header("Authorization", "Bearer " + token))
                    .andExpect(status().isForbidden());
            mockMvc.perform(get("/api/v1/hackathons/teams").header("Authorization", "Bearer " + token))
                    .andExpect(status().isForbidden());
            mockMvc.perform(get("/api/v1/hackathons/applications").header("Authorization", "Bearer " + token))
                    .andExpect(status().isForbidden());
        }
    }

    @Test
    void studentCanCreatePostWithoutClientSuppliedIdentityCapacityOrExpiration() throws Exception {
        UUID studentId = mockActiveUser("student-jwt", UserRole.STUDENT);
        when(teamService.createTeamPost(eq(studentId), any())).thenReturn(samplePost(studentId));

        mockMvc.perform(post("/api/v1/hackathons/teams")
                        .header("Authorization", "Bearer student-jwt")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "hackathonName":"Campus Buildathon",
                                  "description":"Building an accessible campus navigation tool.",
                                  "requiredSkills":["React","Java"],
                                  "visibility":"CONNECTIONS_ONLY",
                                  "validityDays":7,
                                  "creatorId":"00000000-0000-0000-0000-000000000001",
                                  "capacity":99,
                                  "expiresAt":"2099-01-01T00:00:00Z"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.capacity").value(4))
                .andExpect(jsonPath("$.status").value("OPEN"))
                .andExpect(jsonPath("$.creator.userId").value(studentId.toString()));
    }

    @Test
    void createPostValidatesAndPassesNormalizedNameAndDescription() throws Exception {
        UUID studentId = mockActiveUser("student-jwt", UserRole.STUDENT);
        when(teamService.createTeamPost(eq(studentId), any())).thenReturn(samplePost(studentId));

        mockMvc.perform(post("/api/v1/hackathons/teams")
                        .header("Authorization", "Bearer student-jwt")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPostBody(
                                "  Hackathon  ",
                                "  A sufficiently detailed team description.  "
                        )))
                .andExpect(status().isCreated());

        ArgumentCaptor<HackathonTeamDtos.CreateTeamPostRequest> requestCaptor =
                ArgumentCaptor.forClass(HackathonTeamDtos.CreateTeamPostRequest.class);
        verify(teamService).createTeamPost(eq(studentId), requestCaptor.capture());
        assertEquals("Hackathon", requestCaptor.getValue().hackathonName());
        assertEquals("A sufficiently detailed team description.", requestCaptor.getValue().description());

        List<String[]> invalidValues = List.of(
                new String[]{" a ", "A sufficiently detailed team description."},
                new String[]{"    ", "A sufficiently detailed team description."},
                new String[]{"Hackathon", "         a"},
                new String[]{"Hackathon", "          "},
                new String[]{"n".repeat(201), "A sufficiently detailed team description."},
                new String[]{"Hackathon", "d".repeat(5001)}
        );
        for (String[] values : invalidValues) {
            mockMvc.perform(post("/api/v1/hackathons/teams")
                            .header("Authorization", "Bearer student-jwt")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(createPostBody(values[0], values[1])))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"));
        }
    }

    @Test
    void nonStudentsCannotCreateOrReviewTeamRequestsAndAdminCannotModerateLegacyApplications() throws Exception {
        mockActiveUser("alumni-jwt", UserRole.ALUMNI);
        mockActiveUser("community-jwt", UserRole.COMMUNITY);
        mockActiveUser("admin-jwt", UserRole.ADMIN);
        String postBody = """
                {
                  "hackathonName":"Campus Buildathon",
                  "description":"Building an accessible campus navigation tool.",
                  "requiredSkills":["React"],
                  "visibility":"PUBLIC",
                  "validityDays":7
                }
                """;

        for (String token : List.of("alumni-jwt", "community-jwt", "admin-jwt")) {
            mockMvc.perform(post("/api/v1/hackathons/teams")
                            .header("Authorization", "Bearer " + token)
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(postBody))
                    .andExpect(status().isForbidden());
            mockMvc.perform(patch("/api/v1/hackathons/join-requests/" + UUID.randomUUID() + "/status")
                            .header("Authorization", "Bearer " + token)
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"status\":\"ACCEPTED\"}"))
                    .andExpect(status().isForbidden());
        }

        mockMvc.perform(patch("/api/v1/hackathons/applications/" + UUID.randomUUID() + "/status")
                        .header("Authorization", "Bearer admin-jwt")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"ACCEPTED\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void validatesTeamPostValidityAndVisibility() throws Exception {
        mockActiveUser("student-jwt", UserRole.STUDENT);
        String invalidBody = """
                {
                  "hackathonName":"Campus Buildathon",
                  "description":"Building an accessible campus navigation tool.",
                  "requiredSkills":["React"],
                  "visibility":"PUBLIC",
                  "validityDays":31
                }
                """;

        mockMvc.perform(post("/api/v1/hackathons/teams")
                        .header("Authorization", "Bearer student-jwt")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(invalidBody))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"));

        mockMvc.perform(post("/api/v1/hackathons/teams")
                        .header("Authorization", "Bearer student-jwt")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(invalidBody.replace("\"PUBLIC\"", "\"DEPARTMENT\"")
                                .replace("\"validityDays\":31", "\"validityDays\":7")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("MALFORMED_JSON"));
    }

    @Test
    void paginatedDiscoveryUsesBackendSearchAndSkillFilters() throws Exception {
        UUID studentId = mockActiveUser("student-jwt", UserRole.STUDENT);
        when(teamService.listDiscoverable(eq(studentId), eq(2), eq(10), eq("AI"), eq("React")))
                .thenReturn(Page.empty());

        mockMvc.perform(get("/api/v1/hackathons/teams")
                        .header("Authorization", "Bearer student-jwt")
                        .param("page", "2")
                        .param("size", "10")
                        .param("search", "AI")
                        .param("skill", "React"))
                .andExpect(status().isOk());
    }

    private UUID mockActiveUser(String token, UserRole role) {
        UUID supabaseId = UUID.randomUUID();
        UUID appUserId = UUID.randomUUID();
        Jwt jwt = new Jwt(
                token, Instant.now(), Instant.now().plusSeconds(300),
                Map.of("alg", "ES256"),
                Map.of(
                        "sub", supabaseId.toString(),
                        "email", role.name().toLowerCase() + "@biet.edu",
                        "aud", List.of("authenticated")
                )
        );
        AppUser user = new AppUser();
        user.setId(appUserId);
        user.setSupabaseUserId(supabaseId);
        user.setEmail(role.name().toLowerCase() + "@biet.edu");
        user.setFullName(role.name() + " User");
        user.setRole(role);
        user.setAccountStatus(AccountStatus.ACTIVE);

        when(jwtDecoder.decode(token)).thenReturn(jwt);
        when(appUserRepository.findBySupabaseUserId(supabaseId)).thenReturn(Optional.of(user));
        return appUserId;
    }

    private HackathonTeamDtos.TeamPostResponse samplePost(UUID studentId) {
        HackathonTeamDtos.StudentSummary creator =
                new HackathonTeamDtos.StudentSummary(studentId, "Student User", null);
        return new HackathonTeamDtos.TeamPostResponse(
                UUID.randomUUID(),
                "Campus Buildathon",
                "Building an accessible campus navigation tool.",
                List.of("React", "Java"),
                4,
                HackathonTeamVisibility.CONNECTIONS_ONLY,
                HackathonTeamPostStatus.OPEN,
                7,
                Instant.now().plusSeconds(604800),
                Instant.now(),
                Instant.now(),
                1,
                3,
                creator,
                List.of(new HackathonTeamDtos.TeamMemberResponse(studentId, "Student User", null, true)),
                null,
                null
        );
    }

    private String createPostBody(String hackathonName, String description) {
        return """
                {
                  "hackathonName":"%s",
                  "description":"%s",
                  "requiredSkills":["React"],
                  "visibility":"PUBLIC",
                  "validityDays":7
                }
                """.formatted(hackathonName, description);
    }
}
