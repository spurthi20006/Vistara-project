package com.vistara.phase4;

import com.vistara.admin.AdminAuditController;
import com.vistara.admin.AdminDashboardController;
import com.vistara.admin.AdminDashboardService;
import com.vistara.admin.AdminUserController;
import com.vistara.admin.AdminUserService;
import com.vistara.admin.AdminVerificationController;
import com.vistara.admin.AdminVerificationService;
import com.vistara.admin.AuditLogService;
import com.vistara.admin.dto.AdminDashboardOverviewResponse;
import com.vistara.admin.dto.AdminUserStatsResponse;
import com.vistara.admin.dto.AdminUsersListResponse;
import com.vistara.admin.dto.StudentVerificationItemResponse;
import com.vistara.common.exception.GlobalExceptionHandler;
import com.vistara.config.CorsConfig;
import com.vistara.config.CorsProperties;
import com.vistara.profile.StudentVerificationStatus;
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
import org.springframework.data.domain.PageImpl;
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
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {
        AdminDashboardController.class,
        AdminUserController.class,
        AdminVerificationController.class,
        AdminAuditController.class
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
class Phase4AdminWebMvcTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean private JwtDecoder jwtDecoder;
    @MockitoBean private AppUserRepository appUserRepository;
    @MockitoBean private AdminDashboardService adminDashboardService;
    @MockitoBean private AdminUserService adminUserService;
    @MockitoBean private AdminVerificationService adminVerificationService;
    @MockitoBean private AuditLogService auditLogService;

    @Test
    void nonAdminRolesAreForbiddenFromAllAdminEndpoints() throws Exception {
        mockActiveUser("student-jwt", UserRole.STUDENT);
        mockActiveUser("alumni-jwt", UserRole.ALUMNI);
        mockActiveUser("community-jwt", UserRole.COMMUNITY);

        for (String token : List.of("student-jwt", "alumni-jwt", "community-jwt")) {
            mockMvc.perform(get("/api/v1/admin/dashboard/overview").header("Authorization", "Bearer " + token))
                    .andExpect(status().isForbidden());
            mockMvc.perform(get("/api/v1/admin/users").header("Authorization", "Bearer " + token))
                    .andExpect(status().isForbidden());
            mockMvc.perform(get("/api/v1/admin/student-verifications").header("Authorization", "Bearer " + token))
                    .andExpect(status().isForbidden());
            mockMvc.perform(get("/api/v1/admin/audit-logs").header("Authorization", "Bearer " + token))
                    .andExpect(status().isForbidden());
        }
        mockMvc.perform(get("/api/v1/admin/dashboard/overview"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void adminCanFetchDashboardOverview() throws Exception {
        mockActiveUser("admin-jwt", UserRole.ADMIN);
        when(adminDashboardService.getOverview()).thenReturn(new AdminDashboardOverviewResponse(
                new AdminDashboardOverviewResponse.UserStats(
                        10, 9, 8, 1, 1,
                        new AdminDashboardOverviewResponse.RoleCounts(5, 2, 1, 1)
                ),
                new AdminDashboardOverviewResponse.VerificationStats(
                        new AdminDashboardOverviewResponse.StudentVerificationCounts(5, 3, 2),
                        new AdminDashboardOverviewResponse.AlumniVerificationCounts(2, 1, 1, 0)
                ),
                new AdminDashboardOverviewResponse.CommunityStats(
                        1, 1,
                        new AdminDashboardOverviewResponse.CommunityRequestCounts(2, 1, 0)
                ),
                new AdminDashboardOverviewResponse.ActivityStats(4, 3, 6, 2, 7),
                List.of()
        ));

        mockMvc.perform(get("/api/v1/admin/dashboard/overview").header("Authorization", "Bearer admin-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.users.totalRegistered").value(10))
                .andExpect(jsonPath("$.users.active").value(8))
                .andExpect(jsonPath("$.verifications.students.unverified").value(2))
                .andExpect(jsonPath("$.verifications.alumni.pending").value(1))
                .andExpect(jsonPath("$.communities.requests.pending").value(2))
                .andExpect(jsonPath("$.activity.publishedPosts").value(4))
                .andExpect(jsonPath("$.recentAuditLogs").isArray());
    }

    @Test
    void adminCanListUsersVerifyStudentAndReadAuditLogs() throws Exception {
        UUID adminId = mockActiveUser("admin-jwt", UserRole.ADMIN);
        UUID studentId = UUID.randomUUID();

        when(adminUserService.listUsers(any(), any(), any(), anyBoolean(), anyInt(), anyInt()))
                .thenReturn(new AdminUsersListResponse(
                        List.of(), 0, 20, 0, 0,
                        new AdminUserStatsResponse(5, 5, 0, 2, 1, 1, 1)
                ));

        when(adminVerificationService.updateStudentVerification(eq(adminId), eq(studentId), any()))
                .thenReturn(new StudentVerificationItemResponse(
                        studentId, "Student One", "s1@biet.edu", null, "4BD22CS001",
                        "CS&E", "Computer Science & Engineering", "3rd Year B.E", 2027,
                        StudentVerificationStatus.VERIFIED, Instant.now(), adminId, "ID checked", AccountStatus.ACTIVE
                ));

        when(auditLogService.listAuditLogs(any(), any(), anyInt(), anyInt()))
                .thenReturn(new PageImpl<>(List.of()));

        mockMvc.perform(get("/api/v1/admin/users").header("Authorization", "Bearer admin-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stats.totalUsers").value(5));

        mockMvc.perform(patch("/api/v1/admin/student-verifications/" + studentId)
                        .header("Authorization", "Bearer admin-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"verificationStatus\":\"VERIFIED\",\"reason\":\"ID checked\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verificationStatus").value("VERIFIED"));

        mockMvc.perform(get("/api/v1/admin/audit-logs").header("Authorization", "Bearer admin-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").isArray());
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
        user.setFullName("Test " + role.name());
        user.setRole(role);
        user.setAccountStatus(AccountStatus.ACTIVE);

        when(jwtDecoder.decode(token)).thenReturn(jwt);
        when(appUserRepository.findBySupabaseUserId(sub)).thenReturn(Optional.of(user));
        return appId;
    }
}
