package com.vistara.phase5;

import com.vistara.common.exception.GlobalExceptionHandler;
import com.vistara.community.AdminCommunityRequestController;
import com.vistara.community.CommunityRequestController;
import com.vistara.community.CommunityRequestService;
import com.vistara.community.CommunityRequestStatus;
import com.vistara.community.dto.CommunityRequestDetailResponse;
import com.vistara.community.dto.CommunityRequestResponse;
import com.vistara.config.CorsConfig;
import com.vistara.config.CorsProperties;
import com.vistara.notification.NotificationController;
import com.vistara.notification.NotificationService;
import com.vistara.notification.dto.NotificationListResponse;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {
        CommunityRequestController.class,
        AdminCommunityRequestController.class,
        NotificationController.class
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
class Phase5CommunityRequestsWebMvcTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean private JwtDecoder jwtDecoder;
    @MockitoBean private AppUserRepository appUserRepository;
    @MockitoBean private CommunityRequestService communityRequestService;
    @MockitoBean private NotificationService notificationService;

    @Test
    void onlyStudentsCanSubmitCommunityRequests() throws Exception {
        UUID studentId = mockActiveUser("student-jwt", UserRole.STUDENT);
        mockActiveUser("alumni-jwt", UserRole.ALUMNI);
        mockActiveUser("community-jwt", UserRole.COMMUNITY);

        CommunityRequestResponse created = new CommunityRequestResponse(
                UUID.randomUUID(), "Robotics Club", "Technical", "CS&E",
                "Campus robotics innovation lab for students.",
                "Encourage hands-on robotics builds.",
                "Weekly workshops and annual bot fest.",
                null, "Block C", "Fridays 4 PM", "robotics@vistara.edu.in",
                CommunityRequestStatus.PENDING, Instant.now(), null, null, null
        );
        when(communityRequestService.submitRequest(eq(studentId), any())).thenReturn(created);

        String payload = """
                {
                  "communityName": "Robotics Club",
                  "category": "Technical",
                  "branchCode": "CS&E",
                  "description": "Campus robotics innovation lab for students.",
                  "purpose": "Encourage hands-on robotics builds.",
                  "proposedActivities": "Weekly workshops and annual bot fest.",
                  "communityEmail": "robotics@vistara.edu.in",
                  "communityPassword": "StrongClubPassword#1"
                }
                """;

        mockMvc.perform(post("/api/v1/community-requests")
                        .header("Authorization", "Bearer student-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"));

        mockMvc.perform(post("/api/v1/community-requests")
                        .header("Authorization", "Bearer alumni-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/community-requests")
                        .header("Authorization", "Bearer community-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isForbidden());
    }

    @Test
    void adminApprovalAndRejectionValidationWorkWhileStudentIsForbidden() throws Exception {
        UUID adminId = mockActiveUser("admin-jwt", UserRole.ADMIN);
        mockActiveUser("student-jwt", UserRole.STUDENT);
        UUID reqId = UUID.randomUUID();

        CommunityRequestDetailResponse approved = new CommunityRequestDetailResponse(
                reqId, UUID.randomUUID(), "Aarav", "aarav@biet.edu", "4BD22CS001", "CS&E",
                "Robotics Club", "Technical", "CS&E", "Desc", "Purpose", "Activities",
                null, null, null, "robotics@vistara.edu.in",
                CommunityRequestStatus.APPROVED, Instant.now(), Instant.now(), adminId, null, UUID.randomUUID()
        );
        when(communityRequestService.approveRequest(adminId, reqId)).thenReturn(approved);

        mockMvc.perform(post("/api/v1/admin/community-requests/" + reqId + "/approve")
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/admin/community-requests/" + reqId + "/approve")
                        .header("Authorization", "Bearer admin-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"));

        // Rejection reason < 5 chars fails validation
        mockMvc.perform(post("/api/v1/admin/community-requests/" + reqId + "/reject")
                        .header("Authorization", "Bearer admin-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"no\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"));
    }

    @Test
    void notificationsAccessibleToStudentAlumniCommunityAndBlockedForAdmin() throws Exception {
        UUID studentId = mockActiveUser("student-jwt", UserRole.STUDENT);
        mockActiveUser("admin-jwt", UserRole.ADMIN);

        when(notificationService.listForUser(studentId, 0, 20))
                .thenReturn(new NotificationListResponse(List.of(), 0, 20, 0, 0, 0));

        mockMvc.perform(get("/api/v1/notifications").header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(0));

        mockMvc.perform(get("/api/v1/notifications").header("Authorization", "Bearer admin-jwt"))
                .andExpect(status().isForbidden());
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
