package com.vistara.auth;

import com.vistara.auth.dto.AlumniRegisterRequest;
import com.vistara.auth.dto.StudentRegisterRequest;
import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ConflictException;
import com.vistara.meta.Branch;
import com.vistara.meta.BranchRepository;
import com.vistara.profile.AlumniProfile;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.profile.AlumniVerificationStatus;
import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.profile.StudentVerificationStatus;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserQueryService;
import com.vistara.user.UserRole;
import com.vistara.user.dto.CurrentUserResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.UUID;

/**
 * Provisions Vistara Student and Alumni accounts linked to authenticated Supabase Auth identities.
 * Public registration is strictly limited to {@link UserRole#STUDENT} and {@link UserRole#ALUMNI}.
 */
@Service
@RequiredArgsConstructor
public class RegistrationService {

    private final AppUserRepository appUserRepository;
    private final BranchRepository branchRepository;
    private final StudentProfileRepository studentProfileRepository;
    private final AlumniProfileRepository alumniProfileRepository;
    private final UserQueryService userQueryService;

    @Transactional
    public CurrentUserResponse registerStudent(Jwt jwt, StudentRegisterRequest request) {
        UUID supabaseUserId = parseSubjectUuid(jwt);
        String email = resolveAndVerifyEmail(jwt, request.email());
        ensureAccountNotRegistered(supabaseUserId, email);

        String normalizedUsn = normalizeUsn(request.usn());
        if (normalizedUsn != null && studentProfileRepository.existsByUsnIgnoreCase(normalizedUsn)) {
            throw new ConflictException("An account with this USN already exists.");
        }

        Branch branch = requireBranch(request.branchCode());

        AppUser user = createAppUser(
                supabaseUserId,
                email,
                request.fullName(),
                UserRole.STUDENT,
                request.utmSource(),
                request.utmMedium(),
                request.utmCampaign()
        );

        StudentProfile profile = new StudentProfile();
        profile.setUser(user);
        profile.setBranch(branch);
        profile.setUsn(normalizedUsn);
        profile.setAcademicYear(request.academicYear().trim());
        profile.setGraduationYear(request.graduationYear());
        profile.setVerificationStatus(StudentVerificationStatus.UNVERIFIED);
        studentProfileRepository.save(profile);

        return userQueryService.toCurrentUserResponse(user);
    }

    @Transactional
    public CurrentUserResponse registerAlumni(Jwt jwt, AlumniRegisterRequest request) {
        UUID supabaseUserId = parseSubjectUuid(jwt);
        String email = resolveAndVerifyEmail(jwt, request.email());
        ensureAccountNotRegistered(supabaseUserId, email);

        Branch branch = requireBranch(request.branchCode());

        AppUser user = createAppUser(
                supabaseUserId,
                email,
                request.fullName(),
                UserRole.ALUMNI,
                request.utmSource(),
                request.utmMedium(),
                request.utmCampaign()
        );

        AlumniProfile profile = new AlumniProfile();
        profile.setUser(user);
        profile.setBranch(branch);
        profile.setUsn(normalizeUsn(request.usn()));
        profile.setGraduationYear(request.graduationYear());
        profile.setCompany(request.company().trim());
        profile.setJobRole(request.jobRole().trim());
        profile.setLinkedinUrl(trimToNull(request.linkedinUrl()));
        profile.setVerificationNote(trimToNull(request.verificationNote()));
        profile.setVerificationStatus(AlumniVerificationStatus.PENDING);
        alumniProfileRepository.save(profile);

        return userQueryService.toCurrentUserResponse(user);
    }

    private AppUser createAppUser(
            UUID supabaseUserId,
            String email,
            String fullName,
            UserRole role,
            String utmSource,
            String utmMedium,
            String utmCampaign
    ) {
        AppUser user = new AppUser();
        user.setSupabaseUserId(supabaseUserId);
        user.setEmail(email);
        user.setFullName(fullName.trim());
        user.setRole(role);
        user.setAccountStatus(AccountStatus.ACTIVE);
        user.setUtmSource(trimToNull(utmSource));
        user.setUtmMedium(trimToNull(utmMedium));
        user.setUtmCampaign(trimToNull(utmCampaign));
        return appUserRepository.save(user);
    }

    private void ensureAccountNotRegistered(UUID supabaseUserId, String email) {
        if (appUserRepository.existsBySupabaseUserId(supabaseUserId)) {
            throw new ConflictException("This account is already registered in Vistara.");
        }
        if (appUserRepository.existsByEmailIgnoreCase(email)) {
            throw new ConflictException("An account with this email already exists.");
        }
    }

    private Branch requireBranch(String branchCode) {
        return branchRepository.findById(branchCode.trim())
                .orElseThrow(() -> new BadRequestException("INVALID_BRANCH", "Unknown branch code: " + branchCode));
    }

    private static UUID parseSubjectUuid(Jwt jwt) {
        try {
            return UUID.fromString(jwt.getSubject());
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("INVALID_TOKEN", "Authenticated token subject is not a valid UUID.");
        }
    }

    private static String resolveAndVerifyEmail(Jwt jwt, String requestEmail) {
        String jwtEmail = jwt.getClaimAsString("email");
        if (StringUtils.hasText(jwtEmail)) {
            if (StringUtils.hasText(requestEmail) && !jwtEmail.equalsIgnoreCase(requestEmail.trim())) {
                throw new BadRequestException("EMAIL_MISMATCH", "Email does not match the authenticated Supabase account.");
            }
            return jwtEmail.trim().toLowerCase();
        }
        if (!StringUtils.hasText(requestEmail)) {
            throw new BadRequestException("EMAIL_REQUIRED", "Email address is required.");
        }
        return requestEmail.trim().toLowerCase();
    }

    private static String normalizeUsn(String usn) {
        return StringUtils.hasText(usn) ? usn.trim().toUpperCase() : null;
    }

    private static String trimToNull(String value) {
        return StringUtils.hasText(value) ? value.trim() : null;
    }
}
