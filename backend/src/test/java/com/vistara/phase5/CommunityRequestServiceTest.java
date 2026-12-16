package com.vistara.phase5;

import com.vistara.admin.AuditLogService;
import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ConflictException;
import com.vistara.community.Community;
import com.vistara.community.CommunityRepository;
import com.vistara.community.CommunityRequest;
import com.vistara.community.CommunityRequestRepository;
import com.vistara.community.CommunityRequestService;
import com.vistara.community.CommunityRequestStatus;
import com.vistara.community.dto.CreateCommunityRequestDto;
import com.vistara.community.dto.RejectCommunityRequestDto;
import com.vistara.meta.Branch;
import com.vistara.meta.BranchRepository;
import com.vistara.notification.NotificationService;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.supabase.SupabaseAdminClient;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CommunityRequestServiceTest {

    @Mock private CommunityRequestRepository communityRequestRepository;
    @Mock private CommunityRepository communityRepository;
    @Mock private AppUserRepository appUserRepository;
    @Mock private StudentProfileRepository studentProfileRepository;
    @Mock private BranchRepository branchRepository;
    @Mock private SupabaseAdminClient supabaseAdminClient;
    @Mock private NotificationService notificationService;
    @Mock private AuditLogService auditLogService;

    private CommunityRequestService service;

    @BeforeEach
    void setUp() {
        service = new CommunityRequestService(
                communityRequestRepository, communityRepository, appUserRepository,
                studentProfileRepository, branchRepository, supabaseAdminClient,
                notificationService, auditLogService
        );
    }

    @Test
    void submitRequestRejectsSameEmailAsStudentAndRollsBackSupabaseUserOnDbFailure() {
        UUID studentId = UUID.randomUUID();
        AppUser student = studentUser(studentId, "student@biet.edu", "Aarav Rao");
        when(appUserRepository.findById(studentId)).thenReturn(Optional.of(student));

        CreateCommunityRequestDto sameEmailDto = new CreateCommunityRequestDto(
                "AI Club", "Technical", null,
                "A campus AI club for building projects.",
                "Learn applied machine learning.",
                "Weekly paper reading and hackathons.",
                null, null, null,
                "student@biet.edu", "StrongPass#123"
        );
        assertThatThrownBy(() -> service.submitRequest(studentId, sameEmailDto))
                .isInstanceOf(BadRequestException.class);

        UUID pendingSupaId = UUID.randomUUID();
        when(appUserRepository.existsByEmailIgnoreCase("aiclub@vistara.edu.in")).thenReturn(false);
        when(communityRequestRepository.existsActiveByCommunityEmailIgnoreCase("aiclub@vistara.edu.in")).thenReturn(false);
        when(supabaseAdminClient.createPendingCommunityUser("aiclub@vistara.edu.in", "StrongPass#123", "AI Club"))
                .thenReturn(pendingSupaId);
        when(communityRequestRepository.save(any())).thenThrow(new RuntimeException("DB write failed"));

        CreateCommunityRequestDto validDto = new CreateCommunityRequestDto(
                "AI Club", "Technical", null,
                "A campus AI club for building projects.",
                "Learn applied machine learning.",
                "Weekly paper reading and hackathons.",
                null, null, null,
                "aiclub@vistara.edu.in", "StrongPass#123"
        );

        assertThatThrownBy(() -> service.submitRequest(studentId, validDto))
                .isInstanceOf(RuntimeException.class);
        verify(supabaseAdminClient).deleteUser(pendingSupaId);
    }

    @Test
    void approveRequestUnbansSupabaseIdentityCreatesCommunityAssignsHeadAndNotifiesStudent() {
        UUID adminId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID reqId = UUID.randomUUID();
        UUID pendingSupaId = UUID.randomUUID();

        AppUser requester = studentUser(studentId, "student@biet.edu", "Aarav Rao");
        CommunityRequest request = pendingRequest(reqId, requester, "aiclub@vistara.edu.in", pendingSupaId);

        when(communityRequestRepository.findWithDetailsById(reqId)).thenReturn(Optional.of(request));
        when(appUserRepository.existsByEmailIgnoreCase("aiclub@vistara.edu.in")).thenReturn(false);
        when(appUserRepository.save(any(AppUser.class))).thenAnswer(inv -> {
            AppUser u = inv.getArgument(0);
            u.setId(UUID.randomUUID());
            return u;
        });
        when(communityRepository.save(any(Community.class))).thenAnswer(inv -> {
            Community c = inv.getArgument(0);
            c.setId(UUID.randomUUID());
            return c;
        });
        when(communityRequestRepository.save(any(CommunityRequest.class))).thenAnswer(inv -> inv.getArgument(0));
        when(studentProfileRepository.findWithUserAndBranchByUserId(studentId)).thenReturn(Optional.empty());

        var result = service.approveRequest(adminId, reqId);

        verify(supabaseAdminClient).updateUserBanDuration(pendingSupaId, "none");

        ArgumentCaptor<AppUser> accountCaptor = ArgumentCaptor.forClass(AppUser.class);
        verify(appUserRepository).save(accountCaptor.capture());
        assertThat(accountCaptor.getValue().getRole()).isEqualTo(UserRole.COMMUNITY);
        assertThat(accountCaptor.getValue().getSupabaseUserId()).isEqualTo(pendingSupaId);

        ArgumentCaptor<Community> communityCaptor = ArgumentCaptor.forClass(Community.class);
        verify(communityRepository).save(communityCaptor.capture());
        assertThat(communityCaptor.getValue().getHeadStudentUser().getId()).isEqualTo(studentId);
        assertThat(communityCaptor.getValue().getLeadName()).isEqualTo("Aarav Rao");

        assertThat(result.status()).isEqualTo(CommunityRequestStatus.APPROVED);
        verify(notificationService).notifyUser(
                eq(studentId), eq("COMMUNITY_REQUEST_APPROVED"), any(), contains("aiclub@vistara.edu.in"),
                eq(adminId), eq(communityCaptor.getValue().getId()), any()
        );
        verify(auditLogService).record(
                eq(adminId), eq("COMMUNITY_REQUEST_APPROVED"), eq("COMMUNITY_REQUEST"), eq(reqId),
                eq("aiclub@vistara.edu.in"), eq("COMMUNITY"), any(), any()
        );
    }

    @Test
    void rejectRequestCleansPendingIdentityRecordsReasonAndNotifiesStudent() {
        UUID adminId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID reqId = UUID.randomUUID();
        UUID pendingSupaId = UUID.randomUUID();

        AppUser requester = studentUser(studentId, "student@biet.edu", "Aarav Rao");
        CommunityRequest request = pendingRequest(reqId, requester, "aiclub@vistara.edu.in", pendingSupaId);

        when(communityRequestRepository.findWithDetailsById(reqId)).thenReturn(Optional.of(request));
        when(communityRequestRepository.save(any(CommunityRequest.class))).thenAnswer(inv -> inv.getArgument(0));
        when(studentProfileRepository.findWithUserAndBranchByUserId(studentId)).thenReturn(Optional.empty());

        var result = service.rejectRequest(adminId, reqId, new RejectCommunityRequestDto("Duplicate club scope"));

        verify(supabaseAdminClient).deleteUser(pendingSupaId);
        assertThat(result.status()).isEqualTo(CommunityRequestStatus.REJECTED);
        assertThat(result.rejectionReason()).isEqualTo("Duplicate club scope");
        verify(notificationService).notifyUser(
                eq(studentId), eq("COMMUNITY_REQUEST_REJECTED"), any(), contains("Duplicate club scope"),
                eq(adminId), eq(null), any()
        );

        assertThatThrownBy(() -> service.approveRequest(adminId, reqId))
                .isInstanceOf(ConflictException.class);
    }

    private static AppUser studentUser(UUID id, String email, String name) {
        AppUser u = new AppUser();
        u.setId(id);
        u.setSupabaseUserId(UUID.randomUUID());
        u.setEmail(email);
        u.setFullName(name);
        u.setRole(UserRole.STUDENT);
        u.setAccountStatus(AccountStatus.ACTIVE);
        return u;
    }

    private static CommunityRequest pendingRequest(UUID id, AppUser requester, String communityEmail, UUID pendingSupaId) {
        Branch branch = new Branch();
        branch.setCode("CS&E");
        CommunityRequest r = new CommunityRequest();
        r.setId(id);
        r.setRequesterUser(requester);
        r.setCommunityName("AI Club");
        r.setCategory("Technical");
        r.setBranch(branch);
        r.setDescription("A campus AI club for building projects.");
        r.setPurpose("Learn applied machine learning.");
        r.setProposedActivities("Weekly paper reading and hackathons.");
        r.setCommunityEmail(communityEmail);
        r.setPendingSupabaseUserId(pendingSupaId);
        r.setStatus(CommunityRequestStatus.PENDING);
        return r;
    }
}
