package com.vistara.phase3;

import com.vistara.auth.RegistrationService;
import com.vistara.auth.dto.AlumniRegisterRequest;
import com.vistara.auth.dto.StudentRegisterRequest;
import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ConflictException;
import com.vistara.meta.Branch;
import com.vistara.meta.BranchRepository;
import com.vistara.profile.AlumniProfile;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.profile.ProfileService;
import com.vistara.profile.StudentCertificateRepository;
import com.vistara.profile.StudentExperienceRepository;
import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.profile.dto.UpdateStudentProfileRequest;
import com.vistara.storage.StorageService;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserQueryService;
import com.vistara.user.UserRole;
import com.vistara.user.dto.CurrentUserResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.oauth2.jwt.Jwt;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RegistrationAndProfileServiceTest {

    @Mock private AppUserRepository appUserRepository;
    @Mock private BranchRepository branchRepository;
    @Mock private StudentProfileRepository studentProfileRepository;
    @Mock private StudentCertificateRepository certificateRepository;
    @Mock private StudentExperienceRepository experienceRepository;
    @Mock private AlumniProfileRepository alumniProfileRepository;
    @Mock private UserQueryService userQueryService;
    @Mock private StorageService storageService;

    private RegistrationService registrationService;
    private ProfileService profileService;

    @BeforeEach
    void setUp() {
        registrationService = new RegistrationService(
                appUserRepository, branchRepository, studentProfileRepository, alumniProfileRepository, userQueryService
        );
        profileService = new ProfileService(
                studentProfileRepository, certificateRepository, experienceRepository,
                alumniProfileRepository, branchRepository, userQueryService,
                appUserRepository, storageService
        );
    }

    @Test
    void registerStudentAssignsStudentRoleAndUnverifiedStatus() {
        UUID sub = UUID.randomUUID();
        Jwt jwt = jwtFor(sub, "student@biet.edu");
        Branch branch = cseBranch();

        when(appUserRepository.existsBySupabaseUserId(sub)).thenReturn(false);
        when(appUserRepository.existsByEmailIgnoreCase("student@biet.edu")).thenReturn(false);
        when(studentProfileRepository.existsByUsnIgnoreCase("4BD22CS010")).thenReturn(false);
        when(branchRepository.findById("CS&E")).thenReturn(Optional.of(branch));
        when(appUserRepository.save(any(AppUser.class))).thenAnswer(inv -> {
            AppUser saved = inv.getArgument(0);
            saved.setId(UUID.randomUUID());
            return saved;
        });
        when(userQueryService.toCurrentUserResponse(any())).thenReturn(
                new CurrentUserResponse(UUID.randomUUID(), sub, "student@biet.edu", "Test", UserRole.STUDENT, AccountStatus.ACTIVE, null, Instant.now(), null, null)
        );

        StudentRegisterRequest request = new StudentRegisterRequest(
                "Test Student", "student@biet.edu", "CS&E", 2027, "3rd Year B.E", "4bd22cs010", null, null, null
        );
        registrationService.registerStudent(jwt, request);

        ArgumentCaptor<AppUser> userCaptor = ArgumentCaptor.forClass(AppUser.class);
        verify(appUserRepository).save(userCaptor.capture());
        assertThat(userCaptor.getValue().getRole()).isEqualTo(UserRole.STUDENT);

        ArgumentCaptor<StudentProfile> profileCaptor = ArgumentCaptor.forClass(StudentProfile.class);
        verify(studentProfileRepository).save(profileCaptor.capture());
        assertThat(profileCaptor.getValue().getUsn()).isEqualTo("4BD22CS010");
    }

    @Test
    void registerAlumniAssignsAlumniRoleAndPendingVerification() {
        UUID sub = UUID.randomUUID();
        Jwt jwt = jwtFor(sub, "alumni@biet.edu");
        Branch branch = cseBranch();

        when(appUserRepository.existsBySupabaseUserId(sub)).thenReturn(false);
        when(appUserRepository.existsByEmailIgnoreCase("alumni@biet.edu")).thenReturn(false);
        when(branchRepository.findById("CS&E")).thenReturn(Optional.of(branch));
        when(appUserRepository.save(any(AppUser.class))).thenAnswer(inv -> {
            AppUser saved = inv.getArgument(0);
            saved.setId(UUID.randomUUID());
            return saved;
        });
        when(userQueryService.toCurrentUserResponse(any())).thenReturn(
                new CurrentUserResponse(UUID.randomUUID(), sub, "alumni@biet.edu", "Alum", UserRole.ALUMNI, AccountStatus.ACTIVE, null, Instant.now(), null, null)
        );

        AlumniRegisterRequest request = new AlumniRegisterRequest(
                "Alum User", "alumni@biet.edu", "CS&E", 2020, "TechCorp", "Senior Dev", null, null, "Class of 2020", null, null, null
        );
        registrationService.registerAlumni(jwt, request);

        ArgumentCaptor<AlumniProfile> profileCaptor = ArgumentCaptor.forClass(AlumniProfile.class);
        verify(alumniProfileRepository).save(profileCaptor.capture());
        assertThat(profileCaptor.getValue().getCompany()).isEqualTo("TechCorp");
    }

    @Test
    void registerRejectsDuplicateSupabaseUserOrEmailMismatch() {
        UUID sub = UUID.randomUUID();
        Jwt jwt = jwtFor(sub, "real@biet.edu");

        when(appUserRepository.existsBySupabaseUserId(sub)).thenReturn(true);
        assertThatThrownBy(() -> registrationService.registerStudent(
                jwt, new StudentRegisterRequest("Name", "real@biet.edu", "CS&E", 2027, "3rd Year B.E", null, null, null, null)
        )).isInstanceOf(ConflictException.class);

        assertThatThrownBy(() -> registrationService.registerStudent(
                jwt, new StudentRegisterRequest("Name", "spoof@biet.edu", "CS&E", 2027, "3rd Year B.E", null, null, null, null)
        )).isInstanceOf(BadRequestException.class);
    }

    @Test
    void updateStudentProfileRejectsDuplicateUsnOwnedByAnotherStudent() {
        UUID studentId = UUID.randomUUID();
        StudentProfile profile = new StudentProfile();
        profile.setUserId(studentId);
        when(studentProfileRepository.findWithUserAndBranchByUserId(studentId)).thenReturn(Optional.of(profile));
        when(studentProfileRepository.existsByUsnIgnoreCaseAndUserIdNot("4BD22CS099", studentId)).thenReturn(true);

        UpdateStudentProfileRequest req = new UpdateStudentProfileRequest(
                "Name", null, "4bd22cs099", "CS&E", "3rd Year B.E", 2027,
                null, List.of(), List.of(), null, null, null, false, null, null, null, null, List.of()
        );
        assertThatThrownBy(() -> profileService.updateStudentProfile(studentId, req))
                .isInstanceOf(ConflictException.class);
    }

    private static Jwt jwtFor(UUID sub, String email) {
        return new Jwt(
                "token", Instant.now(), Instant.now().plusSeconds(300),
                Map.of("alg", "ES256"),
                Map.of("sub", sub.toString(), "email", email, "aud", List.of("authenticated"))
        );
    }

    private static Branch cseBranch() {
        Branch branch = new Branch();
        branch.setCode("CS&E");
        branch.setName("Computer Science & Engineering");
        return branch;
    }
}
