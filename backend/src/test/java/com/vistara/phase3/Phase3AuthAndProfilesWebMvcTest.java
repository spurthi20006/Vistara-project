package com.vistara.phase3;

import com.vistara.auth.AuthController;
import com.vistara.auth.RegistrationService;
import com.vistara.common.exception.GlobalExceptionHandler;
import com.vistara.config.CorsConfig;
import com.vistara.config.CorsProperties;
import com.vistara.meta.Branch;
import com.vistara.meta.BranchController;
import com.vistara.meta.BranchRepository;
import com.vistara.profile.ProfileController;
import com.vistara.profile.ProfileService;
import com.vistara.profile.StudentVerificationStatus;
import com.vistara.profile.TeammateVisibility;
import com.vistara.profile.dto.StudentProfileDto;
import com.vistara.security.RestAccessDeniedHandler;
import com.vistara.security.RestAuthenticationEntryPoint;
import com.vistara.security.SecurityConfig;
import com.vistara.security.SupabaseJwtAuthenticationConverter;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserController;
import com.vistara.user.UserQueryService;
import com.vistara.user.UserRole;
import com.vistara.user.dto.CurrentUserResponse;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {
        BranchController.class,
        AuthController.class,
        UserController.class,
        ProfileController.class
})
@Import({
        SecurityConfig.class,
        CorsConfig.class,
        CorsProperties.class,
        GlobalExceptionHandler.class,
        SupabaseJwtAuthenticationConverter.class,
        RestAuthenticationEntryPoint.class,
        RestAccessDeniedHandler.class
})
class Phase3AuthAndProfilesWebMvcTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private AppUserRepository appUserRepository;

    @MockitoBean
    private BranchRepository branchRepository;

    @MockitoBean
    private RegistrationService registrationService;

    @MockitoBean
    private UserQueryService userQueryService;

    @MockitoBean
    private ProfileService profileService;

    @Test
    void branchesEndpointIsPublic() throws Exception {
        Branch branch = new Branch();
        branch.setCode("CS&E");
        branch.setName("Computer Science & Engineering");
        branch.setLabel("CS&E - Computer Science & Engineering");
        branch.setDisplayOrder(1);
        when(branchRepository.findAllByOrderByDisplayOrderAsc()).thenReturn(List.of(branch));

        mockMvc.perform(get("/api/v1/meta/branches"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].code").value("CS&E"));
    }

    @Test
    void unregisteredJwtCanRegisterStudentButCannotCallUsersMe() throws Exception {
        UUID sub = UUID.randomUUID();
        Jwt jwt = mockJwt("new-user-jwt", sub, "newstudent@biet.edu");
        when(jwtDecoder.decode("new-user-jwt")).thenReturn(jwt);
        when(appUserRepository.findBySupabaseUserId(sub)).thenReturn(Optional.empty());

        CurrentUserResponse created = new CurrentUserResponse(
                UUID.randomUUID(), sub, "newstudent@biet.edu", "Aarav Rao",
                UserRole.STUDENT, AccountStatus.ACTIVE, null, Instant.now(), null, null
        );
        when(registrationService.registerStudent(eq(jwt), any())).thenReturn(created);

        mockMvc.perform(get("/api/v1/users/me")
                        .header("Authorization", "Bearer new-user-jwt"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/auth/register/student")
                        .header("Authorization", "Bearer new-user-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Aarav Rao",
                                  "email": "newstudent@biet.edu",
                                  "branchCode": "CS&E",
                                  "graduationYear": 2027,
                                  "academicYear": "3rd Year B.E",
                                  "usn": "4BD22CS001"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.role").value("STUDENT"));
    }

    @Test
    void studentCanEditStudentProfileButCannotEditAlumniProfile() throws Exception {
        UUID sub = UUID.randomUUID();
        UUID appId = UUID.randomUUID();
        mockActiveUser("student-jwt", sub, appId, "student@biet.edu", UserRole.STUDENT);

        StudentProfileDto updated = new StudentProfileDto(
                appId, "Aarav Rao", "student@biet.edu", null, "4BD22CS001",
                "CS&E", "Computer Science & Engineering", "3rd Year B.E", 2027,
                "Building AI tools", List.of("Java"), List.of("AI"),
                null, null, null, null, null,
                true, "AI/ML", null, "Looking for backend dev", TeammateVisibility.PUBLIC, List.of("CS&E"),
                StudentVerificationStatus.UNVERIFIED, List.of(), List.of(), Instant.now()
        );
        when(profileService.updateStudentProfile(eq(appId), any())).thenReturn(updated);

        mockMvc.perform(put("/api/v1/profiles/student/me")
                        .header("Authorization", "Bearer student-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Aarav Rao",
                                  "branchCode": "CS&E",
                                  "academicYear": "3rd Year B.E",
                                  "graduationYear": 2027,
                                  "bio": "Building AI tools",
                                  "skills": ["Java"],
                                  "lookingForTeam": true
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.branchCode").value("CS&E"));

        mockMvc.perform(put("/api/v1/profiles/alumni/me")
                        .header("Authorization", "Bearer student-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Aarav Rao",
                                  "branchCode": "CS&E",
                                  "graduationYear": 2020,
                                  "company": "Acme",
                                  "jobRole": "Engineer"
                                }
                                """))
                .andExpect(status().isForbidden());
    }

    @Test
    void adminCannotBrowseStudentDirectoryPerRoleMatrix() throws Exception {
        UUID sub = UUID.randomUUID();
        UUID appId = UUID.randomUUID();
        mockActiveUser("admin-jwt", sub, appId, "admin@biet.edu", UserRole.ADMIN);

        mockMvc.perform(get("/api/v1/users/students")
                        .header("Authorization", "Bearer admin-jwt"))
                .andExpect(status().isForbidden());
    }

    private void mockActiveUser(String token, UUID sub, UUID appId, String email, UserRole role) {
        Jwt jwt = mockJwt(token, sub, email);
        AppUser user = new AppUser();
        user.setId(appId);
        user.setSupabaseUserId(sub);
        user.setEmail(email);
        user.setFullName("Test User");
        user.setRole(role);
        user.setAccountStatus(AccountStatus.ACTIVE);

        when(jwtDecoder.decode(token)).thenReturn(jwt);
        when(appUserRepository.findBySupabaseUserId(sub)).thenReturn(Optional.of(user));
    }

    private static Jwt mockJwt(String tokenValue, UUID sub, String email) {
        return new Jwt(
                tokenValue,
                Instant.now(),
                Instant.now().plusSeconds(300),
                Map.of("alg", "ES256"),
                Map.of("sub", sub.toString(), "email", email, "aud", List.of("authenticated"))
        );
    }
}
