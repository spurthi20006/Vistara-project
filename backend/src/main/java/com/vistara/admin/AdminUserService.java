package com.vistara.admin;

import com.vistara.admin.dto.AdminCreateUserRequest;
import com.vistara.admin.dto.AdminUpdateUserRequest;
import com.vistara.admin.dto.AdminUserDetailResponse;
import com.vistara.admin.dto.AdminUserStatsResponse;
import com.vistara.admin.dto.AdminUserSummaryResponse;
import com.vistara.admin.dto.AdminUsersListResponse;
import com.vistara.admin.dto.DeleteUserRequest;
import com.vistara.admin.dto.UpdateAccountStatusRequest;
import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ConflictException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.meta.Branch;
import com.vistara.meta.BranchRepository;
import com.vistara.profile.AlumniProfile;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.profile.AlumniVerificationStatus;
import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.profile.StudentVerificationStatus;
import com.vistara.profile.dto.AlumniProfileDto;
import com.vistara.profile.dto.StudentProfileDto;
import com.vistara.supabase.SupabaseAdminClient;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserQueryService;
import com.vistara.user.UserRole;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AdminUserService {

    private final AppUserRepository appUserRepository;
    private final StudentProfileRepository studentProfileRepository;
    private final AlumniProfileRepository alumniProfileRepository;
    private final BranchRepository branchRepository;
    private final SupabaseAdminClient supabaseAdminClient;
    private final UserQueryService userQueryService;
    private final AuditLogService auditLogService;

    @Transactional(readOnly = true)
    public AdminUsersListResponse listUsers(
            String search,
            UserRole role,
            AccountStatus status,
            boolean includeDeleted,
            int page,
            int size
    ) {
        Pageable pageable = PageRequest.of(
                Math.max(page, 0),
                size <= 0 ? 20 : Math.min(size, 100),
                Sort.by(Sort.Direction.DESC, "createdAt")
        );

        Specification<AppUser> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (!includeDeleted) {
                predicates.add(cb.isNull(root.get("deletedAt")));
            }
            if (role != null) {
                predicates.add(cb.equal(root.get("role"), role));
            }
            if (status != null) {
                predicates.add(cb.equal(root.get("accountStatus"), status));
            }
            if (StringUtils.hasText(search)) {
                String pattern = "%" + search.trim().toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("fullName")), pattern),
                        cb.like(cb.lower(root.get("email")), pattern)
                ));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Page<AppUser> usersPage = appUserRepository.findAll(spec, pageable);
        List<AdminUserSummaryResponse> content = usersPage.getContent().stream()
                .map(this::toSummary)
                .toList();

        AdminUserStatsResponse stats = new AdminUserStatsResponse(
                appUserRepository.countByDeletedAtIsNull(),
                appUserRepository.countByAccountStatusAndDeletedAtIsNull(AccountStatus.ACTIVE),
                appUserRepository.countByAccountStatusAndDeletedAtIsNull(AccountStatus.SUSPENDED),
                appUserRepository.countByRoleAndDeletedAtIsNull(UserRole.STUDENT),
                appUserRepository.countByRoleAndDeletedAtIsNull(UserRole.ALUMNI),
                appUserRepository.countByRoleAndDeletedAtIsNull(UserRole.COMMUNITY),
                appUserRepository.countByRoleAndDeletedAtIsNull(UserRole.ADMIN)
        );

        return new AdminUsersListResponse(
                content,
                usersPage.getNumber(),
                usersPage.getSize(),
                usersPage.getTotalElements(),
                usersPage.getTotalPages(),
                stats
        );
    }

    @Transactional(readOnly = true)
    public AdminUserDetailResponse getUserDetail(UUID userId) {
        AppUser user = requireUser(userId);
        return toDetailResponse(user);
    }

    @Transactional
    public AdminUserDetailResponse createUser(UUID actorAdminId, AdminCreateUserRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase();
        if (appUserRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new ConflictException("An account with this email already exists.");
        }

        UUID supabaseUserId = request.supabaseUserId();
        if (supabaseUserId == null) {
            if (!StringUtils.hasText(request.password())) {
                throw new BadRequestException(
                        "PASSWORD_OR_SUPABASE_ID_REQUIRED",
                        "Provide either a password or an existing supabaseUserId."
                );
            }
            supabaseUserId = supabaseAdminClient.createUser(normalizedEmail, request.password(), request.fullName(), true);
        } else if (appUserRepository.existsBySupabaseUserId(supabaseUserId)) {
            throw new ConflictException("This Supabase user ID is already linked to a Vistara account.");
        }

        AppUser user = new AppUser();
        user.setSupabaseUserId(supabaseUserId);
        user.setEmail(normalizedEmail);
        user.setFullName(request.fullName().trim());
        user.setRole(request.role());
        user.setAccountStatus(AccountStatus.ACTIVE);
        AppUser saved = appUserRepository.save(user);

        syncRoleProfileOnCreateOrMigrate(
                saved,
                request.role(),
                request.branchCode(),
                request.academicYear(),
                request.graduationYear(),
                request.usn(),
                request.company(),
                request.jobRole()
        );

        auditLogService.record(
                actorAdminId,
                "USER_CREATED",
                "APP_USER",
                saved.getId(),
                saved.getEmail(),
                saved.getRole().name(),
                null,
                Map.of("supabaseUserId", supabaseUserId.toString())
        );

        return toDetailResponse(saved);
    }

    @Transactional
    public AdminUserDetailResponse updateUser(UUID actorAdminId, UUID targetUserId, AdminUpdateUserRequest request) {
        AppUser user = requireActiveNotDeletedUser(targetUserId);
        UserRole oldRole = user.getRole();
        UserRole newRole = request.role();

        if (oldRole != newRole) {
            if (targetUserId.equals(actorAdminId)) {
                throw new BadRequestException("SELF_ACTION_FORBIDDEN", "Admins cannot change their own role.");
            }
            if (oldRole == UserRole.ADMIN && user.isActiveAndNotDeleted()) {
                ensureNotLastActiveAdmin();
            }
        }

        user.setFullName(request.fullName().trim());
        user.setRole(newRole);
        AppUser saved = appUserRepository.save(user);

        syncRoleProfileOnCreateOrMigrate(
                saved,
                newRole,
                request.branchCode(),
                request.academicYear(),
                request.graduationYear(),
                request.usn(),
                request.company(),
                request.jobRole()
        );

        Map<String, Object> details = new LinkedHashMap<>();
        details.put("oldRole", oldRole.name());
        details.put("newRole", newRole.name());
        auditLogService.record(
                actorAdminId,
                oldRole != newRole ? "USER_ROLE_MIGRATED" : "USER_UPDATED",
                "APP_USER",
                saved.getId(),
                saved.getEmail(),
                newRole.name(),
                null,
                details
        );

        return toDetailResponse(saved);
    }

    @Transactional
    public AdminUserDetailResponse updateAccountStatus(
            UUID actorAdminId,
            UUID targetUserId,
            UpdateAccountStatusRequest request
    ) {
        if (targetUserId.equals(actorAdminId)) {
            throw new BadRequestException(
                    "SELF_ACTION_FORBIDDEN",
                    "Admins cannot suspend or alter their own account status."
            );
        }

        AppUser user = requireActiveNotDeletedUser(targetUserId);
        AccountStatus targetStatus = request.accountStatus();

        if (targetStatus == AccountStatus.SUSPENDED
                && user.getRole() == UserRole.ADMIN
                && user.getAccountStatus() == AccountStatus.ACTIVE) {
            ensureNotLastActiveAdmin();
        }

        user.setAccountStatus(targetStatus);
        if (targetStatus == AccountStatus.SUSPENDED) {
            user.setSuspendedAt(Instant.now());
            user.setSuspendedBy(actorAdminId);
            user.setSuspendedReason(trimToNull(request.reason()));
        } else {
            user.setSuspendedAt(null);
            user.setSuspendedBy(null);
            user.setSuspendedReason(null);
        }

        AppUser saved = appUserRepository.save(user);
        auditLogService.record(
                actorAdminId,
                targetStatus == AccountStatus.SUSPENDED ? "USER_SUSPENDED" : "USER_REACTIVATED",
                "APP_USER",
                saved.getId(),
                saved.getEmail(),
                saved.getRole().name(),
                request.reason(),
                Map.of("accountStatus", targetStatus.name())
        );

        return toDetailResponse(saved);
    }

    @Transactional
    public void softDeleteUser(UUID actorAdminId, UUID targetUserId, DeleteUserRequest request) {
        if (targetUserId.equals(actorAdminId)) {
            throw new BadRequestException("SELF_ACTION_FORBIDDEN", "Admins cannot delete their own account.");
        }

        AppUser user = requireActiveNotDeletedUser(targetUserId);
        if (user.getRole() == UserRole.ADMIN && user.getAccountStatus() == AccountStatus.ACTIVE) {
            ensureNotLastActiveAdmin();
        }

        String reason = request != null ? trimToNull(request.reason()) : null;
        if (reason == null || reason.length() < 5) {
            throw new BadRequestException(
                    "DELETION_REASON_REQUIRED",
                    "A meaningful deletion reason (at least 5 characters) is required."
            );
        }
        user.setDeletedAt(Instant.now());
        user.setDeletedBy(actorAdminId);
        user.setDeletionReason(reason);
        appUserRepository.save(user);

        auditLogService.record(
                actorAdminId,
                "USER_SOFT_DELETED",
                "APP_USER",
                user.getId(),
                user.getEmail(),
                user.getRole().name(),
                reason,
                Map.of()
        );
    }

    private void syncRoleProfileOnCreateOrMigrate(
            AppUser user,
            UserRole role,
            String branchCode,
            String academicYear,
            Integer graduationYear,
            String usn,
            String company,
            String jobRole
    ) {
        if (role == UserRole.STUDENT) {
            String normalizedUsn = StringUtils.hasText(usn) ? usn.trim().toUpperCase() : null;
            if (normalizedUsn != null && studentProfileRepository.existsByUsnIgnoreCaseAndUserIdNot(normalizedUsn, user.getId())) {
                throw new ConflictException("Another student account already uses this USN.");
            }
            StudentProfile profile = studentProfileRepository.findById(user.getId()).orElseGet(() -> {
                StudentProfile created = new StudentProfile();
                created.setUser(user);
                created.setVerificationStatus(StudentVerificationStatus.UNVERIFIED);
                return created;
            });
            if (StringUtils.hasText(branchCode) || profile.getBranch() == null) {
                profile.setBranch(requireBranch(branchCode));
            }
            if (normalizedUsn != null) {
                profile.setUsn(normalizedUsn);
            }
            if (StringUtils.hasText(academicYear)) {
                profile.setAcademicYear(academicYear.trim());
            }
            if (graduationYear != null) {
                profile.setGraduationYear(graduationYear);
            }
            studentProfileRepository.save(profile);
        } else if (role == UserRole.ALUMNI) {
            AlumniProfile profile = alumniProfileRepository.findById(user.getId()).orElseGet(() -> {
                AlumniProfile created = new AlumniProfile();
                created.setUser(user);
                created.setVerificationStatus(AlumniVerificationStatus.PENDING);
                return created;
            });
            if (StringUtils.hasText(branchCode) || profile.getBranch() == null) {
                profile.setBranch(requireBranch(branchCode));
            }
            if (graduationYear != null) {
                profile.setGraduationYear(graduationYear);
            } else if (profile.getGraduationYear() == null) {
                throw new BadRequestException("GRADUATION_YEAR_REQUIRED", "Graduation year is required for Alumni accounts.");
            }
            if (StringUtils.hasText(company)) {
                profile.setCompany(company.trim());
            } else if (!StringUtils.hasText(profile.getCompany())) {
                throw new BadRequestException("COMPANY_REQUIRED", "Company is required for Alumni accounts.");
            }
            if (StringUtils.hasText(jobRole)) {
                profile.setJobRole(jobRole.trim());
            } else if (!StringUtils.hasText(profile.getJobRole())) {
                throw new BadRequestException("JOB_ROLE_REQUIRED", "Job role is required for Alumni accounts.");
            }
            if (StringUtils.hasText(usn)) {
                profile.setUsn(usn.trim().toUpperCase());
            }
            alumniProfileRepository.save(profile);
        }
    }

    private AdminUserSummaryResponse toSummary(AppUser user) {
        String branchCode = null;
        String verificationStatus = null;
        if (user.getRole() == UserRole.STUDENT) {
            var profile = studentProfileRepository.findWithUserAndBranchByUserId(user.getId()).orElse(null);
            if (profile != null) {
                branchCode = profile.getBranch().getCode();
                verificationStatus = profile.getVerificationStatus().name();
            }
        } else if (user.getRole() == UserRole.ALUMNI) {
            var profile = alumniProfileRepository.findWithUserAndBranchByUserId(user.getId()).orElse(null);
            if (profile != null) {
                branchCode = profile.getBranch().getCode();
                verificationStatus = profile.getVerificationStatus().name();
            }
        }
        return new AdminUserSummaryResponse(
                user.getId(),
                user.getSupabaseUserId(),
                user.getEmail(),
                user.getFullName(),
                user.getRole(),
                user.getAccountStatus(),
                user.getAvatarUrl(),
                branchCode,
                verificationStatus,
                user.getDeletedAt(),
                user.getCreatedAt(),
                user.getUpdatedAt()
        );
    }

    private AdminUserDetailResponse toDetailResponse(AppUser user) {
        StudentProfileDto studentDto = user.getRole() == UserRole.STUDENT
                ? userQueryService.loadStudentProfileDto(user.getId(), true)
                : null;
        AlumniProfileDto alumniDto = user.getRole() == UserRole.ALUMNI
                ? alumniProfileRepository.findWithUserAndBranchByUserId(user.getId()).map(AlumniProfileDto::from).orElse(null)
                : null;

        return new AdminUserDetailResponse(
                user.getId(),
                user.getSupabaseUserId(),
                user.getEmail(),
                user.getFullName(),
                user.getRole(),
                user.getAccountStatus(),
                user.getAvatarUrl(),
                user.getSuspendedReason(),
                user.getSuspendedAt(),
                user.getSuspendedBy(),
                user.getDeletedAt(),
                user.getDeletedBy(),
                user.getDeletionReason(),
                user.getCreatedAt(),
                user.getUpdatedAt(),
                studentDto,
                alumniDto
        );
    }

    private AppUser requireUser(UUID userId) {
        return appUserRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User account not found."));
    }

    private AppUser requireActiveNotDeletedUser(UUID userId) {
        AppUser user = requireUser(userId);
        if (user.getDeletedAt() != null) {
            throw new BadRequestException("USER_DELETED", "Cannot modify a soft-deleted user account.");
        }
        return user;
    }

    private void ensureNotLastActiveAdmin() {
        long activeAdmins = appUserRepository.countByRoleAndAccountStatusAndDeletedAtIsNull(
                UserRole.ADMIN,
                AccountStatus.ACTIVE
        );
        if (activeAdmins <= 1) {
            throw new ConflictException("Cannot suspend, delete, or demote the last active administrator.");
        }
    }

    private Branch requireBranch(String branchCode) {
        if (!StringUtils.hasText(branchCode)) {
            throw new BadRequestException("BRANCH_REQUIRED", "Branch code is required for Student or Alumni profiles.");
        }
        return branchRepository.findById(branchCode.trim())
                .orElseThrow(() -> new BadRequestException("INVALID_BRANCH", "Unknown branch code: " + branchCode));
    }

    private static String trimToNull(String value) {
        return StringUtils.hasText(value) ? value.trim() : null;
    }
}
