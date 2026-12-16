package com.vistara.profile;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ConflictException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.meta.Branch;
import com.vistara.meta.BranchRepository;
import com.vistara.profile.dto.AlumniProfileDto;
import com.vistara.profile.dto.CreateCertificateRequest;
import com.vistara.profile.dto.CreateExperienceRequest;
import com.vistara.profile.dto.StudentCertificateDto;
import com.vistara.profile.dto.StudentExperienceDto;
import com.vistara.profile.dto.StudentProfileDto;
import com.vistara.profile.dto.UpdateAlumniProfileRequest;
import com.vistara.profile.dto.UpdateStudentProfileRequest;
import com.vistara.user.UserQueryService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.List;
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
        profile.getUser().setAvatarUrl(trimToNull(request.avatarUrl()));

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
        return userQueryService.loadStudentProfileDto(studentUserId, true);
    }

    @Transactional
    public StudentCertificateDto addCertificate(UUID studentUserId, CreateCertificateRequest request) {
        StudentProfile profile = studentProfileRepository.findById(studentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Student profile not found."));

        StudentCertificate cert = new StudentCertificate();
        cert.setStudentProfile(profile);
        cert.setTitle(request.title().trim());
        cert.setIssuer(request.issuer().trim());
        cert.setCredentialUrl(trimToNull(request.credentialUrl()));
        cert.setIssueDate(request.issueDate());

        return StudentCertificateDto.from(certificateRepository.save(cert));
    }

    @Transactional
    public void deleteCertificate(UUID studentUserId, UUID certificateId) {
        StudentCertificate cert = certificateRepository.findByIdAndStudentProfileUserId(certificateId, studentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Certificate not found."));
        certificateRepository.delete(cert);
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
        profile.getUser().setAvatarUrl(trimToNull(request.avatarUrl()));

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

        return AlumniProfileDto.from(alumniProfileRepository.save(profile));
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
