package com.vistara.profile;

import com.vistara.common.exception.ForbiddenException;
import com.vistara.common.exception.GlobalExceptionHandler;
import com.vistara.config.CorsConfig;
import com.vistara.config.CorsProperties;
import com.vistara.profile.dto.ResumeSharingResponse;
import com.vistara.profile.dto.StudentProfileDto;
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
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.charset.StandardCharsets;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = ProfileController.class)
@Import({
        SecurityConfig.class,
        CorsConfig.class,
        CorsProperties.class,
        GlobalExceptionHandler.class,
        SupabaseJwtAuthenticationConverter.class,
        RestAuthenticationEntryPoint.class,
        RestAccessDeniedHandler.class
})
class Phase15CProfileStorageWebMvcTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private AppUserRepository appUserRepository;

    @MockitoBean
    private ProfileService profileService;

    @Test
    void ownerCanUploadAvatarAndResumeAndDeleteResume() throws Exception {
        UUID studentId = mockActiveUser("student-jwt", UserRole.STUDENT);
        MockMultipartFile png = new MockMultipartFile(
                "file", "avatar.png", "image/png", new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A});
        when(profileService.uploadAvatar(any(), any()))
                .thenReturn(Map.of("avatarUrl", "https://example.supabase.co/storage/v1/object/public/vistara-public/avatars/1.png"));

        mockMvc.perform(multipart("/api/v1/profiles/me/avatar")
                        .file(png)
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.avatarUrl").exists());

        MockMultipartFile pdf = new MockMultipartFile(
                "file", "cv.pdf", "application/pdf", "%PDF-1.7\n".getBytes(StandardCharsets.UTF_8));
        StudentProfileDto profileWithResume = new StudentProfileDto(
                studentId, "Student One", "s1@biet.edu", null, "4BD22CS001",
                "CS&E", "Computer Science & Engineering", "3rd Year B.E", 2027,
                null, List.of(), List.of(), null, null, null,
                null, "cv.pdf", 1024L, true,
                false, null, null, null, TeammateVisibility.PUBLIC, List.of(),
                StudentVerificationStatus.UNVERIFIED, List.of(), List.of(), Instant.now()
        );
        when(profileService.uploadStudentResume(any(), any())).thenReturn(profileWithResume);

        mockMvc.perform(multipart("/api/v1/profiles/student/me/resume")
                        .file(pdf)
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasResume").value(true))
                .andExpect(jsonPath("$.resumeFileName").value("cv.pdf"));

        when(profileService.deleteStudentResume(studentId)).thenReturn(new StudentProfileDto(
                studentId, "Student One", "s1@biet.edu", null, "4BD22CS001",
                "CS&E", "Computer Science & Engineering", "3rd Year B.E", 2027,
                null, List.of(), List.of(), null, null, null,
                null, null, null, false,
                false, null, null, null, TeammateVisibility.PUBLIC, List.of(),
                StudentVerificationStatus.UNVERIFIED, List.of(), List.of(), Instant.now()
        ));

        mockMvc.perform(delete("/api/v1/profiles/student/me/resume")
                        .header("Authorization", "Bearer student-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasResume").value(false));
    }

    @Test
    void enforcesOwnerOrAdminForPrivateResumeAndCertificateDownloads() throws Exception {
        UUID student1 = mockActiveUser("student1-jwt", UserRole.STUDENT);
        mockActiveUser("student2-jwt", UserRole.STUDENT);
        mockActiveUser("alumni-jwt", UserRole.ALUMNI);
        mockActiveUser("admin-jwt", UserRole.ADMIN);
        UUID certId = UUID.randomUUID();

        when(profileService.getStudentResumeDownloadUrl(any(), eq(student1)))
                .thenAnswer(inv -> {
                    var actor = (com.vistara.security.VistaraUserPrincipal) inv.getArgument(0);
                    if (!actor.appUserId().equals(student1) && actor.role() != UserRole.ADMIN) {
                        throw new ForbiddenException("Forbidden");
                    }
                    return new StorageDtos.SignedUrlResponse("resumes/" + student1 + "/cv.pdf", "https://signed.example/cv", 120);
                });

        when(profileService.getCertificateDownloadUrl(any(), eq(student1), eq(certId)))
                .thenAnswer(inv -> {
                    var actor = (com.vistara.security.VistaraUserPrincipal) inv.getArgument(0);
                    if (!actor.appUserId().equals(student1) && actor.role() != UserRole.ADMIN) {
                        throw new ForbiddenException("Forbidden");
                    }
                    return new StorageDtos.SignedUrlResponse("certificates/" + student1 + "/c.pdf", "https://signed.example/c", 120);
                });

        // Unauthenticated rejected
        mockMvc.perform(get("/api/v1/profiles/student/" + student1 + "/resume/download"))
                .andExpect(status().isUnauthorized());

        // Other student rejected
        mockMvc.perform(get("/api/v1/profiles/student/" + student1 + "/resume/download")
                        .header("Authorization", "Bearer student2-jwt"))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/profiles/student/" + student1 + "/certificates/" + certId + "/download")
                        .header("Authorization", "Bearer student2-jwt"))
                .andExpect(status().isForbidden());

        // Alumni cannot upload student resume
        MockMultipartFile pdf = new MockMultipartFile(
                "file", "cv.pdf", "application/pdf", "%PDF-1.7\n".getBytes(StandardCharsets.UTF_8));
        mockMvc.perform(multipart("/api/v1/profiles/student/me/resume")
                        .file(pdf)
                        .header("Authorization", "Bearer alumni-jwt"))
                .andExpect(status().isForbidden());

        // Owner and Admin succeed
        mockMvc.perform(get("/api/v1/profiles/student/" + student1 + "/resume/download")
                        .header("Authorization", "Bearer student1-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.expiresInSeconds").value(120));
        mockMvc.perform(get("/api/v1/profiles/student/" + student1 + "/certificates/" + certId + "/download")
                        .header("Authorization", "Bearer admin-jwt"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.expiresInSeconds").value(120));
    }

    @Test
    void onlyStudentCanUpdateOwnResumeSharingPreference() throws Exception {
        UUID studentId = mockActiveUser("student-jwt", UserRole.STUDENT);
        mockActiveUser("alumni-jwt", UserRole.ALUMNI);
        mockActiveUser("admin-jwt", UserRole.ADMIN);

        when(profileService.updateResumeSharing(studentId, true))
                .thenReturn(new ResumeSharingResponse(true));

        mockMvc.perform(patch("/api/v1/profiles/student/me/resume-sharing")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"allowAlumniAccess\": true}"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(patch("/api/v1/profiles/student/me/resume-sharing")
                        .header("Authorization", "Bearer alumni-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"allowAlumniAccess\": true}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/v1/profiles/student/me/resume-sharing")
                        .header("Authorization", "Bearer admin-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"allowAlumniAccess\": true}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/v1/profiles/student/me/resume-sharing")
                        .header("Authorization", "Bearer student-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"allowAlumniAccess\": true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allowAlumniAccess").value(true));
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
