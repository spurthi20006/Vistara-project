package com.vistara.community;

import com.vistara.admin.AuditLogService;
import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ConflictException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.community.dto.AdminCommunityRequestListResponse;
import com.vistara.community.dto.CommunityRequestDetailResponse;
import com.vistara.community.dto.CommunityRequestResponse;
import com.vistara.community.dto.CommunityRequestStatsResponse;
import com.vistara.community.dto.CreateCommunityRequestDto;
import com.vistara.community.dto.RejectCommunityRequestDto;
import com.vistara.meta.Branch;
import com.vistara.meta.BranchRepository;
import com.vistara.notification.NotificationService;
import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.supabase.SupabaseAdminClient;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Implements the Community creation proposal, Supabase Auth provisioning,
 * Admin approval/rejection, and Student notification workflow.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class CommunityRequestService {

    private static final String BAN_PERMANENT = "876000h";
    private static final String BAN_NONE = "none";

    private final CommunityRequestRepository communityRequestRepository;
    private final CommunityRepository communityRepository;
    private final AppUserRepository appUserRepository;
    private final StudentProfileRepository studentProfileRepository;
    private final BranchRepository branchRepository;
    private final SupabaseAdminClient supabaseAdminClient;
    private final NotificationService notificationService;
    private final AuditLogService auditLogService;

    @Transactional
    public CommunityRequestResponse submitRequest(UUID studentUserId, CreateCommunityRequestDto dto) {
        AppUser requester = appUserRepository.findById(studentUserId)
                .filter(u -> u.isActiveAndNotDeleted() && u.getRole() == UserRole.STUDENT)
                .orElseThrow(() -> new ResourceNotFoundException("Active student account not found."));

        String communityEmail = dto.communityEmail().trim().toLowerCase();
        if (communityEmail.equalsIgnoreCase(requester.getEmail())) {
            throw new BadRequestException(
                    "COMMUNITY_EMAIL_MUST_BE_SEPARATE",
                    "Community email must be separate from your personal Student account email."
            );
        }
        if (appUserRepository.existsByEmailIgnoreCase(communityEmail)
                || communityRequestRepository.existsActiveByCommunityEmailIgnoreCase(communityEmail)) {
            throw new ConflictException("This Community email is already in use by an existing account or pending request.");
        }

        Branch branch = null;
        if (StringUtils.hasText(dto.branchCode())) {
            branch = branchRepository.findById(dto.branchCode().trim())
                    .orElseThrow(() -> new BadRequestException("INVALID_BRANCH", "Unknown branch code: " + dto.branchCode()));
        }

        // Provision pending Supabase Auth identity in banned state so password stays solely in Supabase Auth.
        UUID pendingSupabaseUserId = supabaseAdminClient.createPendingCommunityUser(
                communityEmail,
                dto.communityPassword(),
                dto.communityName()
        );

        try {
            CommunityRequest request = new CommunityRequest();
            request.setRequesterUser(requester);
            request.setCommunityName(dto.communityName().trim());
            request.setCategory(dto.category().trim());
            request.setBranch(branch);
            request.setDescription(dto.description().trim());
            request.setPurpose(dto.purpose().trim());
            request.setProposedActivities(dto.proposedActivities().trim());
            request.setLogoUrl(trimToNull(dto.logoUrl()));
            request.setLocation(trimToNull(dto.location()));
            request.setMeetingSchedule(trimToNull(dto.meetingSchedule()));
            request.setCommunityEmail(communityEmail);
            request.setPendingSupabaseUserId(pendingSupabaseUserId);
            request.setStatus(CommunityRequestStatus.PENDING);

            return CommunityRequestResponse.from(communityRequestRepository.save(request));
        } catch (RuntimeException ex) {
            bestEffortDeletePendingSupabaseUser(pendingSupabaseUserId);
            throw ex;
        }
    }

    @Transactional(readOnly = true)
    public List<CommunityRequestResponse> listMyRequests(UUID studentUserId) {
        return communityRequestRepository.findAllByRequesterUserIdOrderBySubmittedAtDesc(studentUserId)
                .stream()
                .map(CommunityRequestResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public AdminCommunityRequestListResponse listAdminRequests(
            CommunityRequestStatus status,
            String search,
            int page,
            int size
    ) {
        Pageable pageable = PageRequest.of(
                Math.max(page, 0),
                size <= 0 ? 20 : Math.min(size, 100),
                Sort.by(Sort.Direction.DESC, "submittedAt")
        );

        Specification<CommunityRequest> spec = (root, query, cb) -> {
            if (query != null && query.getResultType() != Long.class && query.getResultType() != long.class) {
                root.fetch("requesterUser", JoinType.INNER);
                root.fetch("branch", JoinType.LEFT);
            }
            Join<CommunityRequest, AppUser> requesterJoin = root.join("requesterUser", JoinType.INNER);
            List<Predicate> predicates = new ArrayList<>();

            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            if (StringUtils.hasText(search)) {
                String pattern = "%" + search.trim().toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("communityName")), pattern),
                        cb.like(cb.lower(root.get("communityEmail")), pattern),
                        cb.like(cb.lower(requesterJoin.get("fullName")), pattern),
                        cb.like(cb.lower(requesterJoin.get("email")), pattern)
                ));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Page<CommunityRequest> resultPage = communityRequestRepository.findAll(spec, pageable);
        List<CommunityRequestDetailResponse> content = resultPage.getContent().stream()
                .map(this::toDetailResponse)
                .toList();

        long pending = communityRequestRepository.countByStatus(CommunityRequestStatus.PENDING);
        long approved = communityRequestRepository.countByStatus(CommunityRequestStatus.APPROVED);
        long rejected = communityRequestRepository.countByStatus(CommunityRequestStatus.REJECTED);
        CommunityRequestStatsResponse stats = new CommunityRequestStatsResponse(
                pending + approved + rejected, pending, approved, rejected
        );

        return new AdminCommunityRequestListResponse(
                content,
                resultPage.getNumber(),
                resultPage.getSize(),
                resultPage.getTotalElements(),
                resultPage.getTotalPages(),
                stats
        );
    }

    @Transactional(readOnly = true)
    public CommunityRequestDetailResponse getAdminRequestDetail(UUID requestId) {
        CommunityRequest request = communityRequestRepository.findWithDetailsById(requestId)
                .orElseThrow(() -> new ResourceNotFoundException("Community request not found."));
        return toDetailResponse(request);
    }

    @Transactional
    public CommunityRequestDetailResponse approveRequest(UUID actorAdminId, UUID requestId) {
        CommunityRequest request = communityRequestRepository.findWithDetailsById(requestId)
                .orElseThrow(() -> new ResourceNotFoundException("Community request not found."));

        if (request.getStatus() != CommunityRequestStatus.PENDING) {
            throw new ConflictException("Community request has already been reviewed (" + request.getStatus() + ").");
        }

        AppUser requester = request.getRequesterUser();
        if (requester.getId().equals(actorAdminId)) {
            throw new BadRequestException("SELF_ACTION_FORBIDDEN", "Admins cannot approve their own community request.");
        }

        UUID pendingSupabaseUserId = request.getPendingSupabaseUserId();
        if (pendingSupabaseUserId == null) {
            throw new BadRequestException("MISSING_PENDING_IDENTITY", "No pending Supabase Auth identity is attached to this request.");
        }
        if (appUserRepository.existsByEmailIgnoreCase(request.getCommunityEmail())) {
            throw new ConflictException("An active account already exists for " + request.getCommunityEmail());
        }

        supabaseAdminClient.updateUserBanDuration(pendingSupabaseUserId, BAN_NONE);

        try {
            AppUser communityAccount = new AppUser();
            communityAccount.setSupabaseUserId(pendingSupabaseUserId);
            communityAccount.setEmail(request.getCommunityEmail());
            communityAccount.setFullName(request.getCommunityName());
            communityAccount.setRole(UserRole.COMMUNITY);
            communityAccount.setAccountStatus(AccountStatus.ACTIVE);
            communityAccount.setAvatarUrl(request.getLogoUrl());
            AppUser savedAccount = appUserRepository.save(communityAccount);

            Community community = new Community();
            community.setAccountUser(savedAccount);
            community.setRequest(request);
            community.setName(request.getCommunityName());
            community.setCategory(request.getCategory());
            community.setBranch(request.getBranch());
            community.setLogoUrl(request.getLogoUrl());
            community.setDescription(request.getDescription());
            community.setPurpose(request.getPurpose());
            community.setProposedActivities(request.getProposedActivities());
            community.setLeadName(requester.getFullName());
            community.setHeadStudentUser(requester);
            community.setLocation(request.getLocation());
            community.setMeetingSchedule(request.getMeetingSchedule());
            Community savedCommunity = communityRepository.save(community);

            request.setStatus(CommunityRequestStatus.APPROVED);
            request.setReviewedAt(Instant.now());
            request.setReviewedBy(actorAdminId);
            request.setApprovedCommunityId(savedCommunity.getId());
            CommunityRequest savedRequest = communityRequestRepository.save(request);

            notificationService.notifyUser(
                    requester.getId(),
                    "COMMUNITY_REQUEST_APPROVED",
                    "Community Request Approved",
                    "Your community '" + savedCommunity.getName() + "' has been approved. "
                            + "Log in with " + request.getCommunityEmail() + " to access your Community Dashboard.",
                    actorAdminId,
                    savedCommunity.getId(),
                    "/communities/" + savedCommunity.getId()
            );

            auditLogService.record(
                    actorAdminId,
                    "COMMUNITY_REQUEST_APPROVED",
                    "COMMUNITY_REQUEST",
                    savedRequest.getId(),
                    request.getCommunityEmail(),
                    UserRole.COMMUNITY.name(),
                    null,
                    Map.of(
                            "communityId", savedCommunity.getId().toString(),
                            "communityName", savedCommunity.getName(),
                            "requesterUserId", requester.getId().toString()
                    )
            );

            return toDetailResponse(savedRequest);
        } catch (RuntimeException ex) {
            bestEffortRebanSupabaseUser(pendingSupabaseUserId);
            throw ex;
        }
    }

    @Transactional
    public CommunityRequestDetailResponse rejectRequest(
            UUID actorAdminId,
            UUID requestId,
            RejectCommunityRequestDto dto
    ) {
        CommunityRequest request = communityRequestRepository.findWithDetailsById(requestId)
                .orElseThrow(() -> new ResourceNotFoundException("Community request not found."));

        if (request.getStatus() != CommunityRequestStatus.PENDING) {
            throw new ConflictException("Community request has already been reviewed (" + request.getStatus() + ").");
        }

        String reason = dto.reason().trim();
        UUID pendingSupabaseUserId = request.getPendingSupabaseUserId();
        if (pendingSupabaseUserId != null) {
            bestEffortDeletePendingSupabaseUser(pendingSupabaseUserId);
            request.setPendingSupabaseUserId(null);
        }

        request.setStatus(CommunityRequestStatus.REJECTED);
        request.setReviewedAt(Instant.now());
        request.setReviewedBy(actorAdminId);
        request.setRejectionReason(reason);
        CommunityRequest savedRequest = communityRequestRepository.save(request);

        notificationService.notifyUser(
                request.getRequesterUser().getId(),
                "COMMUNITY_REQUEST_REJECTED",
                "Community Request Rejected",
                "Your request for '" + request.getCommunityName() + "' was rejected. Reason: " + reason,
                actorAdminId,
                null,
                "/communities"
        );

        auditLogService.record(
                actorAdminId,
                "COMMUNITY_REQUEST_REJECTED",
                "COMMUNITY_REQUEST",
                savedRequest.getId(),
                request.getCommunityEmail(),
                UserRole.COMMUNITY.name(),
                reason,
                Map.of(
                        "communityName", request.getCommunityName(),
                        "requesterUserId", request.getRequesterUser().getId().toString()
                )
        );

        return toDetailResponse(savedRequest);
    }

    private CommunityRequestDetailResponse toDetailResponse(CommunityRequest request) {
        StudentProfile studentProfile = studentProfileRepository
                .findWithUserAndBranchByUserId(request.getRequesterUser().getId())
                .orElse(null);

        String usn = studentProfile != null ? studentProfile.getUsn() : null;
        String requesterBranch = studentProfile != null ? studentProfile.getBranch().getCode() : null;
        return CommunityRequestDetailResponse.from(request, usn, requesterBranch);
    }

    private void bestEffortDeletePendingSupabaseUser(UUID supabaseUserId) {
        try {
            supabaseAdminClient.deleteUser(supabaseUserId);
        } catch (RuntimeException cleanupEx) {
            log.warn("Best-effort cleanup failed when deleting pending Supabase user {}: {}", supabaseUserId, cleanupEx.getMessage());
        }
    }

    private void bestEffortRebanSupabaseUser(UUID supabaseUserId) {
        try {
            supabaseAdminClient.updateUserBanDuration(supabaseUserId, BAN_PERMANENT);
        } catch (RuntimeException rollbackEx) {
            log.warn("Best-effort rollback failed when re-banning Supabase user {}: {}", supabaseUserId, rollbackEx.getMessage());
        }
    }

    private static String trimToNull(String value) {
        return StringUtils.hasText(value) ? value.trim() : null;
    }
}
