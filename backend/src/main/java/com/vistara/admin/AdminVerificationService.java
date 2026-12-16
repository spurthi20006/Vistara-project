package com.vistara.admin;

import com.vistara.admin.dto.AlumniVerificationItemResponse;
import com.vistara.admin.dto.AlumniVerificationListResponse;
import com.vistara.admin.dto.AlumniVerificationStatsResponse;
import com.vistara.admin.dto.BulkStudentVerificationRequest;
import com.vistara.admin.dto.BulkVerificationResultResponse;
import com.vistara.admin.dto.StudentVerificationItemResponse;
import com.vistara.admin.dto.StudentVerificationListResponse;
import com.vistara.admin.dto.StudentVerificationStatsResponse;
import com.vistara.admin.dto.UpdateAlumniVerificationRequest;
import com.vistara.admin.dto.UpdateStudentVerificationRequest;
import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.profile.AlumniProfile;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.profile.AlumniVerificationStatus;
import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.profile.StudentVerificationStatus;
import com.vistara.user.AppUser;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.JoinType;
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
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Handles Admin-controlled verification for Students and Alumni.
 * Verification status is kept strictly independent of login/account status and user role.
 */
@Service
@RequiredArgsConstructor
public class AdminVerificationService {

    private final StudentProfileRepository studentProfileRepository;
    private final AlumniProfileRepository alumniProfileRepository;
    private final AuditLogService auditLogService;

    @Transactional(readOnly = true)
    public StudentVerificationListResponse listStudentVerifications(
            String search,
            String branchCode,
            StudentVerificationStatus status,
            int page,
            int size
    ) {
        Pageable pageable = PageRequest.of(
                Math.max(page, 0),
                size <= 0 ? 20 : Math.min(size, 100),
                Sort.by(Sort.Direction.DESC, "updatedAt")
        );

        Specification<StudentProfile> spec = (root, query, cb) -> {
            if (query != null && query.getResultType() != Long.class && query.getResultType() != long.class) {
                root.fetch("user", JoinType.INNER);
                root.fetch("branch", JoinType.INNER);
            }
            Join<StudentProfile, AppUser> userJoin = root.join("user", JoinType.INNER);
            List<Predicate> predicates = new ArrayList<>();
            predicates.add(cb.isNull(userJoin.get("deletedAt")));

            if (StringUtils.hasText(branchCode)) {
                predicates.add(cb.equal(root.get("branch").get("code"), branchCode.trim()));
            }
            if (status != null) {
                predicates.add(cb.equal(root.get("verificationStatus"), status));
            }
            if (StringUtils.hasText(search)) {
                String pattern = "%" + search.trim().toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(userJoin.get("fullName")), pattern),
                        cb.like(cb.lower(userJoin.get("email")), pattern),
                        cb.like(cb.lower(cb.coalesce(root.get("usn"), "")), pattern)
                ));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Page<StudentProfile> resultPage = studentProfileRepository.findAll(spec, pageable);
        StudentVerificationStatsResponse stats = new StudentVerificationStatsResponse(
                studentProfileRepository.countByUserDeletedAtIsNull(),
                studentProfileRepository.countByVerificationStatusAndUserDeletedAtIsNull(StudentVerificationStatus.VERIFIED),
                studentProfileRepository.countByVerificationStatusAndUserDeletedAtIsNull(StudentVerificationStatus.UNVERIFIED)
        );

        return new StudentVerificationListResponse(
                resultPage.getContent().stream().map(StudentVerificationItemResponse::from).toList(),
                resultPage.getNumber(),
                resultPage.getSize(),
                resultPage.getTotalElements(),
                resultPage.getTotalPages(),
                stats
        );
    }

    @Transactional
    public StudentVerificationItemResponse updateStudentVerification(
            UUID actorAdminId,
            UUID studentUserId,
            UpdateStudentVerificationRequest request
    ) {
        StudentProfile profile = studentProfileRepository.findWithUserAndBranchByUserId(studentUserId)
                .filter(p -> p.getUser().getDeletedAt() == null)
                .orElseThrow(() -> new ResourceNotFoundException("Student profile not found."));

        applyStudentVerification(profile, actorAdminId, request.verificationStatus(), request.reason());
        StudentProfile saved = studentProfileRepository.save(profile);

        auditLogService.record(
                actorAdminId,
                "STUDENT_VERIFICATION_UPDATED",
                "STUDENT_PROFILE",
                saved.getUserId(),
                saved.getUser().getEmail(),
                saved.getUser().getRole().name(),
                request.reason(),
                Map.of("verificationStatus", request.verificationStatus().name())
        );

        return StudentVerificationItemResponse.from(saved);
    }

    @Transactional
    public BulkVerificationResultResponse bulkUpdateStudentVerifications(
            UUID actorAdminId,
            BulkStudentVerificationRequest request
    ) {
        List<StudentProfile> profiles = studentProfileRepository.findAllById(request.userIds()).stream()
                .filter(p -> p.getUser().getDeletedAt() == null)
                .toList();

        if (profiles.isEmpty()) {
            throw new ResourceNotFoundException("No active student profiles matched the provided user IDs.");
        }

        for (StudentProfile profile : profiles) {
            applyStudentVerification(profile, actorAdminId, request.verificationStatus(), request.reason());
        }
        studentProfileRepository.saveAll(profiles);

        auditLogService.record(
                actorAdminId,
                "STUDENT_VERIFICATION_BULK_UPDATED",
                "STUDENT_PROFILE",
                null,
                null,
                "STUDENT",
                request.reason(),
                Map.of(
                        "updatedCount", profiles.size(),
                        "verificationStatus", request.verificationStatus().name()
                )
        );

        return new BulkVerificationResultResponse(profiles.size(), request.verificationStatus());
    }

    @Transactional(readOnly = true)
    public AlumniVerificationListResponse listAlumniVerifications(
            String search,
            String branchCode,
            AlumniVerificationStatus status,
            int page,
            int size
    ) {
        Pageable pageable = PageRequest.of(
                Math.max(page, 0),
                size <= 0 ? 20 : Math.min(size, 100),
                Sort.by(Sort.Direction.DESC, "submittedAt")
        );

        Specification<AlumniProfile> spec = (root, query, cb) -> {
            if (query != null && query.getResultType() != Long.class && query.getResultType() != long.class) {
                root.fetch("user", JoinType.INNER);
                root.fetch("branch", JoinType.INNER);
            }
            Join<AlumniProfile, AppUser> userJoin = root.join("user", JoinType.INNER);
            List<Predicate> predicates = new ArrayList<>();
            predicates.add(cb.isNull(userJoin.get("deletedAt")));

            if (StringUtils.hasText(branchCode)) {
                predicates.add(cb.equal(root.get("branch").get("code"), branchCode.trim()));
            }
            if (status != null) {
                predicates.add(cb.equal(root.get("verificationStatus"), status));
            }
            if (StringUtils.hasText(search)) {
                String pattern = "%" + search.trim().toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(userJoin.get("fullName")), pattern),
                        cb.like(cb.lower(userJoin.get("email")), pattern),
                        cb.like(cb.lower(root.get("company")), pattern),
                        cb.like(cb.lower(root.get("jobRole")), pattern)
                ));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Page<AlumniProfile> resultPage = alumniProfileRepository.findAll(spec, pageable);
        AlumniVerificationStatsResponse stats = new AlumniVerificationStatsResponse(
                alumniProfileRepository.countByUserDeletedAtIsNull(),
                alumniProfileRepository.countByVerificationStatusAndUserDeletedAtIsNull(AlumniVerificationStatus.PENDING),
                alumniProfileRepository.countByVerificationStatusAndUserDeletedAtIsNull(AlumniVerificationStatus.APPROVED),
                alumniProfileRepository.countByVerificationStatusAndUserDeletedAtIsNull(AlumniVerificationStatus.REJECTED)
        );

        return new AlumniVerificationListResponse(
                resultPage.getContent().stream().map(AlumniVerificationItemResponse::from).toList(),
                resultPage.getNumber(),
                resultPage.getSize(),
                resultPage.getTotalElements(),
                resultPage.getTotalPages(),
                stats
        );
    }

    @Transactional
    public AlumniVerificationItemResponse updateAlumniVerification(
            UUID actorAdminId,
            UUID alumniUserId,
            UpdateAlumniVerificationRequest request
    ) {
        AlumniProfile profile = alumniProfileRepository.findWithUserAndBranchByUserId(alumniUserId)
                .filter(p -> p.getUser().getDeletedAt() == null)
                .orElseThrow(() -> new ResourceNotFoundException("Alumni profile not found."));

        if (request.action() == UpdateAlumniVerificationRequest.Action.REJECT && !StringUtils.hasText(request.reason())) {
            throw new BadRequestException("REASON_REQUIRED", "A rejection reason is required when rejecting an alumni profile.");
        }

        AlumniVerificationStatus targetStatus = request.action() == UpdateAlumniVerificationRequest.Action.APPROVE
                ? AlumniVerificationStatus.APPROVED
                : AlumniVerificationStatus.REJECTED;

        profile.setVerificationStatus(targetStatus);
        profile.setVerifiedAt(Instant.now());
        profile.setVerifiedBy(actorAdminId);
        profile.setVerificationReason(StringUtils.hasText(request.reason()) ? request.reason().trim() : null);
        AlumniProfile saved = alumniProfileRepository.save(profile);

        auditLogService.record(
                actorAdminId,
                "ALUMNI_VERIFICATION_UPDATED",
                "ALUMNI_PROFILE",
                saved.getUserId(),
                saved.getUser().getEmail(),
                saved.getUser().getRole().name(),
                request.reason(),
                Map.of("verificationStatus", targetStatus.name())
        );

        return AlumniVerificationItemResponse.from(saved);
    }

    private static void applyStudentVerification(
            StudentProfile profile,
            UUID actorAdminId,
            StudentVerificationStatus status,
            String reason
    ) {
        profile.setVerificationStatus(status);
        profile.setVerifiedAt(Instant.now());
        profile.setVerifiedBy(actorAdminId);
        profile.setVerificationReason(StringUtils.hasText(reason) ? reason.trim() : null);
    }
}
