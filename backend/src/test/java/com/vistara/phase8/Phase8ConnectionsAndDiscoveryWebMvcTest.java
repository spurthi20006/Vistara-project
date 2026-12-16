package com.vistara.phase8;

import com.vistara.common.exception.GlobalExceptionHandler;
import com.vistara.config.CorsConfig;
import com.vistara.config.CorsProperties;
import com.vistara.connection.ConnectionController;
import com.vistara.connection.ConnectionService;
import com.vistara.connection.ConnectionStatus;
import com.vistara.connection.ViewerConnectionState;
import com.vistara.connection.dto.ConnectionDtos;
import com.vistara.profile.StudentVerificationStatus;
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
import com.vistara.user.dto.StudentSummaryResponse;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageImpl;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {ConnectionController.class, UserController.class})
@Import({
        SecurityConfig.class,
        CorsConfig.class,
        CorsProperties.class,
        GlobalExceptionHandler.class,
        SupabaseJwtAuthenticationConverter.class,
        RestAuthenticationEntryPoint.class,
        RestAccessDeniedHandler.class
})
class Phase8ConnectionsAndDiscoveryWebMvcTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean private JwtDecoder jwtDecoder;
    @MockitoBean private AppUserRepository appUserRepository;
    @MockitoBean private ConnectionService connectionService;
    @MockitoBean private UserQueryService userQueryService;

    @Test
    void onlyStudentAndAlumniCanAccessConnectionsEndpoints() throws Exception {
        mockActiveUser("admin-jwt", UserRole.ADMIN);
        mockActiveUser("community-jwt", UserRole.COMMUNITY);
        UUID targetId = UUID.randomUUID();

        mockMvc.perform(get("/api/v1/connections"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/v1/connections")
                        .header("Authorization", "Bearer admin-jwt"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/connections/requests/" + targetId)
                        .header("Authorization", "Bearer community-jwt"))
                .andExpect(status().isForbidden());
    }

    @Test
    void studentCanSendAcceptAndRemoveConnectionsAndSearchDirectories() throws Exception {
        UUID studentId = mockActiveUser("student-jwt", UserRole.STUDENT);
        UUID targetId = UUID.randomUUID();
        UUID connectionId = UUID.randomUUID();

        ConnectionDtos.ConnectionPeerSummary peer = new ConnectionDtos.ConnectionPeerSummary(
                targetId, "Ananya Iyer", UserRole.ALUMNI, null,
                "CS&E", "Computer Science & Engineering", "Staff Engineer at CloudScale",
                "/alumni/" + targetId
        );
        ConnectionDtos.ConnectionResponse pendingResp = new ConnectionDtos.ConnectionResponse(
                connectionId, ConnectionStatus.PENDING, ViewerConnectionState.PENDING,
                studentId, targetId, peer, Instant.now(), Instant.now()
        );
        ConnectionDtos.ConnectionResponse acceptedResp = new ConnectionDtos.ConnectionResponse(
                connectionId, ConnectionStatus.CONNECTED, ViewerConnectionState.CONNECTED,
                studentId, targetId, peer, Instant.now(), Instant.now()
        );

        when(connectionService.sendRequest(studentId, targetId)).thenReturn(pendingResp);
        when(connectionService.acceptRequest(studentId, connectionId)).thenReturn(acceptedResp);
        when(connectionService.listConnections(studentId, null, null, null))
                .thenReturn(new ConnectionDtos.ConnectionsOverviewResponse(
                        List.of(acceptedResp), List.of(), List.of(),
                        Map.of(targetId, ViewerConnectionState.CONNECTED), 1, 0, 0
                ));
        when(userQueryService.searchStudents(
                eq("spring"), eq("CS&E"), eq(null), eq(null), eq(true), eq("java"), eq(studentId), eq(0), eq(20)
        )).thenReturn(new PageImpl<>(List.of(new StudentSummaryResponse(
                targetId, "Peer Student", null, "4BD22CS002", "CS&E",
                "Computer Science & Engineering", "3rd Year B.E", 2027,
                "Java developer", List.of("Java", "Spring Boot"), true,
                StudentVerificationStatus.VERIFIED
        ))));

        mockMvc.perform(post("/api/v1/connections/requests/" + targetId)
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.viewerState").value("PENDING"));

        mockMvc.perform(post("/api/v1/connections/requests/" + connectionId + "/accept")
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CONNECTED"));

        mockMvc.perform(get("/api/v1/connections")
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.connectedCount").value(1))
                .andExpect(jsonPath("$.connected[0].peer.fullName").value("Ananya Iyer"));

        mockMvc.perform(delete("/api/v1/connections/requests/" + connectionId)
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isNoContent());

        verify(connectionService).removeOrDeclineOrCancel(studentId, connectionId);

        mockMvc.perform(get("/api/v1/users/students")
                        .header("Authorization", "Bearer student-jwt")
                        .param("search", "spring")
                        .param("branchCode", "CS&E")
                        .param("lookingForTeam", "true")
                        .param("skill", "java"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].fullName").value("Peer Student"));
    }

    private UUID mockActiveUser(String token, UserRole role) {
        UUID sub = UUID.randomUUID();
        UUID appId = UUID.randomUUID();
        Jwt jwt = new Jwt(
                token,
                Instant.now(),
                Instant.now().plusSeconds(300),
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
