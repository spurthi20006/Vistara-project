package com.vistara.phase4;

import com.vistara.admin.AdminBootstrapProperties;
import com.vistara.admin.AdminBootstrapRunner;
import com.vistara.admin.AdminUserService;
import com.vistara.admin.AdminVerificationService;
import com.vistara.admin.AuditLogService;
import com.vistara.admin.dto.AdminUpdateUserRequest;
import com.vistara.admin.dto.BulkStudentVerificationRequest;
import com.vistara.admin.dto.DeleteUserRequest;
import com.vistara.admin.dto.UpdateAccountStatusRequest;
import com.vistara.admin.dto.UpdateAlumniVerificationRequest;
import com.vistara.admin.dto.UpdateStudentVerificationRequest;
import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ConflictException;
import com.vistara.meta.Branch;
import com.vistara.meta.BranchRepository;
import com.vistara.profile.AlumniProfile;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.profile.AlumniVerificationStatus;
import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.profile.StudentVerificationStatus;
import com.vistara.supabase.SupabaseAdminClient;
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
import org.springframework.boot.DefaultApplicationArguments;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AdminServicesTest {

    @Mock private AppUserRepository appUserRepository;
    @Mock private StudentProfileRepository studentProfileRepository;
    @Mock private AlumniProfileRepository alumniProfileRepository;
    @Mock private BranchRepository branchRepository;
    @Mock private SupabaseAdminClient supabaseAdminClient;
    @Mock private UserQueryService userQueryService;
    @Mock private AuditLogService auditLogService;

    private AdminUserService adminUserService;
    private AdminVerificationService adminVerificationService;

    @BeforeEach
    void setUp() {
        adminUserService = new AdminUserService(
                appUserRepository, studentProfileRepository, alumniProfileRepository,
                branchRepository, supabaseAdminClient, userQueryService, auditLogService
        );
        adminVerificationService = new AdminVerificationService(
                studentProfileRepository, alumniProfileRepository, auditLogService
        );
    }

    @Test
    void enforcesSelfProtectionAndLastActiveAdminGuards() {
        UUID adminId = UUID.randomUUID();
        AppUser admin = user(adminId, "admin@biet.edu", UserRole.ADMIN, AccountStatus.ACTIVE);

        assertThatThrownBy(() -> adminUserService.updateAccountStatus(
                adminId, adminId, new UpdateAccountStatusRequest(AccountStatus.SUSPENDED, "test")
        )).isInstanceOf(BadRequestException.class);

        assertThatThrownBy(() -> adminUserService.softDeleteUser(
                adminId, adminId, new DeleteUserRequest("test")
        )).isInstanceOf(BadRequestException.class);

        UUID otherAdminId = UUID.randomUUID();
        AppUser otherAdmin = user(otherAdminId, "only-admin@biet.edu", UserRole.ADMIN, AccountStatus.ACTIVE);
        when(appUserRepository.findById(otherAdminId)).thenReturn(Optional.of(otherAdmin));
        when(appUserRepository.countByRoleAndAccountStatusAndDeletedAtIsNull(UserRole.ADMIN, AccountStatus.ACTIVE))
                .thenReturn(1L);

        assertThatThrownBy(() -> adminUserService.updateAccountStatus(
                adminId, otherAdminId, new UpdateAccountStatusRequest(AccountStatus.SUSPENDED, "test")
        )).isInstanceOf(ConflictException.class);

        assertThatThrownBy(() -> adminUserService.softDeleteUser(
                adminId, otherAdminId, new DeleteUserRequest("test")
        )).isInstanceOf(ConflictException.class);
    }

    @Test
    void roleMigrationCreatesTargetProfileAndAudits() {
        UUID adminId = UUID.randomUUID();
        UUID targetId = UUID.randomUUID();
        AppUser studentUser = user(targetId, "grad@biet.edu", UserRole.STUDENT, AccountStatus.ACTIVE);
        Branch cse = new Branch();
        cse.setCode("CS&E");
        cse.setName("Computer Science & Engineering");

        when(appUserRepository.findById(targetId)).thenReturn(Optional.of(studentUser));
        when(appUserRepository.save(any(AppUser.class))).thenAnswer(inv -> inv.getArgument(0));
        when(alumniProfileRepository.findById(targetId)).thenReturn(Optional.empty());
        when(branchRepository.findById("CS&E")).thenReturn(Optional.of(cse));
        when(alumniProfileRepository.save(any(AlumniProfile.class))).thenAnswer(inv -> inv.getArgument(0));
        when(alumniProfileRepository.findWithUserAndBranchByUserId(targetId)).thenReturn(Optional.empty());

        var detail = adminUserService.updateUser(
                adminId,
                targetId,
                new AdminUpdateUserRequest("Graduated Student", UserRole.ALUMNI, "CS&E", null, 2024, null, "Infosys", "Engineer")
        );

        assertThat(detail.role()).isEqualTo(UserRole.ALUMNI);
        verify(alumniProfileRepository).save(any(AlumniProfile.class));
        verify(auditLogService).record(eq(adminId), eq("USER_ROLE_MIGRATED"), eq("APP_USER"), eq(targetId), eq("grad@biet.edu"), eq("ALUMNI"), eq(null), any());
    }

    @Test
    void studentVerificationDoesNotAlterAccountStatusOrRoleAndBulkWorks() {
        UUID adminId = UUID.randomUUID();
        UUID s1 = UUID.randomUUID();
        UUID s2 = UUID.randomUUID();
        Branch cse = new Branch();
        cse.setCode("CS&E");
        cse.setName("Computer Science & Engineering");

        StudentProfile p1 = studentProfile(s1, "s1@biet.edu", cse);
        StudentProfile p2 = studentProfile(s2, "s2@biet.edu", cse);

        when(studentProfileRepository.findWithUserAndBranchByUserId(s1)).thenReturn(Optional.of(p1));
        when(studentProfileRepository.save(any(StudentProfile.class))).thenAnswer(inv -> inv.getArgument(0));

        var item = adminVerificationService.updateStudentVerification(
                adminId, s1, new UpdateStudentVerificationRequest(StudentVerificationStatus.VERIFIED, "USN verified")
        );
        assertThat(item.verificationStatus()).isEqualTo(StudentVerificationStatus.VERIFIED);
        assertThat(p1.getUser().getAccountStatus()).isEqualTo(AccountStatus.ACTIVE);
        assertThat(p1.getUser().getRole()).isEqualTo(UserRole.STUDENT);

        when(studentProfileRepository.findAllById(List.of(s1, s2))).thenReturn(List.of(p1, p2));
        var bulk = adminVerificationService.bulkUpdateStudentVerifications(
                adminId, new BulkStudentVerificationRequest(List.of(s1, s2), StudentVerificationStatus.VERIFIED, "Batch verified")
        );
        assertThat(bulk.updatedCount()).isEqualTo(2);
    }

    @Test
    void alumniRejectionRequiresReason() {
        UUID adminId = UUID.randomUUID();
        UUID alumniId = UUID.randomUUID();
        Branch cse = new Branch();
        cse.setCode("CS&E");
        cse.setName("Computer Science & Engineering");
        AlumniProfile profile = new AlumniProfile();
        profile.setUserId(alumniId);
        profile.setUser(user(alumniId, "alum@biet.edu", UserRole.ALUMNI, AccountStatus.ACTIVE));
        profile.setBranch(cse);

        when(alumniProfileRepository.findWithUserAndBranchByUserId(alumniId)).thenReturn(Optional.of(profile));

        assertThatThrownBy(() -> adminVerificationService.updateAlumniVerification(
                adminId, alumniId, new UpdateAlumniVerificationRequest(UpdateAlumniVerificationRequest.Action.REJECT, " ")
        )).isInstanceOf(BadRequestException.class);
    }

    @Test
    void bootstrapRunnerIsIdempotentAndProvisionsInitialAdminWhenEnabled() {
        AdminBootstrapProperties props = new AdminBootstrapProperties();
        props.setEnabled(true);
        props.setEmail("admin@vistara.edu.in");
        props.setPassword("StrongPass#2026");
        props.setFullName("Chief Admin");

        AdminBootstrapRunner runner = new AdminBootstrapRunner(props, appUserRepository, supabaseAdminClient, auditLogService);

        when(appUserRepository.countByRoleAndAccountStatusAndDeletedAtIsNull(UserRole.ADMIN, AccountStatus.ACTIVE))
                .thenReturn(1L);
        runner.run(new DefaultApplicationArguments());
        verify(supabaseAdminClient, never()).createUser(any(), any(), any(), eq(true));

        UUID supaId = UUID.randomUUID();
        UUID appId = UUID.randomUUID();
        when(appUserRepository.countByRoleAndAccountStatusAndDeletedAtIsNull(UserRole.ADMIN, AccountStatus.ACTIVE))
                .thenReturn(0L);
        when(appUserRepository.existsByEmailIgnoreCase("admin@vistara.edu.in")).thenReturn(false);
        when(supabaseAdminClient.createUser("admin@vistara.edu.in", "StrongPass#2026", "Chief Admin", true))
                .thenReturn(supaId);
        when(appUserRepository.save(any(AppUser.class))).thenAnswer(inv -> {
            AppUser u = inv.getArgument(0);
            u.setId(appId);
            return u;
        });

        runner.run(new DefaultApplicationArguments());
        verify(auditLogService).record(eq(appId), eq("ADMIN_BOOTSTRAPPED"), eq("APP_USER"), eq(appId), eq("admin@vistara.edu.in"), eq("ADMIN"), any(), any());
    }

    @Test
    void softDeletesStudentAndAlumniWithMeaningfulReasonAndPreservesAudit() {
        UUID adminId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID alumniId = UUID.randomUUID();

        AppUser student = user(studentId, "student.del@biet.edu", UserRole.STUDENT, AccountStatus.ACTIVE);
        AppUser alumni = user(alumniId, "alumni.del@biet.edu", UserRole.ALUMNI, AccountStatus.ACTIVE);

        when(appUserRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(appUserRepository.findById(alumniId)).thenReturn(Optional.of(alumni));
        when(appUserRepository.save(any(AppUser.class))).thenAnswer(inv -> inv.getArgument(0));

        adminUserService.softDeleteUser(adminId, studentId, new DeleteUserRequest("Graduated and requested deactivation."));
        assertThat(student.getDeletedAt()).isNotNull();
        assertThat(student.getDeletedBy()).isEqualTo(adminId);
        assertThat(student.getDeletionReason()).isEqualTo("Graduated and requested deactivation.");
        verify(auditLogService).record(
                eq(adminId),
                eq("USER_SOFT_DELETED"),
                eq("APP_USER"),
                eq(studentId),
                eq("student.del@biet.edu"),
                eq("STUDENT"),
                eq("Graduated and requested deactivation."),
                any()
        );

        adminUserService.softDeleteUser(adminId, alumniId, new DeleteUserRequest("Duplicate alumni profile removed."));
        assertThat(alumni.getDeletedAt()).isNotNull();
        assertThat(alumni.getDeletedBy()).isEqualTo(adminId);
        assertThat(alumni.getDeletionReason()).isEqualTo("Duplicate alumni profile removed.");
        verify(auditLogService).record(
                eq(adminId),
                eq("USER_SOFT_DELETED"),
                eq("APP_USER"),
                eq(alumniId),
                eq("alumni.del@biet.edu"),
                eq("ALUMNI"),
                eq("Duplicate alumni profile removed."),
                any()
        );
    }

    @Test
    void softDeleteRejectsMissingOrTooShortReason() {
        UUID adminId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        AppUser student = user(studentId, "student.nodelete@biet.edu", UserRole.STUDENT, AccountStatus.ACTIVE);
        when(appUserRepository.findById(studentId)).thenReturn(Optional.of(student));

        assertThatThrownBy(() -> adminUserService.softDeleteUser(adminId, studentId, null))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> adminUserService.softDeleteUser(adminId, studentId, new DeleteUserRequest("   ")))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> adminUserService.softDeleteUser(adminId, studentId, new DeleteUserRequest("abc")))
                .isInstanceOf(BadRequestException.class);

        verify(appUserRepository, never()).save(student);
        verify(auditLogService, never()).record(any(), eq("USER_SOFT_DELETED"), any(), any(), any(), any(), any(), any());
    }

    private static AppUser user(UUID id, String email, UserRole role, AccountStatus status) {
        AppUser u = new AppUser();
        u.setId(id);
        u.setSupabaseUserId(UUID.randomUUID());
        u.setEmail(email);
        u.setFullName("User");
        u.setRole(role);
        u.setAccountStatus(status);
        return u;
    }

    private static StudentProfile studentProfile(UUID id, String email, Branch branch) {
        StudentProfile p = new StudentProfile();
        p.setUserId(id);
        p.setUser(user(id, email, UserRole.STUDENT, AccountStatus.ACTIVE));
        p.setBranch(branch);
        p.setVerificationStatus(StudentVerificationStatus.UNVERIFIED);
        return p;
    }
}
