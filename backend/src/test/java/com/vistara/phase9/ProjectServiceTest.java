package com.vistara.phase9;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.notification.NotificationService;
import com.vistara.profile.AlumniProfile;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.project.AlumniSupportRole;
import com.vistara.project.Project;
import com.vistara.project.ProjectAlumniSupport;
import com.vistara.project.ProjectAlumniSupportRepository;
import com.vistara.project.ProjectLike;
import com.vistara.project.ProjectLikeRepository;
import com.vistara.project.ProjectRepository;
import com.vistara.project.ProjectScreenshotRepository;
import com.vistara.project.ProjectService;
import com.vistara.project.dto.ProjectDtos;
import com.vistara.storage.StorageService;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ProjectServiceTest {

    @Mock private ProjectRepository projectRepository;
    @Mock private ProjectAlumniSupportRepository supportRepository;
    @Mock private ProjectLikeRepository likeRepository;
    @Mock private ProjectScreenshotRepository screenshotRepository;
    @Mock private AppUserRepository appUserRepository;
    @Mock private AlumniProfileRepository alumniProfileRepository;
    @Mock private NotificationService notificationService;
    @Mock private StorageService storageService;

    private ProjectService projectService;

    @BeforeEach
    void setUp() {
        projectService = new ProjectService(
                projectRepository,
                supportRepository,
                likeRepository,
                screenshotRepository,
                appUserRepository,
                alumniProfileRepository,
                notificationService,
                storageService
        );
    }

    @Test
    void createProjectValidatesUrlsAndNotifiesCreditedAlumni() {
        UUID studentId = UUID.randomUUID();
        UUID alumniId = UUID.randomUUID();
        AppUser student = user(studentId, "Aarav Rao", UserRole.STUDENT);
        AppUser alumni = user(alumniId, "Ananya Sen", UserRole.ALUMNI);

        when(appUserRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(appUserRepository.findById(alumniId)).thenReturn(Optional.of(alumni));
        when(alumniProfileRepository.findWithUserAndBranchByUserId(alumniId))
                .thenReturn(Optional.of(alumniProfile(alumni, "Adobe Research", "Applied ML Scientist")));

        when(projectRepository.save(any(Project.class))).thenAnswer(inv -> {
            Project p = inv.getArgument(0);
            p.setId(UUID.randomUUID());
            p.setCreatedAt(Instant.now());
            p.setUpdatedAt(Instant.now());
            return p;
        });
        when(supportRepository.saveAll(any())).thenAnswer(inv -> inv.getArgument(0));

        ProjectDtos.CreateProjectRequest req = new ProjectDtos.CreateProjectRequest(
                "StudySync AI",
                "EdTech & AI",
                "Searchable syllabus-mapped archive with semantic lookup.",
                "StudySync organizes peer-reviewed course guides by semester and subject code.",
                List.of("React", "Spring Boot", "React"),
                List.of("Devansh Verma"),
                "https://github.com/vistara/study-sync",
                "https://studysync.vistara.edu.in",
                null,
                "https://youtu.be/dQw4w9WgXcQ",
                List.of(new ProjectDtos.AlumniSupportCreditRequest(alumniId, "Ananya Sen", AlumniSupportRole.MENTORED_BY))
        );

        var created = projectService.createProject(studentId, req);

        assertThat(created.ownerId()).isEqualTo(studentId);
        assertThat(created.teamMembers()).containsExactly("Aarav Rao", "Devansh Verma");
        assertThat(created.techStack()).containsExactly("React", "Spring Boot");
        assertThat(created.alumniSupports()).hasSize(1);
        assertThat(created.alumniSupports().get(0).roleLabel()).isEqualTo("Mentored by");

        verify(notificationService).notifyUser(
                eq(alumniId),
                eq("PROJECT_INTERACTION"),
                eq("Credited on \"StudySync AI\""),
                any(),
                eq(studentId),
                eq(null),
                eq("/projects/" + created.id())
        );

        ProjectDtos.CreateProjectRequest invalidUrlReq = new ProjectDtos.CreateProjectRequest(
                "Bad Link Project",
                "Campus Utility",
                "Testing invalid URL rejection in backend.",
                "Detailed description exceeding twenty characters cleanly.",
                List.of("Java"),
                List.of(),
                "javascript:alert(1)",
                "https://valid.vistara.edu.in",
                null,
                null,
                List.of()
        );
        assertThatThrownBy(() -> projectService.createProject(studentId, invalidUrlReq))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void enforcesOwnerOnlyEditAndDelete() {
        UUID ownerId = UUID.randomUUID();
        UUID otherId = UUID.randomUUID();
        AppUser owner = user(ownerId, "Owner", UserRole.STUDENT);
        AppUser other = user(otherId, "Other", UserRole.STUDENT);
        Project project = project(UUID.randomUUID(), owner, "CampusPulse");

        when(appUserRepository.findById(otherId)).thenReturn(Optional.of(other));
        when(projectRepository.findWithOwnerById(project.getId())).thenReturn(Optional.of(project));

        ProjectDtos.UpdateProjectRequest updateReq = new ProjectDtos.UpdateProjectRequest(
                "Updated Title", "Campus Utility", "Updated summary of the project.",
                "Updated detailed description of the project exceeding twenty chars.",
                List.of("Java"), List.of(), "https://github.com/a/b", "https://demo.vistara.edu.in",
                null, null, null
        );

        assertThatThrownBy(() -> projectService.updateProject(project.getId(), otherId, updateReq))
                .isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> projectService.deleteProject(project.getId(), otherId))
                .isInstanceOf(ForbiddenException.class);
    }

    @Test
    void toggleLikeAndAlumniSupportWorkflow() {
        UUID ownerId = UUID.randomUUID();
        UUID alumniId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        AppUser owner = user(ownerId, "Kabir", UserRole.STUDENT);
        AppUser alumni = user(alumniId, "Ananya", UserRole.ALUMNI);
        Project project = project(projectId, owner, "CampusPulse");

        when(appUserRepository.findById(ownerId)).thenReturn(Optional.of(owner));
        when(appUserRepository.findById(alumniId)).thenReturn(Optional.of(alumni));
        when(projectRepository.findWithOwnerById(projectId)).thenReturn(Optional.of(project));

        // Like by alumni triggers notification to owner
        when(likeRepository.existsById(new ProjectLike.ProjectLikeId(projectId, alumniId))).thenReturn(false);
        when(likeRepository.countByIdProjectId(projectId)).thenReturn(1L);
        var likedResp = projectService.toggleLike(projectId, alumniId);
        assertThat(likedResp.liked()).isTrue();
        assertThat(likedResp.likesCount()).isEqualTo(1L);
        verify(notificationService).notifyUser(
                eq(ownerId), eq("ENGAGEMENT"), eq("New like on \"CampusPulse\""),
                any(), eq(alumniId), eq(null), eq("/projects/" + projectId)
        );

        // Re-liking after an unlike does not emit a duplicate notification
        when(notificationService.existsForRecipientAndActorAndTarget(
                eq(ownerId), any(), eq(alumniId), eq("/projects/" + projectId)
        )).thenReturn(true);
        projectService.toggleLike(projectId, alumniId);
        verify(notificationService, times(1)).notifyUser(
                eq(ownerId), eq("ENGAGEMENT"), any(), any(), eq(alumniId), any(), any()
        );

        // Self-like does not notify
        when(likeRepository.existsById(new ProjectLike.ProjectLikeId(projectId, ownerId))).thenReturn(false);
        when(likeRepository.countByIdProjectId(projectId)).thenReturn(2L);
        projectService.toggleLike(projectId, ownerId);
        verify(notificationService, never()).notifyUser(eq(ownerId), eq("ENGAGEMENT"), any(), any(), eq(ownerId), any(), any());

        // Non-owner alumni can join / update support role; owner alumni cannot
        when(alumniProfileRepository.findWithUserAndBranchByUserId(alumniId))
                .thenReturn(Optional.of(alumniProfile(alumni, "CloudScale", "Architect")));
        when(supportRepository.findByProjectIdAndAlumniUserId(projectId, alumniId)).thenReturn(Optional.empty());
        when(supportRepository.findAllByProjectIdOrderByJoinedAtAsc(projectId)).thenReturn(List.of());

        projectService.upsertAlumniSupport(projectId, alumniId, new ProjectDtos.AlumniSupportUpsertRequest(AlumniSupportRole.GUIDED_BY));
        verify(supportRepository).save(any(ProjectAlumniSupport.class));
        verify(notificationService).notifyUser(
                eq(ownerId), eq("PROJECT_INTERACTION"), eq("Guided by Ananya"),
                any(), eq(alumniId), eq(null), eq("/projects/" + projectId)
        );

        // Updating an existing alumni support role does not send duplicate notifications
        ProjectAlumniSupport existingSupport = new ProjectAlumniSupport();
        existingSupport.setProject(project);
        existingSupport.setAlumniUser(alumni);
        existingSupport.setSupportRole(AlumniSupportRole.GUIDED_BY);
        when(supportRepository.findByProjectIdAndAlumniUserId(projectId, alumniId))
                .thenReturn(Optional.of(existingSupport));
        projectService.upsertAlumniSupport(projectId, alumniId, new ProjectDtos.AlumniSupportUpsertRequest(AlumniSupportRole.MENTORED_BY));
        verify(notificationService, times(1)).notifyUser(
                eq(ownerId), eq("PROJECT_INTERACTION"), any(), any(), eq(alumniId), any(), any()
        );

        Project alumniOwned = project(UUID.randomUUID(), alumni, "AlumniProj");
        when(projectRepository.findWithOwnerById(alumniOwned.getId())).thenReturn(Optional.of(alumniOwned));
        assertThatThrownBy(() -> projectService.upsertAlumniSupport(
                alumniOwned.getId(), alumniId, new ProjectDtos.AlumniSupportUpsertRequest(AlumniSupportRole.FUNDED_BY)
        )).isInstanceOf(ForbiddenException.class);
    }

    private static AppUser user(UUID id, String name, UserRole role) {
        AppUser u = new AppUser();
        u.setId(id);
        u.setSupabaseUserId(UUID.randomUUID());
        u.setEmail(name.toLowerCase().replace(" ", "") + "@biet.edu");
        u.setFullName(name);
        u.setRole(role);
        u.setAccountStatus(AccountStatus.ACTIVE);
        return u;
    }

    private static AlumniProfile alumniProfile(AppUser user, String company, String jobRole) {
        AlumniProfile ap = new AlumniProfile();
        ap.setUserId(user.getId());
        ap.setUser(user);
        ap.setCompany(company);
        ap.setJobRole(jobRole);
        ap.setGraduationYear(2020);
        return ap;
    }

    private static Project project(UUID id, AppUser owner, String title) {
        Project p = new Project();
        p.setId(id);
        p.setOwnerUser(owner);
        p.setTitle(title);
        p.setDomain("Campus Utility");
        p.setSummary("Summary of the campus project.");
        p.setDescription("Detailed description of the campus project.");
        p.setTechStack(List.of("Java", "React"));
        p.setTeamMembers(List.of(owner.getFullName()));
        p.setGithubUrl("https://github.com/vistara/demo");
        p.setDeploymentUrl("https://demo.vistara.edu.in");
        p.setCreatedAt(Instant.now());
        p.setUpdatedAt(Instant.now());
        return p;
    }
}
