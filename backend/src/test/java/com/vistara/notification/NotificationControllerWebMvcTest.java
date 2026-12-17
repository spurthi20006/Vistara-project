package com.vistara.notification;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.GlobalExceptionHandler;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.config.CorsConfig;
import com.vistara.config.CorsProperties;
import com.vistara.notification.dto.NotificationDto;
import com.vistara.notification.dto.NotificationListResponse;
import com.vistara.notification.dto.UnreadCountResponse;
import com.vistara.security.RestAccessDeniedHandler;
import com.vistara.security.RestAuthenticationEntryPoint;
import com.vistara.security.SecurityConfig;
import com.vistara.security.SupabaseJwtAuthenticationConverter;
import com.vistara.security.SupabaseJwtProperties;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = NotificationController.class)
@Import({
        SecurityConfig.class,
        CorsConfig.class,
        CorsProperties.class,
        GlobalExceptionHandler.class,
        SupabaseJwtAuthenticationConverter.class,
        RestAuthenticationEntryPoint.class,
        RestAccessDeniedHandler.class
})
@EnableConfigurationProperties(SupabaseJwtProperties.class)
class NotificationControllerWebMvcTest {

    @Autowired private MockMvc mockMvc;

    @MockitoBean private NotificationService notificationService;
    @MockitoBean private JwtDecoder jwtDecoder;
    @MockitoBean private AppUserRepository appUserRepository;

    @Test
    void supportsFilteringAndRejectsInvalidType() throws Exception {
        UUID studentId = mockActiveUser("student-jwt", UserRole.STUDENT);

        NotificationDto dto = new NotificationDto(
                UUID.randomUUID(), "CONNECTION_REQUEST", "Title", "Desc",
                UUID.randomUUID(), null, "/students/" + UUID.randomUUID(), false, Instant.now()
        );
        when(notificationService.listForUser(studentId, 0, 10, true, "CONNECTION_REQUEST"))
                .thenReturn(new NotificationListResponse(List.of(dto), 0, 10, 1, 1, 1));
        when(notificationService.listForUser(studentId, 0, 20, false, "BAD_TYPE"))
                .thenThrow(new BadRequestException("INVALID_NOTIFICATION_TYPE", "Unsupported notification type: BAD_TYPE"));

        mockMvc.perform(get("/api/v1/notifications")
                        .param("page", "0")
                        .param("size", "10")
                        .param("unreadOnly", "true")
                        .param("type", "CONNECTION_REQUEST")
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].notificationType").value("CONNECTION_REQUEST"))
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.unreadCount").value(1));

        mockMvc.perform(get("/api/v1/notifications")
                        .param("type", "BAD_TYPE")
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_NOTIFICATION_TYPE"));
    }

    @Test
    void unreadCountEndpointScopedToEligibleRoles() throws Exception {
        UUID alumniId = mockActiveUser("alumni-jwt", UserRole.ALUMNI);
        mockActiveUser("admin-jwt", UserRole.ADMIN);

        when(notificationService.getUnreadCount(alumniId)).thenReturn(new UnreadCountResponse(5));

        mockMvc.perform(get("/api/v1/notifications/unread-count")
                        .header("Authorization", "Bearer alumni-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(5));

        mockMvc.perform(get("/api/v1/notifications/unread-count")
                        .header("Authorization", "Bearer admin-jwt"))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/notifications/unread-count"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void markReadMarkAllReadAndDeleteEnforceOwnership() throws Exception {
        UUID studentId = mockActiveUser("student-jwt", UserRole.STUDENT);
        UUID ownId = UUID.randomUUID();
        UUID otherId = UUID.randomUUID();

        when(notificationService.markRead(studentId, ownId)).thenReturn(
                new NotificationDto(ownId, "ENGAGEMENT", "Title", "Desc", null, null, "/projects/1", true, Instant.now())
        );
        when(notificationService.markRead(studentId, otherId))
                .thenThrow(new ResourceNotFoundException("Notification not found."));
        when(notificationService.markAllRead(studentId)).thenReturn(3);
        doThrow(new ResourceNotFoundException("Notification not found."))
                .when(notificationService).delete(studentId, otherId);

        mockMvc.perform(patch("/api/v1/notifications/{id}/read", ownId)
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.read").value(true));

        mockMvc.perform(patch("/api/v1/notifications/{id}/read", otherId)
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/v1/notifications/read-all")
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.updatedCount").value(3));

        mockMvc.perform(delete("/api/v1/notifications/{id}", ownId)
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isNoContent());
        verify(notificationService).delete(studentId, ownId);

        mockMvc.perform(delete("/api/v1/notifications/{id}", otherId)
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isNotFound());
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
