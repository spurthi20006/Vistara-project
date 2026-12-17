package com.vistara.storage;

import com.vistara.common.exception.GlobalExceptionHandler;
import com.vistara.config.CorsConfig;
import com.vistara.config.CorsProperties;
import com.vistara.security.RestAccessDeniedHandler;
import com.vistara.security.RestAuthenticationEntryPoint;
import com.vistara.security.SecurityConfig;
import com.vistara.security.SupabaseJwtAuthenticationConverter;
import com.vistara.storage.dto.StorageDtos;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = StorageController.class)
@Import({
        SecurityConfig.class,
        CorsConfig.class,
        CorsProperties.class,
        GlobalExceptionHandler.class,
        SupabaseJwtAuthenticationConverter.class,
        RestAuthenticationEntryPoint.class,
        RestAccessDeniedHandler.class,
        StorageProperties.class,
        StorageService.class
})
class StorageControllerWebMvcTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private AppUserRepository appUserRepository;

    @MockitoBean
    private SupabaseStorageClient supabaseStorageClient;

    @Test
    void rejectsUnauthenticatedUploadAndSignedUrlRequests() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "resume.pdf", "application/pdf", "%PDF-1.7\n".getBytes(StandardCharsets.UTF_8));

        mockMvc.perform(multipart("/api/v1/storage/upload").file(file).param("category", "RESUME"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/v1/storage/signed-url").param("path", "resumes/123/file.pdf"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void studentCanUploadPrivateResumeAndFetchOwnSignedUrlButNotOthers() throws Exception {
        UUID studentId = mockActiveUser("student-jwt", UserRole.STUDENT);
        UUID otherId = UUID.randomUUID();
        MockMultipartFile file = new MockMultipartFile(
                "file", "resume.pdf", "application/pdf", "%PDF-1.7\ncontent".getBytes(StandardCharsets.UTF_8));

        mockMvc.perform(multipart("/api/v1/storage/upload")
                        .file(file)
                        .param("category", "RESUME")
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.bucket").value("vistara-private"))
                .andExpect(jsonPath("$.isPublic").value(false))
                .andExpect(jsonPath("$.url").doesNotExist());

        String ownPath = "resumes/" + studentId + "/doc.pdf";
        String otherPath = "resumes/" + otherId + "/doc.pdf";

        when(supabaseStorageClient.createSignedUrl(eq("vistara-private"), eq(ownPath), eq(120)))
                .thenReturn("https://example.supabase.co/storage/v1/object/sign/vistara-private/token");

        mockMvc.perform(get("/api/v1/storage/signed-url")
                        .param("path", ownPath)
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.expiresInSeconds").value(120))
                .andExpect(jsonPath("$.signedUrl").exists());

        mockMvc.perform(get("/api/v1/storage/signed-url")
                        .param("path", otherPath)
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isForbidden());
    }

    private UUID mockActiveUser(String token, UserRole role) {
        UUID supabaseId = UUID.randomUUID();
        UUID appUserId = UUID.randomUUID();
        Jwt jwt = Jwt.withTokenValue(token)
                .header("alg", "ES256")
                .subject(supabaseId.toString())
                .claim("email", role.name().toLowerCase() + "@biet.edu")
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(3600))
                .build();
        when(jwtDecoder.decode(token)).thenReturn(jwt);

        AppUser user = new AppUser();
        user.setId(appUserId);
        user.setSupabaseUserId(supabaseId);
        user.setEmail(role.name().toLowerCase() + "@biet.edu");
        user.setFullName(role.name() + " User");
        user.setRole(role);
        user.setAccountStatus(AccountStatus.ACTIVE);
        when(appUserRepository.findBySupabaseUserId(supabaseId)).thenReturn(Optional.of(user));
        return appUserId;
    }
}
