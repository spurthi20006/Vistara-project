package com.vistara.profile;

import com.vistara.common.exception.ForbiddenException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.meta.Branch;
import com.vistara.meta.BranchRepository;
import com.vistara.profile.dto.ResumeSharingResponse;
import com.vistara.security.VistaraUserPrincipal;
import com.vistara.storage.StorageService;
import com.vistara.storage.dto.StorageDtos;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserQueryService;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class Phase15C1ResumeSharingTest {

    @Mock private StudentProfileRepository studentProfileRepository;
    @Mock private StudentCertificateRepository certificateRepository;
    @Mock private StudentExperienceRepository experienceRepository;
    @Mock private AlumniProfileRepository alumniProfileRepository;
    @Mock private BranchRepository branchRepository;
    @Mock private UserQueryService userQueryService;
    @Mock private AppUserRepository appUserRepository;
    @Mock private StorageService storageService;

    private ProfileService profileService;

    private final UUID ownerId = UUID.randomUUID();
    private final UUID otherStudentId = UUID.randomUUID();
    private final UUID approvedAlumniId = UUID.randomUUID();
    private final UUID pendingAlumniId = UUID.randomUUID();
    private final UUID rejectedAlumniId = UUID.randomUUID();
    private final UUID communityId = UUID.randomUUID();
    private final UUID adminId = UUID.randomUUID();

    private StudentProfile studentProfile;

    @BeforeEach
    void setUp() {
        profileService = new ProfileService(
                studentProfileRepository, certificateRepository, experienceRepository,
                alumniProfileRepository, branchRepository, userQueryService,
                appUserRepository, storageService
        );

        Branch branch = new Branch();
        branch.setCode("CS&E");
        branch.setName("Computer Science & Engineering");

        AppUser ownerUser = activeUser(ownerId, UserRole.STUDENT, "owner@biet.edu");
        studentProfile = new StudentProfile();
        studentProfile.setUserId(ownerId);
        studentProfile.setUser(ownerUser);
        studentProfile.setBranch(branch);
        studentProfile.setResumeStoragePath("resumes/" + ownerId + "/cv.pdf");
        studentProfile.setResumeFileName("cv.pdf");
    }

    @Test
    void defaultPreferenceIsFalseAndStudentCanToggleIt() {
        assertFalse(studentProfile.isAllowAlumniResumeAccess());

        when(studentProfileRepository.findWithUserAndBranchByUserId(ownerId))
                .thenReturn(Optional.of(studentProfile));
        when(studentProfileRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        ResumeSharingResponse enabled = profileService.updateResumeSharing(ownerId, true);
        assertTrue(enabled.allowAlumniAccess());
        assertTrue(studentProfile.isAllowAlumniResumeAccess());

        ResumeSharingResponse disabled = profileService.updateResumeSharing(ownerId, false);
        assertFalse(disabled.allowAlumniAccess());
        assertFalse(studentProfile.isAllowAlumniResumeAccess());
    }

    @Test
    void enforcesResumeDownloadAuthorizationMatrixAndKeepsCertificatesPrivate() {
        when(studentProfileRepository.findWithUserAndBranchByUserId(ownerId))
                .thenReturn(Optional.of(studentProfile));
        when(storageService.createAuthorizedPrivateDownloadUrl("resumes/" + ownerId + "/cv.pdf"))
                .thenReturn(new StorageDtos.SignedUrlResponse("resumes/" + ownerId + "/cv.pdf", "https://signed.example/cv", 120));

        VistaraUserPrincipal owner = principal(ownerId, UserRole.STUDENT);
        VistaraUserPrincipal admin = principal(adminId, UserRole.ADMIN);
        VistaraUserPrincipal otherStudent = principal(otherStudentId, UserRole.STUDENT);
        VistaraUserPrincipal community = principal(communityId, UserRole.COMMUNITY);
        VistaraUserPrincipal approvedAlumni = principal(approvedAlumniId, UserRole.ALUMNI);
        VistaraUserPrincipal pendingAlumni = principal(pendingAlumniId, UserRole.ALUMNI);
        VistaraUserPrincipal rejectedAlumni = principal(rejectedAlumniId, UserRole.ALUMNI);

        when(alumniProfileRepository.findWithUserAndBranchByUserId(approvedAlumniId))
                .thenReturn(Optional.of(alumniProfile(approvedAlumniId, AlumniVerificationStatus.APPROVED, AccountStatus.ACTIVE, null)));
        when(alumniProfileRepository.findWithUserAndBranchByUserId(pendingAlumniId))
                .thenReturn(Optional.of(alumniProfile(pendingAlumniId, AlumniVerificationStatus.PENDING, AccountStatus.ACTIVE, null)));
        when(alumniProfileRepository.findWithUserAndBranchByUserId(rejectedAlumniId))
                .thenReturn(Optional.of(alumniProfile(rejectedAlumniId, AlumniVerificationStatus.REJECTED, AccountStatus.ACTIVE, null)));

        // Sharing OFF (default): Owner and Admin allowed; Approved Alumni denied
        assertEquals(120, profileService.getStudentResumeDownloadUrl(owner, ownerId).expiresInSeconds());
        assertEquals(120, profileService.getStudentResumeDownloadUrl(admin, ownerId).expiresInSeconds());
        assertThrows(ForbiddenException.class, () -> profileService.getStudentResumeDownloadUrl(approvedAlumni, ownerId));
        assertThrows(ForbiddenException.class, () -> profileService.getStudentResumeDownloadUrl(otherStudent, ownerId));
        assertThrows(ForbiddenException.class, () -> profileService.getStudentResumeDownloadUrl(community, ownerId));
        assertThrows(ForbiddenException.class, () -> profileService.getStudentResumeDownloadUrl(null, ownerId));

        // Sharing ON: Approved Alumni allowed; Pending/Rejected/OtherStudent/Community still denied
        studentProfile.setAllowAlumniResumeAccess(true);
        assertEquals(120, profileService.getStudentResumeDownloadUrl(approvedAlumni, ownerId).expiresInSeconds());
        assertThrows(ForbiddenException.class, () -> profileService.getStudentResumeDownloadUrl(pendingAlumni, ownerId));
        assertThrows(ForbiddenException.class, () -> profileService.getStudentResumeDownloadUrl(rejectedAlumni, ownerId));
        assertThrows(ForbiddenException.class, () -> profileService.getStudentResumeDownloadUrl(otherStudent, ownerId));
        assertThrows(ForbiddenException.class, () -> profileService.getStudentResumeDownloadUrl(community, ownerId));

        // Certificates remain strictly Owner/Admin only even when resume sharing is enabled
        assertThrows(ForbiddenException.class,
                () -> profileService.getCertificateDownloadUrl(approvedAlumni, ownerId, UUID.randomUUID()));

        // Inactive/deleted Alumni denied even if APPROVED
        when(alumniProfileRepository.findWithUserAndBranchByUserId(approvedAlumniId))
                .thenReturn(Optional.of(alumniProfile(approvedAlumniId, AlumniVerificationStatus.APPROVED, AccountStatus.SUSPENDED, null)));
        assertThrows(ForbiddenException.class, () -> profileService.getStudentResumeDownloadUrl(approvedAlumni, ownerId));

        // Deleted student target denied
        studentProfile.getUser().setDeletedAt(Instant.now());
        assertThrows(ResourceNotFoundException.class, () -> profileService.getStudentResumeDownloadUrl(admin, ownerId));
    }

    private static AppUser activeUser(UUID id, UserRole role, String email) {
        AppUser user = new AppUser();
        user.setId(id);
        user.setSupabaseUserId(UUID.randomUUID());
        user.setEmail(email);
        user.setFullName(role.name());
        user.setRole(role);
        user.setAccountStatus(AccountStatus.ACTIVE);
        return user;
    }

    private static VistaraUserPrincipal principal(UUID id, UserRole role) {
        return new VistaraUserPrincipal(id, UUID.randomUUID(), role.name().toLowerCase() + "@biet.edu", role, AccountStatus.ACTIVE);
    }

    private static AlumniProfile alumniProfile(UUID id, AlumniVerificationStatus status, AccountStatus accountStatus, Instant deletedAt) {
        AppUser user = activeUser(id, UserRole.ALUMNI, "alumni@biet.edu");
        user.setAccountStatus(accountStatus);
        user.setDeletedAt(deletedAt);
        AlumniProfile ap = new AlumniProfile();
        ap.setUserId(id);
        ap.setUser(user);
        ap.setVerificationStatus(status);
        return ap;
    }
}
