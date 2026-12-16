package com.vistara.phase9;

import com.vistara.common.exception.GlobalExceptionHandler;
import com.vistara.config.CorsConfig;
import com.vistara.config.CorsProperties;
import com.vistara.project.AlumniSupportRole;
import com.vistara.project.ProjectController;
import com.vistara.project.ProjectService;
import com.vistara.project.dto.ProjectDtos;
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
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = ProjectController.class)
@Import({
        SecurityConfig.class,
        CorsConfig.class,
        CorsProperties.class,
        GlobalExceptionHandler.class,
        SupabaseJwtAuthenticationConverter.class,
        RestAuthenticationEntryPoint.class,
        RestAccessDeniedHandler.class
})
class Phase9ProjectsWebMvcTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean private JwtDecoder jwtDecoder;
    @MockitoBean private AppUserRepository appUserRepository;
    @MockitoBean private ProjectService projectService;

    @Test
    void enforcesRoleMatrixAndRejectsUnauthorizedAccess() throws Exception {
        mockActiveUser("admin-jwt", UserRole.ADMIN);
        mockActiveUser("community-jwt", UserRole.COMMUNITY);
        mockActiveUser("student-jwt", UserRole.STUDENT);
        UUID projectId = UUID.randomUUID();

        mockMvc.perform(get("/api/v1/projects"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/v1/projects").header("Authorization", "Bearer admin-jwt"))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/projects").header("Authorization", "Bearer community-jwt"))
                .andExpect(status().isForbidden());

        // Students cannot invoke alumni-support endpoints
        mockMvc.perform(put("/api/v1/projects/" + projectId + "/alumni-support")
                        .header("Authorization", "Bearer student-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"supportRole\":\"MENTORED_BY\"}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/v1/projects/" + projectId + "/alumni-support")
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isForbidden());
    }

    @Test
    void studentCreateValidationAndAlumniSupportEndpointsWork() throws Exception {
        UUID studentId = mockActiveUser("student-jwt", UserRole.STUDENT);
        UUID alumniId = mockActiveUser("alumni-jwt", UserRole.ALUMNI);
        UUID projectId = UUID.randomUUID();

        ProjectDtos.ProjectResponse sample = new ProjectDtos.ProjectResponse(
                projectId, studentId, "Aarav", UserRole.STUDENT, null,
                "CampusPulse", "Campus Utility", null, null,
                "Live campus room availability tracker.",
                "Detailed campus room tracking description for students.",
                List.of("React", "Spring Boot"), List.of("Aarav"),
                "https://github.com/vistara/pulse", "https://pulse.vistara.edu.in",
                1L, true, false,
                List.of(new ProjectDtos.AlumniSupportDto(
                        UUID.randomUUID(), alumniId, "Ananya", AlumniSupportRole.FUNDED_BY,
                        "Funded by", "CloudScale", "Staff Engineer", Instant.now()
                )),
                Instant.now(), Instant.now()
        );

        when(projectService.createProject(eq(studentId), any())).thenReturn(sample);
        when(projectService.upsertAlumniSupport(eq(projectId), eq(alumniId), any())).thenReturn(sample);
        when(projectService.toggleLike(projectId, alumniId)).thenReturn(new ProjectDtos.ProjectLikeResponse(projectId, true, 1L));

        // Invalid payload triggers 400 validation envelope
        mockMvc.perform(post("/api/v1/projects")
                        .header("Authorization", "Bearer student-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"ab\",\"domain\":\"x\",\"summary\":\"short\",\"description\":\"short\",\"techStack\":[],\"githubUrl\":\"\",\"deploymentUrl\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.fieldErrors.title").exists());

        mockMvc.perform(post("/api/v1/projects")
                        .header("Authorization", "Bearer student-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "CampusPulse",
                                  "domain": "Campus Utility",
                                  "summary": "Live campus room availability tracker.",
                                  "description": "Detailed campus room tracking description for students.",
                                  "techStack": ["React", "Spring Boot"],
                                  "githubUrl": "https://github.com/vistara/pulse",
                                  "deploymentUrl": "https://pulse.vistara.edu.in"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("CampusPulse"));

        mockMvc.perform(put("/api/v1/projects/" + projectId + "/alumni-support")
                        .header("Authorization", "Bearer alumni-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"supportRole\":\"FUNDED_BY\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.alumniSupports[0].roleLabel").value("Funded by"));

        mockMvc.perform(post("/api/v1/projects/" + projectId + "/like")
                        .header("Authorization", "Bearer alumni-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.liked").value(true));
    }

    private UUID mockActiveUser(String token, UserRole role) {
        UUID sub = UUID.randomUUID();
        UUID appId = UUID.randomUUID();
        Jwt jwt = new Jwt(
                token, Instant.now(), Instant.now().plusSeconds(300),
                Map.of("alg", "ES256"),
                Map.of("sub", sub.toString(), "email", role.name().toLowerCase() + "@biet.edu", "aud", List.of("authenticated"))
        );
        AppUser user = new AppUser();
        user.setId(appId);
        user.setSupabaseUserId(sub);
        user.setEmail(role.name().toLowerCase() + "@biet.edu");
        user.setFullName(role.name() + " User");
        user.setRole(role);
        user.setAccountStatus(AccountStatus.ACTIVE);

        when(jwtDecoder.decode(token)).thenReturn(jwt);
        when(appUserRepository.findBySupabaseUserId(sub)).thenReturn(Optional.of(user));
        return appId;
    }
}
