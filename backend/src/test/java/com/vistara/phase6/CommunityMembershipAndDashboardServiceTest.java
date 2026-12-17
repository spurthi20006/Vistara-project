package com.vistara.phase6;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ConflictException;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.community.*;
import com.vistara.community.dto.ApplyMembershipRequest;
import com.vistara.community.dto.CommunityDashboardDtos;
import com.vistara.meta.BranchRepository;
import com.vistara.notification.NotificationService;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.security.VistaraUserPrincipal;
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

import java.util.List;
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
    @Mock private StorageService storageService;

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
                meetingRepository, activityLogRepository, branchRepository, appUserRepository, notificationService,
                storageService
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

    @Test
    void communityAnnouncementNotifiesActiveMembersOnPublishOnly() {
        UUID commUserId = UUID.randomUUID();
        UUID communityId = UUID.randomUUID();
        UUID studentMemberId = UUID.randomUUID();

        AppUser commUser = user(commUserId, "club@biet.edu", "IEEE", UserRole.COMMUNITY);
        Community community = new Community();
        community.setId(communityId);
        community.setName("IEEE Club");
        community.setAccountUser(commUser);

        when(communityRepository.findByAccountUserId(commUserId)).thenReturn(Optional.of(community));
        when(membershipRepository.findActiveApprovedStudentUserIdsByCommunityId(communityId))
                .thenReturn(List.of(studentMemberId));
        when(announcementRepository.save(any(CommunityInternalAnnouncement.class))).thenAnswer(inv -> {
            CommunityInternalAnnouncement a = inv.getArgument(0);
            if (a.getId() == null) a.setId(UUID.randomUUID());
            return a;
        });

        // 1. Draft does not notify
        dashboardService.saveAnnouncement(commUserId, null, new CommunityDashboardDtos.SaveAnnouncementRequest(
                "Draft Title", "Draft content", "All Members", CommunityInternalAnnouncement.Status.DRAFT, null, false
        ));
        verify(notificationService, org.mockito.Mockito.never()).notifyUsersBatch(any(), any(), any(), any(), any(), any(), any());

        // 2. New published announcement notifies active members
        var published = dashboardService.saveAnnouncement(commUserId, null, new CommunityDashboardDtos.SaveAnnouncementRequest(
                "Published Title", "Published content", "All Members", CommunityInternalAnnouncement.Status.PUBLISHED, null, false
        ));
        verify(notificationService, org.mockito.Mockito.times(1)).notifyUsersBatch(
                eq(List.of(studentMemberId)),
                eq("OFFICIAL_ANNOUNCEMENT"),
                eq("IEEE Club: Published Title"),
                eq("Published content"),
                eq(commUserId),
                eq(communityId),
                eq("/communities/" + communityId)
        );

        // 3. Editing an already-published announcement does not re-notify
        CommunityInternalAnnouncement existingPublished = new CommunityInternalAnnouncement();
        existingPublished.setId(published.id());
        existingPublished.setCommunity(community);
        existingPublished.setStatus(CommunityInternalAnnouncement.Status.PUBLISHED);
        when(announcementRepository.findByIdAndCommunityId(published.id(), communityId))
                .thenReturn(Optional.of(existingPublished));

        dashboardService.saveAnnouncement(commUserId, published.id(), new CommunityDashboardDtos.SaveAnnouncementRequest(
                "Updated Title", "Updated content", "All Members", CommunityInternalAnnouncement.Status.PUBLISHED, null, false
        ));
        verify(notificationService, org.mockito.Mockito.times(1)).notifyUsersBatch(any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void updateProfileValidatesBrandingOwnershipAndCleansUpReplacedPaths() {
        UUID communityId = UUID.randomUUID();
        UUID commUserId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();

        AppUser commUser = user(commUserId, "club@vistara.edu.in", "AWS SBG", UserRole.COMMUNITY);
        VistaraUserPrincipal principal = new VistaraUserPrincipal(
                commUserId, commUser.getSupabaseUserId(), commUser.getEmail(), UserRole.COMMUNITY, AccountStatus.ACTIVE
        );

        Community community = new Community();
        community.setId(communityId);
        community.setAccountUser(commUser);
        community.setName("AWS SBG");
        community.setCategory("Technical");
        community.setDescription("Original description with enough length for validation.");
        String oldLogoPath = "community-logos/" + commUserId + "/old-logo.png";
        String oldBannerPath = "community-banners/" + commUserId + "/old-banner.png";
        community.setLogoStoragePath(oldLogoPath);
        community.setLogoUrl("https://cdn.example.com/" + oldLogoPath);
        community.setBannerStoragePath(oldBannerPath);
        community.setBannerUrl("https://cdn.example.com/" + oldBannerPath);

        when(communityRepository.findByAccountUserId(commUserId)).thenReturn(Optional.of(community));

        // 1. Cross-user storage path is rejected
        String otherUserLogo = "community-logos/" + otherUserId + "/stolen.png";
        assertThatThrownBy(() -> dashboardService.updateProfile(
                principal,
                new CommunityDashboardDtos.UpdateCommunityProfileRequest(
                        "AWS SBG", "Technical", null, "Block A", "Fridays",
                        "Updated community description with sufficient length.",
                        null, null, null, otherUserLogo, null, null, List.of()
                )
        )).isInstanceOf(ForbiddenException.class);

        // 2. Wrong folder prefix is rejected
        String avatarPath = "avatars/" + commUserId + "/avatar.png";
        assertThatThrownBy(() -> dashboardService.updateProfile(
                principal,
                new CommunityDashboardDtos.UpdateCommunityProfileRequest(
                        "AWS SBG", "Technical", null, "Block A", "Fridays",
                        "Updated community description with sufficient length.",
                        null, null, null, avatarPath, null, null, List.of()
                )
        )).isInstanceOf(BadRequestException.class);

        // 3. Valid replacement updates URLs and cleans up old unreferenced paths
        String newLogoPath = "community-logos/" + commUserId + "/new-logo.webp";
        String newBannerPath = "community-banners/" + commUserId + "/new-banner.webp";
        when(storageService.buildPublicUrl(newLogoPath)).thenReturn("https://cdn.example.com/" + newLogoPath);
        when(storageService.buildPublicUrl(newBannerPath)).thenReturn("https://cdn.example.com/" + newBannerPath);
        when(communityRepository.saveAndFlush(any(Community.class))).thenAnswer(inv -> inv.getArgument(0));
        when(communityRepository.existsByLogoStoragePathAndIdNot(oldLogoPath, communityId)).thenReturn(false);
        when(communityRepository.existsByBannerStoragePathAndIdNot(oldBannerPath, communityId)).thenReturn(false);
        when(membershipRepository.countByCommunityIdAndApplicationStatus(communityId, MembershipApplicationStatus.APPROVED))
                .thenReturn(5L);

        var updated = dashboardService.updateProfile(
                principal,
                new CommunityDashboardDtos.UpdateCommunityProfileRequest(
                        "AWS SBG", "Technical", null, "Block A", "Fridays",
                        "Updated community description with sufficient length.",
                        null, null, null, newLogoPath, null, newBannerPath, List.of("cloud")
                )
        );

        assertThat(updated.logoUrl()).isEqualTo("https://cdn.example.com/" + newLogoPath);
        assertThat(updated.logoStoragePath()).isEqualTo(newLogoPath);
        assertThat(updated.bannerUrl()).isEqualTo("https://cdn.example.com/" + newBannerPath);
        assertThat(updated.bannerStoragePath()).isEqualTo(newBannerPath);
        verify(storageService).deleteObjectQuietly(false, oldLogoPath);
        verify(storageService).deleteObjectQuietly(false, oldBannerPath);

        // 4. Removing branding clears fields and cleans up old paths
        when(communityRepository.existsByLogoStoragePathAndIdNot(newLogoPath, communityId)).thenReturn(false);
        when(communityRepository.existsByBannerStoragePathAndIdNot(newBannerPath, communityId)).thenReturn(false);

        var cleared = dashboardService.updateProfile(
                principal,
                new CommunityDashboardDtos.UpdateCommunityProfileRequest(
                        "AWS SBG", "Technical", null, "Block A", "Fridays",
                        "Updated community description with sufficient length.",
                        null, null, null, null, null, null, List.of("cloud")
                )
        );

        assertThat(cleared.logoUrl()).isNull();
        assertThat(cleared.logoStoragePath()).isNull();
        assertThat(cleared.bannerUrl()).isNull();
        assertThat(cleared.bannerStoragePath()).isNull();
        verify(storageService).deleteObjectQuietly(false, newLogoPath);
        verify(storageService).deleteObjectQuietly(false, newBannerPath);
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
