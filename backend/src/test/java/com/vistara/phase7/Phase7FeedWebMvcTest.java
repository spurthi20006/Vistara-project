package com.vistara.phase7;

import com.vistara.common.exception.GlobalExceptionHandler;
import com.vistara.config.CorsConfig;
import com.vistara.config.CorsProperties;
import com.vistara.feed.FeedController;
import com.vistara.feed.FeedService;
import com.vistara.feed.PostType;
import com.vistara.feed.TargetAudience;
import com.vistara.feed.dto.FeedDtos;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = FeedController.class)
@Import({
        SecurityConfig.class,
        CorsConfig.class,
        CorsProperties.class,
        GlobalExceptionHandler.class,
        SupabaseJwtAuthenticationConverter.class,
        RestAuthenticationEntryPoint.class,
        RestAccessDeniedHandler.class
})
class Phase7FeedWebMvcTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean private JwtDecoder jwtDecoder;
    @MockitoBean private AppUserRepository appUserRepository;
    @MockitoBean private FeedService feedService;

    @Test
    void studentsCannotCreateEditDeleteOrPinFeedPosts() throws Exception {
        mockActiveUser("student-jwt", UserRole.STUDENT);
        UUID postId = UUID.randomUUID();

        String postBody = "{\"title\":\"Hello\",\"content\":\"Student trying to post\"}";

        mockMvc.perform(post("/api/v1/posts/alumni")
                        .header("Authorization", "Bearer student-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(postBody))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/posts/community")
                        .header("Authorization", "Bearer student-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(postBody))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/posts/announcements")
                        .header("Authorization", "Bearer student-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Ann\",\"content\":\"Body\",\"targetAudience\":\"BOTH\",\"allBranches\":true,\"pinned\":false}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/v1/posts/" + postId + "/pin")
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/v1/posts/" + postId)
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isForbidden());
    }

    @Test
    void adminAlumniAndCommunityPostCreationRoutesEnforceExactRoles() throws Exception {
        UUID adminId = mockActiveUser("admin-jwt", UserRole.ADMIN);
        UUID alumniId = mockActiveUser("alumni-jwt", UserRole.ALUMNI);
        UUID commId = mockActiveUser("comm-jwt", UserRole.COMMUNITY);

        when(feedService.createAnnouncement(eq(adminId), any())).thenReturn(samplePost(PostType.ADMIN_ANNOUNCEMENT, adminId));
        when(feedService.createAlumniPost(eq(alumniId), any())).thenReturn(samplePost(PostType.ALUMNI_POST, alumniId));
        when(feedService.createCommunityPost(eq(commId), any())).thenReturn(samplePost(PostType.COMMUNITY_POST, commId));

        mockMvc.perform(post("/api/v1/posts/announcements")
                        .header("Authorization", "Bearer admin-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Summit\",\"content\":\"Join us\",\"targetAudience\":\"BOTH\",\"allBranches\":true,\"pinned\":true}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.postType").value("ADMIN_ANNOUNCEMENT"));

        mockMvc.perform(post("/api/v1/posts/alumni")
                        .header("Authorization", "Bearer alumni-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Hiring\",\"content\":\"Open roles\",\"pinned\":false}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.postType").value("ALUMNI_POST"));

        mockMvc.perform(post("/api/v1/posts/community")
                        .header("Authorization", "Bearer comm-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Workshop\",\"content\":\"Friday lab\",\"pinned\":false}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.postType").value("COMMUNITY_POST"));

        mockMvc.perform(post("/api/v1/posts/announcements")
                        .header("Authorization", "Bearer alumni-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Hack\",\"content\":\"Not allowed\",\"targetAudience\":\"BOTH\",\"allBranches\":true,\"pinned\":false}"))
                .andExpect(status().isForbidden());
    }

    private static FeedDtos.PostResponse samplePost(PostType type, UUID authorId) {
        return new FeedDtos.PostResponse(
                UUID.randomUUID(), type, authorId, "Author", type.name(), null, null, null,
                "Title", "Content", null, List.of(), null, null,
                type == PostType.ADMIN_ANNOUNCEMENT ? TargetAudience.BOTH : null,
                true, List.of("ALL"), List.of(), false, null, null, null, false,
                0, false, 0, List.of(), true, true, true, Instant.now(), Instant.now()
        );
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
