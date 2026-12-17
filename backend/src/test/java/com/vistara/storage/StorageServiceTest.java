package com.vistara.storage;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.security.VistaraUserPrincipal;
import com.vistara.storage.dto.StorageDtos;
import com.vistara.user.AccountStatus;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class StorageServiceTest {

    @Mock
    private SupabaseStorageClient supabaseStorageClient;

    private StorageProperties properties;
    private StorageService storageService;

    private final UUID studentId = UUID.randomUUID();
    private final UUID otherStudentId = UUID.randomUUID();
    private final UUID adminId = UUID.randomUUID();

    private VistaraUserPrincipal studentPrincipal;
    private VistaraUserPrincipal alumniPrincipal;
    private VistaraUserPrincipal adminPrincipal;

    @BeforeEach
    void setUp() {
        properties = new StorageProperties();
        properties.setPublicBucket("vistara-public");
        properties.setPrivateBucket("vistara-private");
        properties.setSignedUrlTtlSeconds(120);
        storageService = new StorageService(properties, supabaseStorageClient);

        studentPrincipal = new VistaraUserPrincipal(studentId, UUID.randomUUID(), "s@biet.edu", UserRole.STUDENT, AccountStatus.ACTIVE);
        alumniPrincipal = new VistaraUserPrincipal(UUID.randomUUID(), UUID.randomUUID(), "a@biet.edu", UserRole.ALUMNI, AccountStatus.ACTIVE);
        adminPrincipal = new VistaraUserPrincipal(adminId, UUID.randomUUID(), "admin@biet.edu", UserRole.ADMIN, AccountStatus.ACTIVE);
    }

    @Test
    void rejectsUnauthenticatedAndUnauthorizedUploads() {
        MockMultipartFile pdf = validPdf("resume.pdf");

        assertThrows(ForbiddenException.class,
                () -> storageService.upload(null, StorageAssetCategory.AVATAR, validPng("a.png")));

        // Alumni cannot upload Student RESUME
        assertThrows(ForbiddenException.class,
                () -> storageService.upload(alumniPrincipal, StorageAssetCategory.RESUME, pdf));

        // Student cannot upload FEED_IMAGE
        assertThrows(ForbiddenException.class,
                () -> storageService.upload(studentPrincipal, StorageAssetCategory.FEED_IMAGE, validPng("post.png")));
    }

    @Test
    void rejectsInvalidMimeTypesAndExecutableSignatures() {
        MockMultipartFile svg = new MockMultipartFile(
                "file", "avatar.svg", "image/svg+xml", "<svg/>".getBytes(StandardCharsets.UTF_8));
        assertThrows(BadRequestException.class,
                () -> storageService.upload(studentPrincipal, StorageAssetCategory.AVATAR, svg));

        MockMultipartFile exeAsPdf = new MockMultipartFile(
                "file", "resume.pdf", "application/pdf", new byte[]{0x4D, 0x5A, 0x00, 0x01, 0x02});
        BadRequestException sigEx = assertThrows(BadRequestException.class,
                () -> storageService.upload(studentPrincipal, StorageAssetCategory.RESUME, exeAsPdf));
        assertEquals("INVALID_FILE_SIGNATURE", sigEx.getErrorCode());

        MockMultipartFile fakePng = new MockMultipartFile(
                "file", "pic.png", "image/png", "not-actually-png-bytes".getBytes(StandardCharsets.UTF_8));
        BadRequestException pngEx = assertThrows(BadRequestException.class,
                () -> storageService.upload(studentPrincipal, StorageAssetCategory.AVATAR, fakePng));
        assertEquals("INVALID_FILE_SIGNATURE", pngEx.getErrorCode());

        MockMultipartFile batFile = new MockMultipartFile(
                "file", "evil.bat", "text/plain", "echo hi".getBytes(StandardCharsets.UTF_8));
        assertThrows(BadRequestException.class,
                () -> storageService.upload(studentPrincipal, StorageAssetCategory.DOCUMENT, batFile));
    }

    @Test
    void rejectsOversizedFiles() {
        byte[] over5Mb = new byte[(5 * 1024 * 1024) + 10];
        over5Mb[0] = '%';
        over5Mb[1] = 'P';
        over5Mb[2] = 'D';
        over5Mb[3] = 'F';
        over5Mb[4] = '-';
        MockMultipartFile bigResume = new MockMultipartFile("file", "big.pdf", "application/pdf", over5Mb);

        BadRequestException ex = assertThrows(BadRequestException.class,
                () -> storageService.upload(studentPrincipal, StorageAssetCategory.RESUME, bigResume));
        assertEquals("FILE_TOO_LARGE", ex.getErrorCode());
    }

    @Test
    void uploadsPublicAndPrivateObjectsWithUuidPaths() {
        when(supabaseStorageClient.buildPublicUrl(eq("vistara-public"), anyString()))
                .thenAnswer(inv -> "https://example.supabase.co/storage/v1/object/public/vistara-public/" + inv.getArgument(1));

        StorageDtos.UploadResponse publicRes = storageService.upload(
                studentPrincipal, StorageAssetCategory.AVATAR, validPng("my/../avatar.png"));
        assertTrue(publicRes.isPublic());
        assertNotNull(publicRes.url());
        assertTrue(publicRes.storagePath().startsWith("avatars/" + studentId + "/"));
        assertTrue(publicRes.storagePath().endsWith(".png"));

        StorageDtos.UploadResponse privateRes = storageService.upload(
                studentPrincipal, StorageAssetCategory.RESUME, validPdf("cv.pdf"));
        assertFalse(privateRes.isPublic());
        assertNull(privateRes.url());
        assertEquals("vistara-private", privateRes.bucket());
        assertTrue(privateRes.storagePath().startsWith("resumes/" + studentId + "/"));
        assertTrue(privateRes.storagePath().endsWith(".pdf"));

        StorageDtos.UploadResponse shotRes = storageService.upload(
                studentPrincipal, StorageAssetCategory.PROJECT_SCREENSHOT, validPng("shot.png"));
        assertTrue(shotRes.isPublic());
        assertTrue(shotRes.storagePath().startsWith("project-screenshots/" + studentId + "/"));
    }

    @Test
    void enforcesPrivateDownloadAuthorizationAndPathSafety() {
        String otherResumePath = "resumes/" + otherStudentId + "/" + UUID.randomUUID() + ".pdf";
        String ownResumePath = "resumes/" + studentId + "/" + UUID.randomUUID() + ".pdf";

        // Path traversal rejected
        assertThrows(BadRequestException.class,
                () -> storageService.createPrivateDownloadUrl(studentPrincipal, "resumes/../" + studentId + "/a.pdf"));

        // Non-owner (even if connected) cannot read another user's private resume
        assertThrows(ForbiddenException.class,
                () -> storageService.createPrivateDownloadUrl(studentPrincipal, otherResumePath));
        assertThrows(ForbiddenException.class,
                () -> StorageService.validateOwnedStoragePath(otherResumePath, studentPrincipal));

        // Owner and Admin are authorized
        when(supabaseStorageClient.createSignedUrl("vistara-private", ownResumePath, 120))
                .thenReturn("https://example.supabase.co/storage/v1/object/sign/vistara-private/token");

        StorageDtos.SignedUrlResponse ownerSigned = storageService.createPrivateDownloadUrl(studentPrincipal, ownResumePath);
        assertEquals(120, ownerSigned.expiresInSeconds());
        assertTrue(ownerSigned.signedUrl().contains("sign/vistara-private"));

        StorageDtos.SignedUrlResponse adminSigned = storageService.createPrivateDownloadUrl(adminPrincipal, ownResumePath);
        assertNotNull(adminSigned.signedUrl());
        verify(supabaseStorageClient, times(2)).createSignedUrl("vistara-private", ownResumePath, 120);
    }

    @Test
    void enforcesCommunityBannerRoleAndUpload() {
        VistaraUserPrincipal communityPrincipal = new VistaraUserPrincipal(
                UUID.randomUUID(), UUID.randomUUID(), "club@vistara.edu.in", UserRole.COMMUNITY, AccountStatus.ACTIVE);

        assertThrows(ForbiddenException.class,
                () -> storageService.upload(studentPrincipal, StorageAssetCategory.COMMUNITY_BANNER, validPng("banner.png")));

        when(supabaseStorageClient.buildPublicUrl(eq("vistara-public"), anyString()))
                .thenAnswer(inv -> "https://example.supabase.co/storage/v1/object/public/vistara-public/" + inv.getArgument(1));

        StorageDtos.UploadResponse bannerRes = storageService.upload(
                communityPrincipal, StorageAssetCategory.COMMUNITY_BANNER, validPng("banner.png"));
        assertTrue(bannerRes.isPublic());
        assertTrue(bannerRes.storagePath().startsWith("community-banners/" + communityPrincipal.appUserId() + "/"));
    }

    @Test
    void propagatesStorageServiceFailureCleanly() {
        doThrow(new BadRequestException("STORAGE_UPLOAD_FAILED", "Cloud storage unreachable"))
                .when(supabaseStorageClient).uploadObject(anyString(), anyString(), any(), anyString());

        BadRequestException ex = assertThrows(BadRequestException.class,
                () -> storageService.upload(studentPrincipal, StorageAssetCategory.AVATAR, validPng("a.png")));
        assertEquals("STORAGE_UPLOAD_FAILED", ex.getErrorCode());
    }

    private static MockMultipartFile validPng(String name) {
        byte[] png = new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00};
        return new MockMultipartFile("file", name, "image/png", png);
    }

    private static MockMultipartFile validPdf(String name) {
        byte[] pdf = "%PDF-1.7\n1 0 obj\n<<>>\nendobj\n".getBytes(StandardCharsets.UTF_8);
        return new MockMultipartFile("file", name, "application/pdf", pdf);
    }
}
