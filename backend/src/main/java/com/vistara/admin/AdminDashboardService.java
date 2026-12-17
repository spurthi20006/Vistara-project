package com.vistara.admin;

import com.vistara.admin.dto.AdminDashboardOverviewResponse;
import com.vistara.admin.dto.AdminDashboardOverviewResponse.ActivityStats;
import com.vistara.admin.dto.AdminDashboardOverviewResponse.AlumniVerificationCounts;
import com.vistara.admin.dto.AdminDashboardOverviewResponse.CommunityRequestCounts;
import com.vistara.admin.dto.AdminDashboardOverviewResponse.CommunityStats;
import com.vistara.admin.dto.AdminDashboardOverviewResponse.RecentAuditLogItem;
import com.vistara.admin.dto.AdminDashboardOverviewResponse.RoleCounts;
import com.vistara.admin.dto.AdminDashboardOverviewResponse.StudentVerificationCounts;
import com.vistara.admin.dto.AdminDashboardOverviewResponse.UserStats;
import com.vistara.admin.dto.AdminDashboardOverviewResponse.VerificationStats;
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
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Provides consolidated database-backed overview statistics for the Admin Dashboard.
 */
@Service
@RequiredArgsConstructor
public class AdminDashboardService {

    private static final int RECENT_AUDIT_LIMIT = 5;

    private final AppUserRepository appUserRepository;
    private final StudentProfileRepository studentProfileRepository;
    private final AlumniProfileRepository alumniProfileRepository;
    private final CommunityRepository communityRepository;
    private final CommunityRequestRepository communityRequestRepository;
    private final PostRepository postRepository;
    private final QuestionRepository questionRepository;
    private final QuestionAnswerRepository questionAnswerRepository;
    private final ProjectRepository projectRepository;
    private final UserConnectionRepository userConnectionRepository;
    private final AuditLogService auditLogService;

    @Transactional(readOnly = true)
    public AdminDashboardOverviewResponse getOverview() {
        long totalRegistered = appUserRepository.count();
        long nonDeleted = appUserRepository.countByDeletedAtIsNull();
        long active = appUserRepository.countByAccountStatusAndDeletedAtIsNull(AccountStatus.ACTIVE);
        long suspended = appUserRepository.countByAccountStatusAndDeletedAtIsNull(AccountStatus.SUSPENDED);
        long deleted = appUserRepository.countByDeletedAtIsNotNull();

        RoleCounts byRole = new RoleCounts(
                appUserRepository.countByRoleAndDeletedAtIsNull(UserRole.STUDENT),
                appUserRepository.countByRoleAndDeletedAtIsNull(UserRole.ALUMNI),
                appUserRepository.countByRoleAndDeletedAtIsNull(UserRole.COMMUNITY),
                appUserRepository.countByRoleAndDeletedAtIsNull(UserRole.ADMIN)
        );
        UserStats userStats = new UserStats(totalRegistered, nonDeleted, active, suspended, deleted, byRole);

        StudentVerificationCounts studentCounts = new StudentVerificationCounts(
                studentProfileRepository.countByUserDeletedAtIsNull(),
                studentProfileRepository.countByVerificationStatusAndUserDeletedAtIsNull(StudentVerificationStatus.VERIFIED),
                studentProfileRepository.countByVerificationStatusAndUserDeletedAtIsNull(StudentVerificationStatus.UNVERIFIED)
        );
        AlumniVerificationCounts alumniCounts = new AlumniVerificationCounts(
                alumniProfileRepository.countByUserDeletedAtIsNull(),
                alumniProfileRepository.countByVerificationStatusAndUserDeletedAtIsNull(AlumniVerificationStatus.PENDING),
                alumniProfileRepository.countByVerificationStatusAndUserDeletedAtIsNull(AlumniVerificationStatus.APPROVED),
                alumniProfileRepository.countByVerificationStatusAndUserDeletedAtIsNull(AlumniVerificationStatus.REJECTED)
        );
        VerificationStats verificationStats = new VerificationStats(studentCounts, alumniCounts);

        CommunityRequestCounts requestCounts = new CommunityRequestCounts(
                communityRequestRepository.countByStatus(CommunityRequestStatus.PENDING),
                communityRequestRepository.countByStatus(CommunityRequestStatus.APPROVED),
                communityRequestRepository.countByStatus(CommunityRequestStatus.REJECTED)
        );
        CommunityStats communityStats = new CommunityStats(
                communityRepository.countByAccountUserDeletedAtIsNull(),
                communityRepository.countByAccountUserDeletedAtIsNullAndAccountUserAccountStatus(AccountStatus.ACTIVE),
                requestCounts
        );

        ActivityStats activityStats = new ActivityStats(
                postRepository.countByStatus(PostStatus.PUBLISHED),
                questionRepository.countByStatus(QuestionStatus.PUBLISHED),
                questionAnswerRepository.countByStatus(QuestionStatus.PUBLISHED),
                projectRepository.countByOwnerUserDeletedAtIsNullAndOwnerUserAccountStatus(AccountStatus.ACTIVE),
                userConnectionRepository.countByStatus(ConnectionStatus.CONNECTED)
        );

        List<RecentAuditLogItem> recentAuditLogs = auditLogService.listAuditLogs(null, null, 0, RECENT_AUDIT_LIMIT)
                .getContent()
                .stream()
                .map(RecentAuditLogItem::from)
                .toList();

        return new AdminDashboardOverviewResponse(
                userStats,
                verificationStats,
                communityStats,
                activityStats,
                recentAuditLogs
        );
    }
}
