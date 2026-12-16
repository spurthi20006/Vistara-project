package com.vistara.hackathon;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.connection.UserConnectionRepository;
import com.vistara.hackathon.dto.HackathonDtos;
import com.vistara.meta.Branch;
import com.vistara.meta.BranchRepository;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class HackathonService {

    private final HackathonRepository hackathonRepository;
    private final HackathonApplicationRepository applicationRepository;
    private final AppUserRepository appUserRepository;
    private final BranchRepository branchRepository;
    private final StudentProfileRepository studentProfileRepository;
    private final AlumniProfileRepository alumniProfileRepository;
    private final UserConnectionRepository userConnectionRepository;

    @Transactional(readOnly = true)
    public List<HackathonDtos.HackathonResponse> listHackathons() {
        return hackathonRepository.findAllByStatusOrderByCreatedAtDesc(HackathonStatus.PUBLISHED)
                .stream()
                .map(HackathonDtos.HackathonResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public HackathonDtos.HackathonResponse getHackathon(UUID hackathonId) {
        Hackathon hackathon = hackathonRepository
                .findByIdAndStatus(hackathonId, HackathonStatus.PUBLISHED)
                .orElseThrow(() -> new ResourceNotFoundException("Hackathon not found."));
        return HackathonDtos.HackathonResponse.from(hackathon);
    }

    @Transactional(readOnly = true)
    public Page<HackathonDtos.ApplicationResponse> listApplications(UUID viewerUserId, int page, int size) {
        AppUser viewer = requireActiveUser(viewerUserId);
        Pageable pageable = PageRequest.of(page, size);
        List<HackathonApplication> visible = applicationRepository.findAllByOrderBySubmittedAtDesc()
                .stream()
                .filter(application -> application.getSubmittedByUser().isActiveAndNotDeleted())
                .filter(application -> canViewApplication(application, viewer))
                .toList();
        int start = (int) Math.min(pageable.getOffset(), visible.size());
        int end = Math.min(start + pageable.getPageSize(), visible.size());
        List<HackathonDtos.ApplicationResponse> content = visible.subList(start, end)
                .stream()
                .map(HackathonDtos.ApplicationResponse::from)
                .toList();
        return new PageImpl<>(content, pageable, visible.size());
    }

    @Transactional
    public HackathonDtos.ApplicationResponse createApplication(
            UUID actorUserId,
            HackathonDtos.CreateApplicationRequest request
    ) {
        AppUser actor = requireActiveUser(actorUserId);
        if (actor.getRole() != UserRole.STUDENT) {
            throw new ForbiddenException("Only Student users can submit Hackathon applications.");
        }

        Hackathon hackathon = null;
        String title = request.hackathonTitle().trim();
        if (request.hackathonId() != null) {
            hackathon = hackathonRepository
                    .findByIdAndStatus(request.hackathonId(), HackathonStatus.PUBLISHED)
                    .orElseThrow(() -> new ResourceNotFoundException("Hackathon not found."));
            title = hackathon.getTitle();
        }

        HackathonVisibility visibility = request.visibility();
        List<String> targetDepartments = visibility == HackathonVisibility.DEPARTMENT
                ? normalizeTargetDepartments(request.targetDepartments())
                : List.of();
        if (visibility == HackathonVisibility.DEPARTMENT && targetDepartments.isEmpty()) {
            throw new BadRequestException("Select at least one department for department-specific visibility.");
        }

        HackathonApplication application = new HackathonApplication();
        application.setHackathon(hackathon);
        application.setHackathonTitle(title);
        application.setHackathonUrl(validateOptionalHttpUrl(request.hackathonUrl()));
        application.setTeamFinderDeadline(request.teamFinderDeadline());
        application.setOtherInfo(trimToNull(request.otherInfo()));
        application.setTeamName(request.teamName().trim());
        application.setLeadName(request.leadName().trim());
        application.setLeadEmail(request.leadEmail().trim());
        application.setDomain(request.domain().trim());
        application.setProjectType(request.projectType().trim());
        application.setMemberCount((short) request.memberCount());
        application.setPitch(request.pitch().trim());
        application.setVisibility(visibility);
        application.setTargetDepartments(targetDepartments);
        application.setSubmittedByUser(actor);

        return HackathonDtos.ApplicationResponse.from(applicationRepository.save(application));
    }

    @Transactional
    public HackathonDtos.ApplicationResponse updateApplicationStatus(
            UUID applicationId,
            UUID actorUserId,
            HackathonApplicationStatus nextStatus
    ) {
        throw new ForbiddenException("Legacy Hackathon application moderation is disabled.");
    }

    @Transactional
    public void deleteApplication(UUID applicationId, UUID actorUserId) {
        AppUser actor = requireActiveUser(actorUserId);
        if (actor.getRole() != UserRole.STUDENT) {
            throw new ForbiddenException("Only the team application owner can delete this application.");
        }
        HackathonApplication application = applicationRepository.findById(applicationId)
                .orElseThrow(() -> new ResourceNotFoundException("Hackathon application not found."));
        if (!application.getSubmittedByUser().getId().equals(actor.getId())) {
            throw new ForbiddenException("Only the team application owner can delete this application.");
        }
        applicationRepository.delete(application);
    }

    private AppUser requireActiveUser(UUID userId) {
        AppUser user = appUserRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found."));
        if (user.getAccountStatus() != AccountStatus.ACTIVE || user.getDeletedAt() != null) {
            throw new ForbiddenException("This account cannot access hackathon applications.");
        }
        return user;
    }

    private boolean canViewApplication(HackathonApplication application, AppUser viewer) {
        if (viewer.getRole() == UserRole.ADMIN
                || application.getSubmittedByUser().getId().equals(viewer.getId())) {
            return true;
        }
        return switch (application.getVisibility()) {
            case PUBLIC -> true;
            case CONNECTIONS -> userConnectionRepository.areUsersConnected(
                    viewer.getId(), application.getSubmittedByUser().getId()
            );
            case DEPARTMENT -> isInTargetDepartment(application, viewer);
        };
    }

    private boolean isInTargetDepartment(HackathonApplication application, AppUser viewer) {
        String branchCode = switch (viewer.getRole()) {
            case STUDENT -> studentProfileRepository.findWithUserAndBranchByUserId(viewer.getId())
                    .map(profile -> profile.getBranch().getCode())
                    .orElse(null);
            case ALUMNI -> alumniProfileRepository.findWithUserAndBranchByUserId(viewer.getId())
                    .map(profile -> profile.getBranch().getCode())
                    .orElse(null);
            default -> null;
        };
        if (branchCode == null) {
            return false;
        }
        String branchName = branchRepository.findById(branchCode)
                .map(Branch::getName)
                .orElse("");
        return application.getTargetDepartments().stream().anyMatch(target ->
                target.equalsIgnoreCase(branchCode) || target.equalsIgnoreCase(branchName)
        );
    }

    private List<String> normalizeTargetDepartments(List<String> departments) {
        if (departments == null || departments.isEmpty()) {
            return List.of();
        }
        Map<String, Branch> branchesByCodeOrName = new LinkedHashMap<>();
        for (Branch branch : branchRepository.findAll()) {
            branchesByCodeOrName.put(branch.getCode().toLowerCase(Locale.ROOT), branch);
            branchesByCodeOrName.put(branch.getName().toLowerCase(Locale.ROOT), branch);
        }
        Map<String, String> normalized = new LinkedHashMap<>();
        for (String value : departments) {
            if (!StringUtils.hasText(value)) {
                continue;
            }
            Branch branch = branchesByCodeOrName.get(value.trim().toLowerCase(Locale.ROOT));
            if (branch == null) {
                throw new BadRequestException("One or more selected departments are not recognized.");
            }
            normalized.putIfAbsent(branch.getCode(), branch.getName());
        }
        return new ArrayList<>(normalized.values());
    }

    private String validateOptionalHttpUrl(String value) {
        String trimmed = trimToNull(value);
        if (trimmed == null) {
            return null;
        }
        try {
            URI uri = new URI(trimmed);
            if (!("http".equalsIgnoreCase(uri.getScheme()) || "https".equalsIgnoreCase(uri.getScheme()))
                    || !StringUtils.hasText(uri.getHost())) {
                throw new BadRequestException("Hackathon URL must be a valid HTTP or HTTPS URL.");
            }
        } catch (URISyntaxException ex) {
            throw new BadRequestException("Hackathon URL must be a valid HTTP or HTTPS URL.");
        }
        return trimmed;
    }

    private String trimToNull(String value) {
        return StringUtils.hasText(value) ? value.trim() : null;
    }
}
