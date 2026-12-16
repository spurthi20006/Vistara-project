package com.vistara.user;

import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.community.Community;
import com.vistara.community.CommunityRepository;
import com.vistara.connection.UserConnectionRepository;
import com.vistara.meta.Branch;
import com.vistara.profile.AlumniProfile;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.profile.AlumniVerificationStatus;
import com.vistara.profile.StudentCertificateRepository;
import com.vistara.profile.StudentExperienceRepository;
import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.profile.StudentVerificationStatus;
import com.vistara.profile.TeammateVisibility;
import com.vistara.profile.dto.AlumniProfileDto;
import com.vistara.profile.dto.StudentCertificateDto;
import com.vistara.profile.dto.StudentExperienceDto;
import com.vistara.profile.dto.StudentProfileDto;
import com.vistara.security.VistaraUserPrincipal;
import com.vistara.user.dto.AlumniSummaryResponse;
import com.vistara.user.dto.CurrentUserResponse;
import com.vistara.user.dto.StudentSummaryResponse;
import jakarta.persistence.criteria.Expression;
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

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class UserQueryService {

    private final AppUserRepository appUserRepository;
    private final StudentProfileRepository studentProfileRepository;
    private final StudentCertificateRepository certificateRepository;
    private final StudentExperienceRepository experienceRepository;
    private final AlumniProfileRepository alumniProfileRepository;
    private final CommunityRepository communityRepository;
    private final UserConnectionRepository userConnectionRepository;

    public CurrentUserResponse getCurrentUser(UUID appUserId) {
        AppUser user = appUserRepository.findById(appUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User account not found."));
        return toCurrentUserResponse(user);
    }

    public CurrentUserResponse toCurrentUserResponse(AppUser user) {
        UUID communityId = null;
        StudentProfileDto studentProfileDto = null;
        AlumniProfileDto alumniProfileDto = null;

        if (user.getRole() == UserRole.STUDENT) {
            studentProfileDto = loadStudentProfileDto(user.getId(), true);
        } else if (user.getRole() == UserRole.ALUMNI) {
            alumniProfileDto = alumniProfileRepository.findWithUserAndBranchByUserId(user.getId())
                    .map(AlumniProfileDto::from)
                    .orElse(null);
        } else if (user.getRole() == UserRole.COMMUNITY) {
            communityId = communityRepository.findByAccountUserId(user.getId())
                    .map(Community::getId)
                    .orElse(null);
        }

        return new CurrentUserResponse(
                user.getId(),
                user.getSupabaseUserId(),
                user.getEmail(),
                user.getFullName(),
                user.getRole(),
                user.getAccountStatus(),
                user.getAvatarUrl(),
                user.getCreatedAt(),
                communityId,
                studentProfileDto,
                alumniProfileDto
        );
    }

    public Page<StudentSummaryResponse> searchStudents(
            String search,
            String branchCode,
            String academicYear,
            StudentVerificationStatus verificationStatus,
            Boolean lookingForTeam,
            String skill,
            UUID excludeUserId,
            int page,
            int size
    ) {
        Pageable pageable = PageRequest.of(Math.max(page, 0), clampPageSize(size), Sort.by(Sort.Direction.DESC, "updatedAt"));

        Specification<StudentProfile> spec = (root, query, cb) -> {
            if (query != null && query.getResultType() != Long.class && query.getResultType() != long.class) {
                root.fetch("user", JoinType.INNER);
                root.fetch("branch", JoinType.INNER);
            }
            Join<StudentProfile, AppUser> userJoin = root.join("user", JoinType.INNER);
            Join<StudentProfile, Branch> branchJoin = root.join("branch", JoinType.INNER);
            List<Predicate> predicates = activeUserPredicates(userJoin, cb);

            if (excludeUserId != null) {
                predicates.add(cb.notEqual(userJoin.get("id"), excludeUserId));
            }
            if (StringUtils.hasText(branchCode)) {
                predicates.add(cb.equal(branchJoin.get("code"), branchCode.trim()));
            }
            if (StringUtils.hasText(academicYear)) {
                predicates.add(cb.equal(root.get("academicYear"), academicYear.trim()));
            }
            if (verificationStatus != null) {
                predicates.add(cb.equal(root.get("verificationStatus"), verificationStatus));
            }
            if (lookingForTeam != null) {
                predicates.add(cb.equal(root.get("lookingForTeam"), lookingForTeam));
            }
            if (StringUtils.hasText(skill)) {
                String skillPattern = "%" + skill.trim().toLowerCase() + "%";
                Expression<String> skillsText = cb.function("array_to_string", String.class, root.get("skills"), cb.literal(" "));
                predicates.add(cb.like(cb.lower(cb.coalesce(skillsText, "")), skillPattern));
            }
            if (StringUtils.hasText(search)) {
                String pattern = "%" + search.trim().toLowerCase() + "%";
                Expression<String> skillsText = cb.function("array_to_string", String.class, root.get("skills"), cb.literal(" "));
                Expression<String> interestsText = cb.function("array_to_string", String.class, root.get("interests"), cb.literal(" "));
                predicates.add(cb.or(
                        cb.like(cb.lower(userJoin.get("fullName")), pattern),
                        cb.like(cb.lower(cb.coalesce(root.get("usn"), "")), pattern),
                        cb.like(cb.lower(cb.coalesce(root.get("bio"), "")), pattern),
                        cb.like(cb.lower(branchJoin.get("code")), pattern),
                        cb.like(cb.lower(branchJoin.get("name")), pattern),
                        cb.like(cb.lower(cb.coalesce(skillsText, "")), pattern),
                        cb.like(cb.lower(cb.coalesce(interestsText, "")), pattern)
                ));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        return studentProfileRepository.findAll(spec, pageable).map(StudentSummaryResponse::from);
    }

    public StudentProfileDto getStudentDetail(UUID targetUserId, VistaraUserPrincipal viewer) {
        StudentProfile profile = studentProfileRepository.findWithUserAndBranchByUserId(targetUserId)
                .filter(p -> p.getUser().isActiveAndNotDeleted())
                .orElseThrow(() -> new ResourceNotFoundException("Student profile not found."));

        boolean includeTeammateDetails = canViewTeammateDetails(profile, viewer);
        return buildStudentProfileDto(profile, includeTeammateDetails);
    }

    public Page<AlumniSummaryResponse> searchAlumni(
            String search,
            String branchCode,
            Integer graduationYear,
            AlumniVerificationStatus verificationStatus,
            String skill,
            UUID excludeUserId,
            int page,
            int size
    ) {
        Pageable pageable = PageRequest.of(Math.max(page, 0), clampPageSize(size), Sort.by(Sort.Direction.DESC, "updatedAt"));

        Specification<AlumniProfile> spec = (root, query, cb) -> {
            if (query != null && query.getResultType() != Long.class && query.getResultType() != long.class) {
                root.fetch("user", JoinType.INNER);
                root.fetch("branch", JoinType.INNER);
            }
            Join<AlumniProfile, AppUser> userJoin = root.join("user", JoinType.INNER);
            Join<AlumniProfile, Branch> branchJoin = root.join("branch", JoinType.INNER);
            List<Predicate> predicates = activeUserPredicates(userJoin, cb);

            if (excludeUserId != null) {
                predicates.add(cb.notEqual(userJoin.get("id"), excludeUserId));
            }
            if (StringUtils.hasText(branchCode)) {
                predicates.add(cb.equal(branchJoin.get("code"), branchCode.trim()));
            }
            if (graduationYear != null) {
                predicates.add(cb.equal(root.get("graduationYear"), graduationYear));
            }
            if (verificationStatus != null) {
                predicates.add(cb.equal(root.get("verificationStatus"), verificationStatus));
            }
            if (StringUtils.hasText(skill)) {
                String skillPattern = "%" + skill.trim().toLowerCase() + "%";
                Expression<String> skillsText = cb.function("array_to_string", String.class, root.get("skills"), cb.literal(" "));
                predicates.add(cb.like(cb.lower(cb.coalesce(skillsText, "")), skillPattern));
            }
            if (StringUtils.hasText(search)) {
                String pattern = "%" + search.trim().toLowerCase() + "%";
                Expression<String> skillsText = cb.function("array_to_string", String.class, root.get("skills"), cb.literal(" "));
                Expression<String> topicsText = cb.function("array_to_string", String.class, root.get("mentorshipTopics"), cb.literal(" "));
                predicates.add(cb.or(
                        cb.like(cb.lower(userJoin.get("fullName")), pattern),
                        cb.like(cb.lower(root.get("company")), pattern),
                        cb.like(cb.lower(root.get("jobRole")), pattern),
                        cb.like(cb.lower(cb.coalesce(root.get("location"), "")), pattern),
                        cb.like(cb.lower(cb.coalesce(root.get("bio"), "")), pattern),
                        cb.like(cb.lower(branchJoin.get("code")), pattern),
                        cb.like(cb.lower(branchJoin.get("name")), pattern),
                        cb.like(cb.lower(cb.coalesce(skillsText, "")), pattern),
                        cb.like(cb.lower(cb.coalesce(topicsText, "")), pattern)
                ));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        return alumniProfileRepository.findAll(spec, pageable).map(AlumniSummaryResponse::from);
    }

    public AlumniProfileDto getAlumniDetail(UUID targetUserId) {
        AlumniProfile profile = alumniProfileRepository.findWithUserAndBranchByUserId(targetUserId)
                .filter(p -> p.getUser().isActiveAndNotDeleted())
                .orElseThrow(() -> new ResourceNotFoundException("Alumni profile not found."));
        return AlumniProfileDto.from(profile);
    }

    public StudentProfileDto loadStudentProfileDto(UUID studentUserId, boolean includeTeammateDetails) {
        return studentProfileRepository.findWithUserAndBranchByUserId(studentUserId)
                .map(profile -> buildStudentProfileDto(profile, includeTeammateDetails))
                .orElse(null);
    }

    private StudentProfileDto buildStudentProfileDto(StudentProfile profile, boolean includeTeammateDetails) {
        List<StudentCertificateDto> certs = certificateRepository
                .findAllByStudentProfileUserIdOrderByCreatedAtDesc(profile.getUserId())
                .stream()
                .map(StudentCertificateDto::from)
                .toList();
        List<StudentExperienceDto> exps = experienceRepository
                .findAllByStudentProfileUserIdOrderByCreatedAtDesc(profile.getUserId())
                .stream()
                .map(StudentExperienceDto::from)
                .toList();
        return StudentProfileDto.from(profile, certs, exps, includeTeammateDetails);
    }

    private boolean canViewTeammateDetails(StudentProfile profile, VistaraUserPrincipal viewer) {
        if (viewer == null) {
            return false;
        }
        if (profile.getUserId().equals(viewer.appUserId())) {
            return true;
        }
        if (profile.getTeammateVisibility() == TeammateVisibility.PUBLIC) {
            return true;
        }
        if (profile.getTeammateVisibility() == TeammateVisibility.CONNECTIONS) {
            return userConnectionRepository.areUsersConnected(profile.getUserId(), viewer.appUserId());
        }
        if (profile.getTeammateVisibility() == TeammateVisibility.DEPARTMENT && viewer.role() == UserRole.STUDENT) {
            return studentProfileRepository.findWithUserAndBranchByUserId(viewer.appUserId())
                    .map(v -> {
                        String viewerBranch = v.getBranch().getCode();
                        List<String> targetBranches = profile.getTeammateBranches();
                        if (targetBranches != null && !targetBranches.isEmpty()) {
                            return targetBranches.contains(viewerBranch);
                        }
                        return viewerBranch.equals(profile.getBranch().getCode());
                    })
                    .orElse(false);
        }
        return false;
    }

    private static List<Predicate> activeUserPredicates(Join<?, AppUser> userJoin, jakarta.persistence.criteria.CriteriaBuilder cb) {
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(cb.isNull(userJoin.get("deletedAt")));
        predicates.add(cb.equal(userJoin.get("accountStatus"), AccountStatus.ACTIVE));
        return predicates;
    }

    private static int clampPageSize(int size) {
        if (size <= 0) {
            return 20;
        }
        return Math.min(size, 100);
    }
}
