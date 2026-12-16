package com.vistara.phase11;

import com.vistara.common.exception.ForbiddenException;
import com.vistara.connection.UserConnectionRepository;
import com.vistara.hackathon.HackathonApplication;
import com.vistara.hackathon.HackathonApplicationRepository;
import com.vistara.hackathon.HackathonRepository;
import com.vistara.hackathon.HackathonService;
import com.vistara.hackathon.HackathonVisibility;
import com.vistara.hackathon.dto.HackathonDtos;
import com.vistara.meta.Branch;
import com.vistara.meta.BranchRepository;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class HackathonServiceTest {

    @Mock private HackathonRepository hackathonRepository;
    @Mock private HackathonApplicationRepository applicationRepository;
    @Mock private AppUserRepository appUserRepository;
    @Mock private BranchRepository branchRepository;
    @Mock private StudentProfileRepository studentProfileRepository;
    @Mock private AlumniProfileRepository alumniProfileRepository;
    @Mock private UserConnectionRepository userConnectionRepository;
    @InjectMocks private HackathonService hackathonService;

    @Test
    void communityCannotSubmitTeamApplications() {
        UUID userId = UUID.randomUUID();
        when(appUserRepository.findById(userId)).thenReturn(Optional.of(activeUser(userId, UserRole.COMMUNITY)));

        assertThrows(ForbiddenException.class, () -> hackathonService.createApplication(
                userId,
                applicationRequest(HackathonVisibility.PUBLIC, List.of())
        ));
        verify(applicationRepository, never()).save(any());
    }

    @Test
    void departmentScopedApplicationsAreVisibleOnlyToMatchingActiveStudents() {
        UUID viewerId = UUID.randomUUID();
        UUID ownerId = UUID.randomUUID();
        AppUser viewer = activeUser(viewerId, UserRole.STUDENT);
        AppUser owner = activeUser(ownerId, UserRole.ALUMNI);
        Branch branch = new Branch();
        branch.setCode("CSE");
        branch.setName("Computer Science");
        StudentProfile profile = new StudentProfile();
        profile.setBranch(branch);

        HackathonApplication application = new HackathonApplication();
        application.setSubmittedByUser(owner);
        application.setHackathonTitle("Campus Buildathon");
        application.setVisibility(HackathonVisibility.DEPARTMENT);
        application.setTargetDepartments(List.of("Computer Science"));
        when(appUserRepository.findById(viewerId)).thenReturn(Optional.of(viewer));
        when(studentProfileRepository.findWithUserAndBranchByUserId(viewerId))
                .thenReturn(Optional.of(profile));
        when(branchRepository.findById("CSE")).thenReturn(Optional.of(branch));
        when(applicationRepository.findAllByOrderBySubmittedAtDesc()).thenReturn(List.of(application));

        Page<HackathonDtos.ApplicationResponse> result =
                hackathonService.listApplications(viewerId, 0, 20);

        assertEquals(1, result.getTotalElements());
    }

    @Test
    void departmentScopedApplicationsAreHiddenFromOtherBranches() {
        UUID viewerId = UUID.randomUUID();
        UUID ownerId = UUID.randomUUID();
        AppUser viewer = activeUser(viewerId, UserRole.STUDENT);
        AppUser owner = activeUser(ownerId, UserRole.STUDENT);
        Branch branch = new Branch();
        branch.setCode("CSE");
        branch.setName("Computer Science");
        StudentProfile profile = new StudentProfile();
        profile.setBranch(branch);

        HackathonApplication application = new HackathonApplication();
        application.setSubmittedByUser(owner);
        application.setHackathonTitle("Campus Buildathon");
        application.setVisibility(HackathonVisibility.DEPARTMENT);
        application.setTargetDepartments(List.of("Mechanical Engineering"));
        when(appUserRepository.findById(viewerId)).thenReturn(Optional.of(viewer));
        when(studentProfileRepository.findWithUserAndBranchByUserId(viewerId))
                .thenReturn(Optional.of(profile));
        when(branchRepository.findById("CSE")).thenReturn(Optional.of(branch));
        when(applicationRepository.findAllByOrderBySubmittedAtDesc()).thenReturn(List.of(application));

        Page<HackathonDtos.ApplicationResponse> result =
                hackathonService.listApplications(viewerId, 0, 20);

        assertEquals(0, result.getTotalElements());
    }

    @Test
    void anotherUserCannotDeleteAnApplication() {
        UUID actorId = UUID.randomUUID();
        UUID ownerId = UUID.randomUUID();
        AppUser actor = activeUser(actorId, UserRole.STUDENT);
        HackathonApplication application = new HackathonApplication();
        application.setSubmittedByUser(activeUser(ownerId, UserRole.STUDENT));
        UUID applicationId = UUID.randomUUID();

        when(appUserRepository.findById(actorId)).thenReturn(Optional.of(actor));
        when(applicationRepository.findById(applicationId)).thenReturn(Optional.of(application));

        assertThrows(ForbiddenException.class, () ->
                hackathonService.deleteApplication(applicationId, actorId));
        verify(applicationRepository, never()).delete(any(HackathonApplication.class));
    }

    private HackathonDtos.CreateApplicationRequest applicationRequest(
            HackathonVisibility visibility,
            List<String> targetDepartments
    ) {
        return new HackathonDtos.CreateApplicationRequest(
                null,
                "Campus Buildathon",
                null,
                LocalDate.now().plusDays(5),
                null,
                "Campus Builders",
                "Team Lead",
                "lead@example.edu",
                "Accessibility",
                "Software",
                3,
                "A practical accessibility tool for campus services.",
                visibility,
                targetDepartments
        );
    }

    private AppUser activeUser(UUID id, UserRole role) {
        AppUser user = new AppUser();
        user.setId(id);
        user.setRole(role);
        user.setAccountStatus(AccountStatus.ACTIVE);
        user.setFullName("Test User");
        user.setEmail("test@example.edu");
        return user;
    }
}
