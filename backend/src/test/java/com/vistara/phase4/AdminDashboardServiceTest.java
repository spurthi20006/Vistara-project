package com.vistara.phase4;

import com.vistara.admin.AdminDashboardService;
import com.vistara.admin.AuditLogService;
import com.vistara.admin.dto.AdminDashboardOverviewResponse;
import com.vistara.admin.dto.AuditLogDto;
import com.vistara.community.CommunityRepository;
import com.vistara.community.CommunityRequestRepository;
import com.vistara.community.CommunityRequestStatus;
import com.vistara.connection.ConnectionStatus;
import com.vistara.connection.UserConnectionRepository;
import com.vistara.feed.PostRepository;
import com.vistara.feed.PostStatus;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.profile.AlumniVerificationStatus;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.profile.StudentVerificationStatus;
import com.vistara.project.ProjectRepository;
import com.vistara.question.QuestionAnswerRepository;
import com.vistara.question.QuestionRepository;
import com.vistara.question.QuestionStatus;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AdminDashboardServiceTest {

    @Mock private AppUserRepository appUserRepository;
    @Mock private StudentProfileRepository studentProfileRepository;
    @Mock private AlumniProfileRepository alumniProfileRepository;
    @Mock private CommunityRepository communityRepository;
    @Mock private CommunityRequestRepository communityRequestRepository;
    @Mock private PostRepository postRepository;
    @Mock private QuestionRepository questionRepository;
    @Mock private QuestionAnswerRepository questionAnswerRepository;
    @Mock private ProjectRepository projectRepository;
    @Mock private UserConnectionRepository userConnectionRepository;
    @Mock private AuditLogService auditLogService;

    private AdminDashboardService adminDashboardService;

    @BeforeEach
    void setUp() {
        adminDashboardService = new AdminDashboardService(
                appUserRepository,
                studentProfileRepository,
                alumniProfileRepository,
                communityRepository,
                communityRequestRepository,
                postRepository,
                questionRepository,
                questionAnswerRepository,
                projectRepository,
                userConnectionRepository,
                auditLogService
        );
    }

    @Test
    void aggregatesUserVerificationCommunityActivityAndLatestFiveAuditLogs() {
        when(appUserRepository.count()).thenReturn(120L);
        when(appUserRepository.countByDeletedAtIsNull()).thenReturn(115L);
        when(appUserRepository.countByAccountStatusAndDeletedAtIsNull(AccountStatus.ACTIVE)).thenReturn(110L);
        when(appUserRepository.countByAccountStatusAndDeletedAtIsNull(AccountStatus.SUSPENDED)).thenReturn(5L);
        when(appUserRepository.countByDeletedAtIsNotNull()).thenReturn(5L);

        when(appUserRepository.countByRoleAndDeletedAtIsNull(UserRole.STUDENT)).thenReturn(80L);
        when(appUserRepository.countByRoleAndDeletedAtIsNull(UserRole.ALUMNI)).thenReturn(25L);
        when(appUserRepository.countByRoleAndDeletedAtIsNull(UserRole.COMMUNITY)).thenReturn(8L);
        when(appUserRepository.countByRoleAndDeletedAtIsNull(UserRole.ADMIN)).thenReturn(2L);

        when(studentProfileRepository.countByUserDeletedAtIsNull()).thenReturn(80L);
        when(studentProfileRepository.countByVerificationStatusAndUserDeletedAtIsNull(StudentVerificationStatus.VERIFIED))
                .thenReturn(62L);
        when(studentProfileRepository.countByVerificationStatusAndUserDeletedAtIsNull(StudentVerificationStatus.UNVERIFIED))
                .thenReturn(18L);

        when(alumniProfileRepository.countByUserDeletedAtIsNull()).thenReturn(25L);
        when(alumniProfileRepository.countByVerificationStatusAndUserDeletedAtIsNull(AlumniVerificationStatus.PENDING))
                .thenReturn(4L);
        when(alumniProfileRepository.countByVerificationStatusAndUserDeletedAtIsNull(AlumniVerificationStatus.APPROVED))
                .thenReturn(19L);
        when(alumniProfileRepository.countByVerificationStatusAndUserDeletedAtIsNull(AlumniVerificationStatus.REJECTED))
                .thenReturn(2L);

        when(communityRepository.countByAccountUserDeletedAtIsNull()).thenReturn(8L);
        when(communityRepository.countByAccountUserDeletedAtIsNullAndAccountUserAccountStatus(AccountStatus.ACTIVE))
                .thenReturn(7L);
        when(communityRequestRepository.countByStatus(CommunityRequestStatus.PENDING)).thenReturn(3L);
        when(communityRequestRepository.countByStatus(CommunityRequestStatus.APPROVED)).thenReturn(8L);
        when(communityRequestRepository.countByStatus(CommunityRequestStatus.REJECTED)).thenReturn(1L);

        when(postRepository.countByStatus(PostStatus.PUBLISHED)).thenReturn(42L);
        when(questionRepository.countByStatus(QuestionStatus.PUBLISHED)).thenReturn(19L);
        when(questionAnswerRepository.countByStatus(QuestionStatus.PUBLISHED)).thenReturn(37L);
        when(projectRepository.countByOwnerUserDeletedAtIsNullAndOwnerUserAccountStatus(AccountStatus.ACTIVE))
                .thenReturn(24L);
        when(userConnectionRepository.countByStatus(ConnectionStatus.CONNECTED)).thenReturn(95L);

        UUID logId = UUID.randomUUID();
        UUID adminId = UUID.randomUUID();
        UUID targetId = UUID.randomUUID();
        Instant now = Instant.now();
        AuditLogDto dto = new AuditLogDto(
                logId, "USER_SOFT_DELETED", adminId, "Chief Admin", "admin@vistara.edu.in",
                "APP_USER", targetId, "student@biet.edu", "STUDENT", "Graduated", Map.of("secret", "hidden"), now
        );
        when(auditLogService.listAuditLogs(null, null, 0, 5)).thenReturn(new PageImpl<>(List.of(dto)));

        AdminDashboardOverviewResponse overview = adminDashboardService.getOverview();

        assertThat(overview.users().totalRegistered()).isEqualTo(120L);
        assertThat(overview.users().nonDeleted()).isEqualTo(115L);
        assertThat(overview.users().active()).isEqualTo(110L);
        assertThat(overview.users().suspended()).isEqualTo(5L);
        assertThat(overview.users().deleted()).isEqualTo(5L);
        assertThat(overview.users().byRole().student()).isEqualTo(80L);
        assertThat(overview.users().byRole().alumni()).isEqualTo(25L);
        assertThat(overview.users().byRole().community()).isEqualTo(8L);
        assertThat(overview.users().byRole().admin()).isEqualTo(2L);

        assertThat(overview.verifications().students().verified()).isEqualTo(62L);
        assertThat(overview.verifications().students().unverified()).isEqualTo(18L);
        assertThat(overview.verifications().alumni().pending()).isEqualTo(4L);
        assertThat(overview.verifications().alumni().approved()).isEqualTo(19L);
        assertThat(overview.verifications().alumni().rejected()).isEqualTo(2L);

        assertThat(overview.communities().total()).isEqualTo(8L);
        assertThat(overview.communities().active()).isEqualTo(7L);
        assertThat(overview.communities().requests().pending()).isEqualTo(3L);
        assertThat(overview.communities().requests().approved()).isEqualTo(8L);
        assertThat(overview.communities().requests().rejected()).isEqualTo(1L);

        assertThat(overview.activity().publishedPosts()).isEqualTo(42L);
        assertThat(overview.activity().publishedQuestions()).isEqualTo(19L);
        assertThat(overview.activity().publishedAnswers()).isEqualTo(37L);
        assertThat(overview.activity().activeProjects()).isEqualTo(24L);
        assertThat(overview.activity().acceptedConnections()).isEqualTo(95L);

        assertThat(overview.recentAuditLogs()).hasSize(1);
        assertThat(overview.recentAuditLogs().get(0).id()).isEqualTo(logId);
        assertThat(overview.recentAuditLogs().get(0).actionType()).isEqualTo("USER_SOFT_DELETED");
        verify(auditLogService).listAuditLogs(null, null, 0, 5);
    }

    @Test
    void returnsZeroCountsAndEmptyAuditListWhenDatabaseIsEmpty() {
        when(auditLogService.listAuditLogs(null, null, 0, 5)).thenReturn(new PageImpl<>(List.of()));

        AdminDashboardOverviewResponse overview = adminDashboardService.getOverview();

        assertThat(overview.users().totalRegistered()).isZero();
        assertThat(overview.users().active()).isZero();
        assertThat(overview.verifications().students().unverified()).isZero();
        assertThat(overview.verifications().alumni().pending()).isZero();
        assertThat(overview.communities().requests().pending()).isZero();
        assertThat(overview.activity().publishedPosts()).isZero();
        assertThat(overview.recentAuditLogs()).isEmpty();
    }
}
