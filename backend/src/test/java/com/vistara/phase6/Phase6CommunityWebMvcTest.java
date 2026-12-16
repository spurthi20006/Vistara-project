package com.vistara.phase6;

import com.vistara.common.exception.GlobalExceptionHandler;
import com.vistara.community.CommunityController;
import com.vistara.community.CommunityDashboardController;
import com.vistara.community.CommunityDashboardService;
import com.vistara.community.CommunityDiscoveryService;
import com.vistara.community.MemberStatus;
import com.vistara.community.MembershipApplicationStatus;
import com.vistara.community.dto.CommunityDashboardDtos;
import com.vistara.community.dto.CommunityMembershipDto;
import com.vistara.community.dto.CommunitySummaryResponse;
import com.vistara.config.CorsConfig;
import com.vistara.config.CorsProperties;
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
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {
        CommunityController.class,
        CommunityDashboardController.class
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
class Phase6CommunityWebMvcTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean private JwtDecoder jwtDecoder;
    @MockitoBean private AppUserRepository appUserRepository;
    @MockitoBean private CommunityDiscoveryService discoveryService;
    @MockitoBean private CommunityDashboardService dashboardService;

    @Test
    void studentCanDiscoverAndApplyWhileAlumniAndAdminAreBlocked() throws Exception {
        UUID studentId = mockActiveUser("student-jwt", UserRole.STUDENT);
        mockActiveUser("alumni-jwt", UserRole.ALUMNI);
        mockActiveUser("admin-jwt", UserRole.ADMIN);

        UUID communityId = UUID.randomUUID();
        when(discoveryService.listCommunities(eq(studentId), any(), any(), any(), eq(0), eq(20)))
                .thenReturn(new PageImpl<>(List.of()));

        CommunityMembershipDto pending = new CommunityMembershipDto(
                UUID.randomUUID(), communityId, studentId, "Aarav", "aarav@biet.edu",
                "Computer Science & Engineering", "3rd Year B.E", "Member", "General",
                MemberStatus.ACTIVE, MembershipApplicationStatus.PENDING, "Keen to contribute",
                0, Instant.now(), null, null
        );
        when(discoveryService.applyToJoin(eq(communityId), eq(studentId), any())).thenReturn(pending);

        mockMvc.perform(get("/api/v1/communities").header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/communities").header("Authorization", "Bearer alumni-jwt"))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/communities").header("Authorization", "Bearer admin-jwt"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/communities/" + communityId + "/memberships")
                        .header("Authorization", "Bearer student-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"Keen to contribute\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.applicationStatus").value("PENDING"));
    }

    @Test
    void communityDashboardIsStrictlyLimitedToCommunityRole() throws Exception {
        mockActiveUser("student-jwt", UserRole.STUDENT);
        UUID commUserId = mockActiveUser("community-jwt", UserRole.COMMUNITY);
        UUID communityId = UUID.randomUUID();
        UUID reqId = UUID.randomUUID();

        CommunitySummaryResponse summary = new CommunitySummaryResponse(
                communityId, "AI Club", "Technical", "CS&E", null, null,
                "AI Club description", "Aarav", "Block C", "Fridays", List.of(), 1, "OWNER", Instant.now()
        );
        CommunityDashboardDtos.DashboardResponse dash = new CommunityDashboardDtos.DashboardResponse(
                summary,
                new CommunityDashboardDtos.DashboardStatsDto(1, 1, 0, 0, 0, 0),
                List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of()
        );
        when(dashboardService.getDashboard(commUserId)).thenReturn(dash);

        CommunityMembershipDto approved = new CommunityMembershipDto(
                reqId, communityId, UUID.randomUUID(), "Student", "s@biet.edu",
                "CS&E", "3rd Year B.E", "Core Member", "Events",
                MemberStatus.ACTIVE, MembershipApplicationStatus.APPROVED, null,
                75, Instant.now(), Instant.now(), Instant.now()
        );
        when(dashboardService.approveJoinRequest(eq(commUserId), eq(reqId), any())).thenReturn(approved);

        // Student cannot access Community Dashboard
        mockMvc.perform(get("/api/v1/community/dashboard").header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/v1/community/memberships/requests/" + reqId + "/approve")
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isForbidden());

        // Authenticated COMMUNITY account succeeds
        mockMvc.perform(get("/api/v1/community/dashboard").header("Authorization", "Bearer community-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.community.name").value("AI Club"));

        mockMvc.perform(patch("/api/v1/community/memberships/requests/" + reqId + "/approve")
                        .header("Authorization", "Bearer community-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"memberRole\":\"Core Member\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.applicationStatus").value("APPROVED"));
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
