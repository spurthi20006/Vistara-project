package com.vistara.messaging;

import com.vistara.common.exception.GlobalExceptionHandler;
import com.vistara.config.CorsConfig;
import com.vistara.config.CorsProperties;
import com.vistara.messaging.dto.MessagingDtos;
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
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = ConversationController.class)
@Import({
        SecurityConfig.class,
        CorsConfig.class,
        CorsProperties.class,
        GlobalExceptionHandler.class,
        SupabaseJwtAuthenticationConverter.class,
        RestAuthenticationEntryPoint.class,
        RestAccessDeniedHandler.class
})
class ConversationControllerWebMvcTest {

    @Autowired private MockMvc mockMvc;
    @MockitoBean private JwtDecoder jwtDecoder;
    @MockitoBean private AppUserRepository appUserRepository;
    @MockitoBean private ConversationService conversationService;

    @Test
    void unauthenticatedRequestIsRejected() throws Exception {
        mockMvc.perform(get("/api/v1/conversations"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void communityAndAdminRolesAreRejectedByMessagingController() throws Exception {
        assertRoleDenied(UserRole.COMMUNITY);
        assertRoleDenied(UserRole.ADMIN);
        verify(conversationService, never()).listConversations(any());
    }

    @Test
    void forgedSenderIdIsRejectedAndValidMessageSenderComesFromPrincipal() throws Exception {
        AppUser sender = configureAuthenticatedUser(UserRole.STUDENT);
        UUID conversationId = UUID.randomUUID();

        mockMvc.perform(post("/api/v1/conversations/{id}/messages", conversationId)
                        .header("Authorization", "Bearer student-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"text":"Hello","senderId":"%s"}
                                """.formatted(UUID.randomUUID())))
                .andExpect(status().isBadRequest());
        verify(conversationService, never()).sendMessage(any(), any(), any());

        when(conversationService.sendMessage(sender.getId(), conversationId, "Hello"))
                .thenReturn(new MessagingDtos.MessageResponse(
                        UUID.randomUUID(),
                        conversationId,
                        sender.getId(),
                        sender.getFullName(),
                        sender.getRole(),
                        "Hello",
                        Instant.now(),
                        null
                ));

        mockMvc.perform(post("/api/v1/conversations/{id}/messages", conversationId)
                        .header("Authorization", "Bearer student-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"text":"Hello"}
                                """))
                .andExpect(status().isCreated());

        verify(conversationService).sendMessage(sender.getId(), conversationId, "Hello");
    }

    @Test
    void emptyMessagesFailValidationBeforeServiceCall() throws Exception {
        configureAuthenticatedUser(UserRole.ALUMNI);

        mockMvc.perform(post("/api/v1/conversations/{id}/messages", UUID.randomUUID())
                        .header("Authorization", "Bearer student-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"  \"}"))
                .andExpect(status().isBadRequest());

        verify(conversationService, never()).sendMessage(any(), any(), any());
    }

    private void assertRoleDenied(UserRole role) throws Exception {
        AppUser user = configureAuthenticatedUser(role);
        String token = role.name().toLowerCase() + "-token";
        when(jwtDecoder.decode(token)).thenReturn(jwtFor(user.getSupabaseUserId()));

        mockMvc.perform(get("/api/v1/conversations")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());
    }

    private AppUser configureAuthenticatedUser(UserRole role) {
        UUID supabaseId = UUID.randomUUID();
        AppUser user = new AppUser();
        user.setId(UUID.randomUUID());
        user.setSupabaseUserId(supabaseId);
        user.setEmail(role.name().toLowerCase() + "@example.test");
        user.setFullName("Messaging " + role);
        user.setRole(role);
        user.setAccountStatus(AccountStatus.ACTIVE);

        String token = role == UserRole.STUDENT || role == UserRole.ALUMNI
                ? "student-token"
                : role.name().toLowerCase() + "-token";
        when(jwtDecoder.decode(token)).thenReturn(jwtFor(supabaseId));
        when(appUserRepository.findBySupabaseUserId(supabaseId)).thenReturn(Optional.of(user));
        return user;
    }

    private static Jwt jwtFor(UUID subject) {
        return new Jwt(
                "test-token",
                Instant.now(),
                Instant.now().plusSeconds(300),
                Map.of("alg", "ES256"),
                Map.of("sub", subject.toString(), "aud", "authenticated", "role", "authenticated")
        );
    }
}
