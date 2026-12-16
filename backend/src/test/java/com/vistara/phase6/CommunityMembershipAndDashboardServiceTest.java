package com.vistara.phase6;

import com.vistara.common.exception.ConflictException;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.community.*;
import com.vistara.community.dto.ApplyMembershipRequest;
import com.vistara.community.dto.CommunityDashboardDtos;
import com.vistara.meta.BranchRepository;
import com.vistara.notification.NotificationService;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CommunityMembershipAndDashboardServiceTest {

    @Mock private CommunityRepository communityRepository;
    @Mock private CommunityMembershipRepository membershipRepository;
    @Mock private CommunityInternalAnnouncementRepository announcementRepository;
    @Mock private CommunityEventRepository eventRepository;
    @Mock private CommunityEventRegistrationRepository registrationRepository;
    @Mock private CommunityTaskRepository taskRepository;
    @Mock private CommunityDiscussionRepository discussionRepository;
    @Mock private CommunityResourceRepository resourceRepository;
    @Mock private CommunityMeetingRepository meetingRepository;
    @Mock private CommunityActivityLogRepository activityLogRepository;
    @Mock private BranchRepository branchRepository;
    @Mock private AppUserRepository appUserRepository;
    @Mock private StudentProfileRepository studentProfileRepository;
    @Mock private NotificationService notificationService;

    private CommunityDiscoveryService discoveryService;
    private CommunityDashboardService dashboardService;

    @BeforeEach
    void setUp() {
        discoveryService = new CommunityDiscoveryService(
                communityRepository, membershipRepository, eventRepository, registrationRepository,
                announcementRepository, discussionRepository, activityLogRepository,
                appUserRepository, studentProfileRepository, notificationService
        );
        dashboardService = new CommunityDashboardService(
                communityRepository, membershipRepository, announcementRepository, eventRepository,
                registrationRepository, taskRepository, discussionRepository, resourceRepository,
                meetingRepository, activityLogRepository, branchRepository, appUserRepository, notificationService
        );
    }

    @Test
    void membershipApplicationPreventsDuplicatesAndApprovesCleanly() {
        UUID communityId = UUID.randomUUID();
        UUID commUserId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID membershipId = UUID.randomUUID();

        AppUser commUser = user(commUserId, "aiclub@vistara.edu.in", "AI Club", UserRole.COMMUNITY);
        AppUser student = user(studentId, "student@biet.edu", "Aarav", UserRole.STUDENT);
        Community community = new Community();
        community.setId(communityId);
        community.setAccountUser(commUser);
        community.setName("AI Club");

        when(communityRepository.findById(communityId)).thenReturn(Optional.of(community));
        when(appUserRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(studentProfileRepository.findWithUserAndBranchByUserId(studentId)).thenReturn(Optional.empty());
        when(membershipRepository.findByCommunityIdAndStudentUserId(communityId, studentId))
                .thenReturn(Optional.empty());
        when(membershipRepository.save(any(CommunityMembership.class))).thenAnswer(inv -> {
            CommunityMembership m = inv.getArgument(0);
            m.setId(membershipId);
            return m;
        });

        var applied = discoveryService.applyToJoin(communityId, studentId, new ApplyMembershipRequest("Hello"));
        assertThat(applied.applicationStatus()).isEqualTo(MembershipApplicationStatus.PENDING);
        verify(notificationService).notifyUser(eq(commUserId), eq("COMMUNITY_MEMBERSHIP_REQUEST"), any(), any(), eq(studentId), eq(communityId), any());

        // Duplicate pending application rejected
        CommunityMembership existingPending = new CommunityMembership();
        existingPending.setId(membershipId);
        existingPending.setCommunity(community);
        existingPending.setStudentUser(student);
        existingPending.setMemberName("Aarav");
        existingPending.setMemberEmail("student@biet.edu");
        existingPending.setApplicationStatus(MembershipApplicationStatus.PENDING);

        when(membershipRepository.findByCommunityIdAndStudentUserId(communityId, studentId))
                .thenReturn(Optional.of(existingPending));
        assertThatThrownBy(() -> discoveryService.applyToJoin(communityId, studentId, null))
                .isInstanceOf(ConflictException.class);

        // Community approves request
        when(communityRepository.findByAccountUserId(commUserId)).thenReturn(Optional.of(community));
        when(membershipRepository.findByIdAndCommunityId(membershipId, communityId)).thenReturn(Optional.of(existingPending));

        var approved = dashboardService.approveJoinRequest(
                commUserId, membershipId, new CommunityDashboardDtos.ApproveMembershipRequest("Lead Coordinator")
        );
        assertThat(approved.applicationStatus()).isEqualTo(MembershipApplicationStatus.APPROVED);
        assertThat(approved.memberRole()).isEqualTo("Lead Coordinator");
        verify(notificationService).notifyUser(eq(studentId), eq("COMMUNITY_MEMBERSHIP_APPROVED"), any(), any(), eq(commUserId), eq(communityId), any());
    }

    @Test
    void nonApprovedMemberCannotPostDiscussionOrRegisterForEvent() {
        UUID communityId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID eventId = UUID.randomUUID();

        Community community = new Community();
        community.setId(communityId);
        when(communityRepository.findById(communityId)).thenReturn(Optional.of(community));

        CommunityMembership pending = new CommunityMembership();
        pending.setApplicationStatus(MembershipApplicationStatus.PENDING);
        when(membershipRepository.findByCommunityIdAndStudentUserId(communityId, studentId))
                .thenReturn(Optional.of(pending));

        assertThatThrownBy(() -> discoveryService.postMemberDiscussion(
                communityId, studentId, new CommunityDashboardDtos.CreateDiscussionRequest(
                        CommunityDiscussion.Type.QUERY, "Question", "Can I join?"
                )
        )).isInstanceOf(ForbiddenException.class);

        assertThatThrownBy(() -> discoveryService.registerMemberForEvent(communityId, eventId, studentId))
                .isInstanceOf(ForbiddenException.class);
    }

    private static AppUser user(UUID id, String email, String name, UserRole role) {
        AppUser u = new AppUser();
        u.setId(id);
        u.setSupabaseUserId(UUID.randomUUID());
        u.setEmail(email);
        u.setFullName(name);
        u.setRole(role);
        u.setAccountStatus(AccountStatus.ACTIVE);
        return u;
    }
}
