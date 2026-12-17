package com.vistara.profile;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ConflictException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.meta.Branch;
import com.vistara.meta.BranchRepository;
import com.vistara.profile.dto.AlumniProfileDto;
import com.vistara.profile.dto.CreateCertificateRequest;
import com.vistara.profile.dto.CreateExperienceRequest;
import com.vistara.profile.dto.ResumeSharingResponse;
import com.vistara.profile.dto.StudentCertificateDto;
import com.vistara.profile.dto.StudentExperienceDto;
import com.vistara.profile.dto.StudentProfileDto;
import com.vistara.profile.dto.UpdateAlumniProfileRequest;
import com.vistara.profile.dto.UpdateStudentProfileRequest;
import com.vistara.security.VistaraUserPrincipal;
import com.vistara.storage.StorageAssetCategory;
import com.vistara.storage.StorageService;
import com.vistara.storage.dto.StorageDtos;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserQueryService;
import com.vistara.user.UserRole;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ProfileService {

    private final StudentProfileRepository studentProfileRepository;
    private final StudentCertificateRepository certificateRepository;
    private final StudentExperienceRepository experienceRepository;
    private final AlumniProfileRepository alumniProfileRepository;
    private final BranchRepository branchRepository;
    private final UserQueryService userQueryService;
    private final AppUserRepository appUserRepository;
    private final StorageService storageService;

    @Transactional
    public StudentProfileDto updateStudentProfile(UUID studentUserId, UpdateStudentProfileRequest request) {
        StudentProfile profile = studentProfileRepository.findWithUserAndBranchByUserId(studentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Student profile not found."));

        String normalizedUsn = StringUtils.hasText(request.usn()) ? request.usn().trim().toUpperCase() : null;
        if (normalizedUsn != null && studentProfileRepository.existsByUsnIgnoreCaseAndUserIdNot(normalizedUsn, studentUserId)) {
            throw new ConflictException("Another student account already uses this USN.");
        }

        Branch branch = requireBranch(request.branchCode());

        profile.getUser().setFullName(request.fullName().trim());
        String nextAvatarUrl = trimToNull(request.avatarUrl());
        String oldAvatarPath = profile.getUser().getAvatarStoragePath();
        boolean clearedUploadedAvatar = oldAvatarPath != null
                && !Objects.equals(nextAvatarUrl, profile.getUser().getAvatarUrl());
        profile.getUser().setAvatarUrl(nextAvatarUrl);
        if (clearedUploadedAvatar) {
            profile.getUser().setAvatarStoragePath(null);
        }

        profile.setUsn(normalizedUsn);
        profile.setBranch(branch);
        profile.setAcademicYear(trimToNull(request.academicYear()));
        profile.setGraduationYear(request.graduationYear());
        profile.setBio(trimToNull(request.bio()));
        profile.setSkills(sanitizeList(request.skills()));
        profile.setInterests(sanitizeList(request.interests()));
        profile.setLinkedinUrl(trimToNull(request.linkedinUrl()));
        profile.setGithubUrl(trimToNull(request.githubUrl()));
        profile.setPortfolioUrl(trimToNull(request.portfolioUrl()));
        profile.setLookingForTeam(request.lookingForTeam());
        profile.setPreferredTrack(trimToNull(request.preferredTrack()));
        profile.setTeammateDeadline(request.teammateDeadline());
        profile.setTeammateNote(trimToNull(request.teammateNote()));
        profile.setTeammateVisibility(
                request.teammateVisibility() != null ? request.teammateVisibility() : TeammateVisibility.PUBLIC
        );
        profile.setTeammateBranches(sanitizeList(request.teammateBranches()));

        studentProfileRepository.save(profile);
        if (clearedUploadedAvatar) {
            storageService.deleteObjectQuietly(false, oldAvatarPath);
        }
        return userQueryService.loadStudentProfileDto(studentUserId, true);
    }

    @Transactional
    public Map<String, String> uploadAvatar(VistaraUserPrincipal principal, MultipartFile file) {
        AppUser user = appUserRepository.findById(principal.appUserId())
                .orElseThrow(() -> new ResourceNotFoundException("User account not found."));
        String oldAvatarPath = user.getAvatarStoragePath();

        StorageDtos.UploadResponse uploaded = storageService.upload(principal, StorageAssetCategory.AVATAR, file);
        user.setAvatarUrl(uploaded.url());
        user.setAvatarStoragePath(uploaded.storagePath());
        appUserRepository.save(user);

        if (oldAvatarPath != null && !oldAvatarPath.equals(uploaded.storagePath())) {
            storageService.deleteObjectQuietly(false, oldAvatarPath);
        }
        return Map.of("avatarUrl", uploaded.url());
    }

    @Transactional
    public StudentProfileDto uploadStudentResume(VistaraUserPrincipal principal, MultipartFile file) {
        StudentProfile profile = studentProfileRepository.findWithUserAndBranchByUserId(principal.appUserId())
                .orElseThrow(() -> new ResourceNotFoundException("Student profile not found."));
        String oldResumePath = profile.getResumeStoragePath();

        StorageDtos.UploadResponse uploaded = storageService.upload(principal, StorageAssetCategory.RESUME, file);
        profile.setResumeStoragePath(uploaded.storagePath());
        profile.setResumeUrl(null);
        profile.setResumeFileName(uploaded.originalFileName());
        profile.setResumeSizeBytes(uploaded.sizeBytes());
        studentProfileRepository.save(profile);

        if (oldResumePath != null && !oldResumePath.equals(uploaded.storagePath())) {
            storageService.deleteObjectQuietly(true, oldResumePath);
        }
        return userQueryService.loadStudentProfileDto(principal.appUserId(), true);
    }

    @Transactional
    public ResumeSharingResponse updateResumeSharing(UUID studentUserId, boolean allowAlumniAccess) {
        StudentProfile profile = studentProfileRepository.findWithUserAndBranchByUserId(studentUserId)
                .filter(p -> p.getUser().isActiveAndNotDeleted())
                .orElseThrow(() -> new ResourceNotFoundException("Student profile not found."));
        profile.setAllowAlumniResumeAccess(allowAlumniAccess);
        studentProfileRepository.save(profile);
        return new ResumeSharingResponse(profile.isAllowAlumniResumeAccess());
    }

    @Transactional(readOnly = true)
    public StorageDtos.SignedUrlResponse getStudentResumeDownloadUrl(VistaraUserPrincipal actor, UUID studentUserId) {
        if (actor == null || actor.appUserId() == null || actor.role() == null) {
            throw new com.vistara.common.exception.ForbiddenException("Authentication is required.");
        }
        StudentProfile profile = studentProfileRepository.findWithUserAndBranchByUserId(studentUserId)
                .filter(p -> p.getUser().isActiveAndNotDeleted())
                .orElseThrow(() -> new ResourceNotFoundException("Student profile not found."));
        if (!StringUtils.hasText(profile.getResumeStoragePath())) {
            throw new ResourceNotFoundException("No resume uploaded for this student.");
        }

        boolean isOwner = actor.appUserId().equals(studentUserId);
        boolean isAdmin = actor.role() == UserRole.ADMIN;
        boolean isAuthorizedAlumni = actor.role() == UserRole.ALUMNI
                && profile.isAllowAlumniResumeAccess()
                && alumniProfileRepository.findWithUserAndBranchByUserId(actor.appUserId())
                        .filter(ap -> ap.getUser().isActiveAndNotDeleted()
                                && ap.getVerificationStatus() == AlumniVerificationStatus.APPROVED)
                        .isPresent();

        if (!isOwner && !isAdmin && !isAuthorizedAlumni) {
            throw new com.vistara.common.exception.ForbiddenException("You do not have permission to access this resume.");
        }

        return storageService.createAuthorizedPrivateDownloadUrl(profile.getResumeStoragePath());
    }

    @Transactional
    public StudentProfileDto deleteStudentResume(UUID studentUserId) {
        StudentProfile profile = studentProfileRepository.findWithUserAndBranchByUserId(studentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Student profile not found."));
        String oldResumePath = profile.getResumeStoragePath();
        profile.setResumeStoragePath(null);
        profile.setResumeUrl(null);
        profile.setResumeFileName(null);
        profile.setResumeSizeBytes(null);
        studentProfileRepository.save(profile);

        if (oldResumePath != null) {
            storageService.deleteObjectQuietly(true, oldResumePath);
        }
        return userQueryService.loadStudentProfileDto(studentUserId, true);
    }

    @Transactional
    public StudentCertificateDto addCertificate(VistaraUserPrincipal principal, CreateCertificateRequest request) {
        StudentProfile profile = studentProfileRepository.findById(principal.appUserId())
                .orElseThrow(() -> new ResourceNotFoundException("Student profile not found."));

        String validatedPath = null;
        if (StringUtils.hasText(request.storagePath())) {
            validatedPath = StorageService.validateOwnedStoragePath(request.storagePath(), principal);
        }

        StudentCertificate cert = new StudentCertificate();
        cert.setStudentProfile(profile);
        cert.setTitle(request.title().trim());
        cert.setIssuer(request.issuer().trim());
        cert.setCredentialUrl(trimToNull(request.credentialUrl()));
        cert.setStoragePath(validatedPath);
        cert.setFileName(validatedPath != null ? trimToNull(request.fileName()) : null);
        cert.setMimeType(validatedPath != null ? trimToNull(request.mimeType()) : null);
        cert.setSizeBytes(validatedPath != null ? request.sizeBytes() : null);
        cert.setIssueDate(request.issueDate());

        return StudentCertificateDto.from(certificateRepository.save(cert));
    }

    @Transactional(readOnly = true)
    public StorageDtos.SignedUrlResponse getCertificateDownloadUrl(
            VistaraUserPrincipal actor,
            UUID studentUserId,
            UUID certificateId
    ) {
        if (!actor.appUserId().equals(studentUserId) && actor.role() != UserRole.ADMIN) {
            throw new com.vistara.common.exception.ForbiddenException("You do not have permission to access this certificate.");
        }
        StudentCertificate cert = certificateRepository.findByIdAndStudentProfileUserId(certificateId, studentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Certificate not found."));
        if (!StringUtils.hasText(cert.getStoragePath())) {
            throw new ResourceNotFoundException("No uploaded file is attached to this certificate.");
        }
        return storageService.createPrivateDownloadUrl(actor, cert.getStoragePath());
    }

    @Transactional
    public void deleteCertificate(UUID studentUserId, UUID certificateId) {
        StudentCertificate cert = certificateRepository.findByIdAndStudentProfileUserId(certificateId, studentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Certificate not found."));
        String oldStoragePath = cert.getStoragePath();
        certificateRepository.delete(cert);
        if (oldStoragePath != null) {
            storageService.deleteObjectQuietly(true, oldStoragePath);
        }
    }

    @Transactional
    public StudentExperienceDto addExperience(UUID studentUserId, CreateExperienceRequest request) {
        StudentProfile profile = studentProfileRepository.findById(studentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Student profile not found."));

        StudentExperience exp = new StudentExperience();
        exp.setStudentProfile(profile);
        exp.setRoleTitle(request.roleTitle().trim());
        exp.setCompany(request.company().trim());
        exp.setDurationLabel(trimToNull(request.durationLabel()));
        exp.setDescription(trimToNull(request.description()));

        return StudentExperienceDto.from(experienceRepository.save(exp));
    }

    @Transactional
    public void deleteExperience(UUID studentUserId, UUID experienceId) {
        StudentExperience exp = experienceRepository.findByIdAndStudentProfileUserId(experienceId, studentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Experience not found."));
        experienceRepository.delete(exp);
    }

    @Transactional
    public AlumniProfileDto updateAlumniProfile(UUID alumniUserId, UpdateAlumniProfileRequest request) {
        AlumniProfile profile = alumniProfileRepository.findWithUserAndBranchByUserId(alumniUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Alumni profile not found."));

        Branch branch = requireBranch(request.branchCode());

        profile.getUser().setFullName(request.fullName().trim());
        String nextAvatarUrl = trimToNull(request.avatarUrl());
        String oldAvatarPath = profile.getUser().getAvatarStoragePath();
        boolean clearedUploadedAvatar = oldAvatarPath != null
                && !Objects.equals(nextAvatarUrl, profile.getUser().getAvatarUrl());
        profile.getUser().setAvatarUrl(nextAvatarUrl);
        if (clearedUploadedAvatar) {
            profile.getUser().setAvatarStoragePath(null);
        }

        profile.setUsn(StringUtils.hasText(request.usn()) ? request.usn().trim().toUpperCase() : null);
        profile.setBranch(branch);
        profile.setGraduationYear(request.graduationYear());
        profile.setCompany(request.company().trim());
        profile.setJobRole(request.jobRole().trim());
        profile.setLocation(trimToNull(request.location()));
        profile.setBio(trimToNull(request.bio()));
        profile.setSkills(sanitizeList(request.skills()));
        profile.setMentorshipTopics(sanitizeList(request.mentorshipTopics()));
        profile.setLinkedinUrl(trimToNull(request.linkedinUrl()));
        profile.setGithubUrl(trimToNull(request.githubUrl()));
        profile.setPortfolioUrl(trimToNull(request.portfolioUrl()));

        AlumniProfileDto dto = AlumniProfileDto.from(alumniProfileRepository.save(profile));
        if (clearedUploadedAvatar) {
            storageService.deleteObjectQuietly(false, oldAvatarPath);
        }
        return dto;
    }

    private Branch requireBranch(String branchCode) {
        return branchRepository.findById(branchCode.trim())
                .orElseThrow(() -> new BadRequestException("INVALID_BRANCH", "Unknown branch code: " + branchCode));
    }

    private static List<String> sanitizeList(List<String> items) {
        if (items == null) {
            return new ArrayList<>();
        }
        return items.stream()
                .filter(StringUtils::hasText)
                .map(String::trim)
                .distinct()
                .toList();
    }

    private static String trimToNull(String value) {
        return StringUtils.hasText(value) ? value.trim() : null;
    }
}
