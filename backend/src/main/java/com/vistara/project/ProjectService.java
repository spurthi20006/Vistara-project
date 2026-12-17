package com.vistara.project;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.notification.NotificationService;
import com.vistara.notification.NotificationType;
import com.vistara.profile.AlumniProfile;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.project.dto.ProjectDtos;
import com.vistara.security.VistaraUserPrincipal;
import com.vistara.storage.StorageService;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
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

import java.net.URI;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Manages Student & Alumni showcase projects, repository/deployment link validation,
 * project likes, and Alumni mentorship/guidance/funding attribution.
 */
@Service
@RequiredArgsConstructor
public class ProjectService {

    private final ProjectRepository projectRepository;
    private final ProjectAlumniSupportRepository supportRepository;
    private final ProjectLikeRepository likeRepository;
    private final ProjectScreenshotRepository screenshotRepository;
    private final AppUserRepository appUserRepository;
    private final AlumniProfileRepository alumniProfileRepository;
    private final NotificationService notificationService;
    private final StorageService storageService;

    @Transactional(readOnly = true)
    public Page<ProjectDtos.ProjectResponse> listProjects(
            UUID viewerUserId,
            String domain,
            String tech,
            String search,
            UUID ownerId,
            int page,
            int size
    ) {
        Pageable pageable = PageRequest.of(
                Math.max(page, 0),
                size <= 0 ? 20 : Math.min(size, 100),
                Sort.by(Sort.Direction.DESC, "updatedAt").and(Sort.by(Sort.Direction.DESC, "createdAt"))
        );

        Specification<Project> spec = (root, query, cb) -> {
            if (query != null && query.getResultType() != Long.class && query.getResultType() != long.class) {
                root.fetch("ownerUser", JoinType.INNER);
            }
            Join<Project, AppUser> ownerJoin = root.join("ownerUser", JoinType.INNER);
            List<Predicate> predicates = new ArrayList<>();
            predicates.add(cb.isNull(ownerJoin.get("deletedAt")));
            predicates.add(cb.equal(ownerJoin.get("accountStatus"), AccountStatus.ACTIVE));

            if (ownerId != null) {
                predicates.add(cb.equal(ownerJoin.get("id"), ownerId));
            }
            if (StringUtils.hasText(domain) && !"All".equalsIgnoreCase(domain.trim())) {
                predicates.add(cb.equal(cb.lower(root.get("domain")), domain.trim().toLowerCase()));
            }
            if (StringUtils.hasText(tech)) {
                String techPattern = "%" + tech.trim().toLowerCase() + "%";
                Expression<String> techText = cb.function("array_to_string", String.class, root.get("techStack"), cb.literal(" "));
                predicates.add(cb.like(cb.lower(cb.coalesce(techText, "")), techPattern));
            }
            if (StringUtils.hasText(search)) {
                String pattern = "%" + search.trim().toLowerCase() + "%";
                Expression<String> techText = cb.function("array_to_string", String.class, root.get("techStack"), cb.literal(" "));
                Expression<String> teamText = cb.function("array_to_string", String.class, root.get("teamMembers"), cb.literal(" "));
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("title")), pattern),
                        cb.like(cb.lower(root.get("domain")), pattern),
                        cb.like(cb.lower(root.get("summary")), pattern),
                        cb.like(cb.lower(root.get("description")), pattern),
                        cb.like(cb.lower(ownerJoin.get("fullName")), pattern),
                        cb.like(cb.lower(cb.coalesce(techText, "")), pattern),
                        cb.like(cb.lower(cb.coalesce(teamText, "")), pattern)
                ));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Page<Project> projectPage = projectRepository.findAll(spec, pageable);
        List<Project> items = projectPage.getContent();
        if (items.isEmpty()) {
            return projectPage.map(p -> toResponse(p, viewerUserId, List.of(), List.of(), 0L, false));
        }

        List<UUID> projectIds = items.stream().map(Project::getId).toList();
        Map<UUID, List<ProjectAlumniSupport>> supportsByProject = supportRepository
                .findAllByProjectIdInOrderByJoinedAtAsc(projectIds)
                .stream()
                .collect(Collectors.groupingBy(s -> s.getProject().getId()));
        Map<UUID, List<ProjectScreenshot>> screenshotsByProject = screenshotRepository
                .findAllByProjectIdInOrderByDisplayOrderAscCreatedAtAsc(projectIds)
                .stream()
                .collect(Collectors.groupingBy(s -> s.getProject().getId()));

        List<ProjectLike> likes = likeRepository.findAllByIdProjectIdIn(projectIds);
        Map<UUID, Long> likeCounts = likes.stream()
                .collect(Collectors.groupingBy(l -> l.getId().getProjectId(), Collectors.counting()));
        Set<UUID> likedByViewer = likes.stream()
                .filter(l -> l.getId().getUserId().equals(viewerUserId))
                .map(l -> l.getId().getProjectId())
                .collect(Collectors.toSet());

        return projectPage.map(p -> toResponse(
                p,
                viewerUserId,
                supportsByProject.getOrDefault(p.getId(), List.of()),
                screenshotsByProject.getOrDefault(p.getId(), List.of()),
                likeCounts.getOrDefault(p.getId(), 0L),
                likedByViewer.contains(p.getId())
        ));
    }

    @Transactional(readOnly = true)
    public List<String> listDomains() {
        return projectRepository.findDistinctActiveDomains();
    }

    @Transactional(readOnly = true)
    public ProjectDtos.ProjectResponse getProjectById(UUID projectId, UUID viewerUserId) {
        Project project = requireActiveProject(projectId);
        return loadProjectResponse(project, viewerUserId);
    }

    @Transactional
    public ProjectDtos.ProjectResponse createProject(UUID ownerUserId, ProjectDtos.CreateProjectRequest req) {
        AppUser owner = requireEligibleActor(ownerUserId);

        List<String> techStack = sanitizeRequiredList(req.techStack(), "List at least one technology.");
        List<String> teamMembers = buildTeamMembers(owner.getFullName(), req.teamMembers());
        String githubUrl = validateRequiredHttpUrl(req.githubUrl(), "GitHub URL");
        String deploymentUrl = validateRequiredHttpUrl(req.deploymentUrl(), "Deployment URL");
        VistaraUserPrincipal ownerPrincipal = principalFromUser(owner);
        String thumbStoragePath = validateOptionalOwnedStoragePath(req.thumbnailStoragePath(), ownerPrincipal);
        String videoStoragePath = validateOptionalOwnedStoragePath(req.videoStoragePath(), ownerPrincipal);
        String thumbnailUrl = thumbStoragePath != null
                ? storageService.buildPublicUrl(thumbStoragePath)
                : validateOptionalMediaOrHttpUrl(req.thumbnailUrl(), "Thumbnail URL");
        String videoUrl = videoStoragePath != null
                ? storageService.buildPublicUrl(videoStoragePath)
                : validateOptionalMediaOrHttpUrl(req.videoUrl(), "Demo video URL");

        Project project = new Project();
        project.setOwnerUser(owner);
        project.setTitle(req.title().trim());
        project.setDomain(req.domain().trim());
        project.setSummary(req.summary().trim());
        project.setDescription(req.description().trim());
        project.setTechStack(techStack);
        project.setTeamMembers(teamMembers);
        project.setGithubUrl(githubUrl);
        project.setDeploymentUrl(deploymentUrl);
        project.setThumbnailUrl(thumbnailUrl);
        project.setThumbnailStoragePath(thumbStoragePath);
        project.setVideoUrl(videoUrl);
        project.setVideoStoragePath(videoStoragePath);

        Project saved = projectRepository.save(project);

        List<ProjectScreenshot> savedScreenshots = saveScreenshots(saved, req.screenshots(), ownerPrincipal);

        List<ProjectAlumniSupport> savedSupports = List.of();
        if (owner.getRole() == UserRole.STUDENT && req.alumniSupports() != null && !req.alumniSupports().isEmpty()) {
            savedSupports = saveOwnerCreditedSupports(saved, owner, req.alumniSupports(), Set.of());
        }

        return toResponse(saved, ownerUserId, savedSupports, savedScreenshots, 0L, false);
    }

    @Transactional
    public ProjectDtos.ProjectResponse updateProject(UUID projectId, UUID actorUserId, ProjectDtos.UpdateProjectRequest req) {
        AppUser actor = requireEligibleActor(actorUserId);
        Project project = requireActiveProject(projectId);

        if (!project.getOwnerUser().getId().equals(actor.getId())) {
            throw new ForbiddenException("Only the project creator can edit this project.");
        }

        VistaraUserPrincipal actorPrincipal = principalFromUser(actor);
        String oldThumbPath = project.getThumbnailStoragePath();
        String oldVideoPath = project.getVideoStoragePath();

        List<String> techStack = sanitizeRequiredList(req.techStack(), "List at least one technology.");
        List<String> teamMembers = req.teamMembers() != null
                ? buildTeamMembers(actor.getFullName(), req.teamMembers())
                : ensureOwnerInTeam(actor.getFullName(), project.getTeamMembers());
        String githubUrl = validateRequiredHttpUrl(req.githubUrl(), "GitHub URL");
        String deploymentUrl = validateRequiredHttpUrl(req.deploymentUrl(), "Deployment URL");
        String nextThumbPath = validateOptionalOwnedStoragePath(req.thumbnailStoragePath(), actorPrincipal);
        String nextVideoPath = validateOptionalOwnedStoragePath(req.videoStoragePath(), actorPrincipal);
        String thumbnailUrl = nextThumbPath != null
                ? storageService.buildPublicUrl(nextThumbPath)
                : validateOptionalMediaOrHttpUrl(req.thumbnailUrl(), "Thumbnail URL");
        String videoUrl = nextVideoPath != null
                ? storageService.buildPublicUrl(nextVideoPath)
                : validateOptionalMediaOrHttpUrl(req.videoUrl(), "Demo video URL");

        project.setTitle(req.title().trim());
        project.setDomain(req.domain().trim());
        project.setSummary(req.summary().trim());
        project.setDescription(req.description().trim());
        project.setTechStack(techStack);
        project.setTeamMembers(teamMembers);
        project.setGithubUrl(githubUrl);
        project.setDeploymentUrl(deploymentUrl);
        project.setThumbnailUrl(thumbnailUrl);
        project.setThumbnailStoragePath(nextThumbPath);
        project.setVideoUrl(videoUrl);
        project.setVideoStoragePath(nextVideoPath);

        Project saved = projectRepository.save(project);

        List<String> removedPaths = new ArrayList<>();
        if (oldThumbPath != null && !oldThumbPath.equals(nextThumbPath)) {
            removedPaths.add(oldThumbPath);
        }
        if (oldVideoPath != null && !oldVideoPath.equals(nextVideoPath)) {
            removedPaths.add(oldVideoPath);
        }

        if (req.screenshots() != null) {
            List<ProjectScreenshot> existingShots = screenshotRepository.findAllByProjectIdOrderByDisplayOrderAscCreatedAtAsc(projectId);
            Set<String> keptPaths = req.screenshots().stream()
                    .map(ProjectDtos.ScreenshotInput::storagePath)
                    .filter(StringUtils::hasText)
                    .map(String::trim)
                    .collect(Collectors.toSet());
            for (ProjectScreenshot oldShot : existingShots) {
                if (oldShot.getStoragePath() != null && !keptPaths.contains(oldShot.getStoragePath())) {
                    removedPaths.add(oldShot.getStoragePath());
                }
            }
            screenshotRepository.deleteAllByProjectId(projectId);
            screenshotRepository.flush();
            saveScreenshots(saved, req.screenshots(), actorPrincipal);
        }

        if (actor.getRole() == UserRole.STUDENT && req.alumniSupports() != null) {
            List<ProjectAlumniSupport> existing = supportRepository.findAllByProjectIdOrderByJoinedAtAsc(projectId);
            Set<UUID> previouslyNotifiedIds = existing.stream()
                    .map(ProjectAlumniSupport::getAlumniUser)
                    .filter(u -> u != null)
                    .map(AppUser::getId)
                    .collect(Collectors.toSet());
            supportRepository.deleteAllByProjectId(projectId);
            supportRepository.flush();
            if (!req.alumniSupports().isEmpty()) {
                saveOwnerCreditedSupports(saved, actor, req.alumniSupports(), previouslyNotifiedIds);
            }
        }

        for (String removedPath : removedPaths) {
            storageService.deleteObjectQuietly(false, removedPath);
        }

        return loadProjectResponse(saved, actorUserId);
    }

    @Transactional
    public void deleteProject(UUID projectId, UUID actorUserId) {
        requireEligibleActor(actorUserId);
        Project project = requireActiveProject(projectId);

        if (!project.getOwnerUser().getId().equals(actorUserId)) {
            throw new ForbiddenException("Only the project creator can delete this project.");
        }
        List<String> pathsToDelete = new ArrayList<>();
        if (StringUtils.hasText(project.getThumbnailStoragePath())) {
            pathsToDelete.add(project.getThumbnailStoragePath());
        }
        if (StringUtils.hasText(project.getVideoStoragePath())) {
            pathsToDelete.add(project.getVideoStoragePath());
        }
        for (ProjectScreenshot shot : screenshotRepository.findAllByProjectIdOrderByDisplayOrderAscCreatedAtAsc(projectId)) {
            if (StringUtils.hasText(shot.getStoragePath())) {
                pathsToDelete.add(shot.getStoragePath());
            }
        }
        projectRepository.delete(project);
        for (String path : pathsToDelete) {
            storageService.deleteObjectQuietly(false, path);
        }
    }

    @Transactional
    public ProjectDtos.ProjectLikeResponse toggleLike(UUID projectId, UUID actorUserId) {
        AppUser actor = requireEligibleActor(actorUserId);
        Project project = requireActiveProject(projectId);

        ProjectLike.ProjectLikeId likeId = new ProjectLike.ProjectLikeId(projectId, actorUserId);
        boolean liked;
        if (likeRepository.existsById(likeId)) {
            likeRepository.deleteById(likeId);
            liked = false;
        } else {
            likeRepository.save(new ProjectLike(projectId, actorUserId));
            liked = true;
            String targetUrl = "/projects/" + project.getId();
            if (!project.getOwnerUser().getId().equals(actorUserId)
                    && !notificationService.existsForRecipientAndActorAndTarget(
                            project.getOwnerUser().getId(),
                            List.of(NotificationType.ENGAGEMENT.name(), "engagement"),
                            actorUserId,
                            targetUrl
                    )) {
                notificationService.notifyUser(
                        project.getOwnerUser().getId(),
                        NotificationType.ENGAGEMENT.name(),
                        truncateTitle("New like on \"" + project.getTitle() + "\""),
                        actor.getFullName() + " liked your project.",
                        actorUserId,
                        null,
                        targetUrl
                );
            }
        }
        long count = likeRepository.countByIdProjectId(projectId);
        return new ProjectDtos.ProjectLikeResponse(projectId, liked, count);
    }

    @Transactional
    public ProjectDtos.ProjectResponse upsertAlumniSupport(
            UUID projectId,
            UUID alumniUserId,
            ProjectDtos.AlumniSupportUpsertRequest req
    ) {
        AppUser alumni = requireEligibleActor(alumniUserId);
        if (alumni.getRole() != UserRole.ALUMNI) {
            throw new ForbiddenException("Only Alumni accounts can join a project as mentor, guide, or funder.");
        }

        Project project = requireActiveProject(projectId);
        if (project.getOwnerUser().getId().equals(alumniUserId)) {
            throw new ForbiddenException("Project owners cannot add alumni support to their own project.");
        }

        AlumniProfile alumniProfile = alumniProfileRepository.findWithUserAndBranchByUserId(alumniUserId).orElse(null);
        Optional<ProjectAlumniSupport> existingOpt = supportRepository.findByProjectIdAndAlumniUserId(projectId, alumniUserId);
        boolean isNewSupport = existingOpt.isEmpty();

        ProjectAlumniSupport support = existingOpt.orElseGet(ProjectAlumniSupport::new);
        support.setProject(project);
        support.setAlumniUser(alumni);
        support.setAlumniName(alumni.getFullName());
        support.setCompany(alumniProfile != null ? alumniProfile.getCompany() : null);
        support.setJobRole(alumniProfile != null ? alumniProfile.getJobRole() : null);
        support.setSupportRole(req.supportRole());
        supportRepository.save(support);

        if (isNewSupport) {
            notificationService.notifyUser(
                    project.getOwnerUser().getId(),
                    NotificationType.PROJECT_INTERACTION.name(),
                    truncateTitle(req.supportRole().getLabel() + " " + alumni.getFullName()),
                    alumni.getFullName() + " joined your project \"" + project.getTitle() + "\" (" + req.supportRole().getLabel() + ").",
                    alumniUserId,
                    null,
                    "/projects/" + project.getId()
            );
        }

        return loadProjectResponse(project, alumniUserId);
    }

    @Transactional
    public void removeAlumniSupport(UUID projectId, UUID alumniUserId) {
        AppUser alumni = requireEligibleActor(alumniUserId);
        if (alumni.getRole() != UserRole.ALUMNI) {
            throw new ForbiddenException("Only Alumni accounts can manage alumni support entries.");
        }

        requireActiveProject(projectId);
        ProjectAlumniSupport support = supportRepository.findByProjectIdAndAlumniUserId(projectId, alumniUserId)
                .orElseThrow(() -> new ResourceNotFoundException("You are not currently listed as supporting this project."));
        supportRepository.delete(support);
    }

    private List<ProjectAlumniSupport> saveOwnerCreditedSupports(
            Project project,
            AppUser owner,
            List<ProjectDtos.AlumniSupportCreditRequest> credits,
            Set<UUID> skipNotificationIds
    ) {
        Map<String, ProjectAlumniSupport> deduped = new LinkedHashMap<>();
        List<UUID> notifyAlumniIds = new ArrayList<>();

        for (ProjectDtos.AlumniSupportCreditRequest credit : credits) {
            AppUser matchedAlumni = null;
            AlumniProfile alumniProfile = null;
            String alumniName;

            if (credit.alumniUserId() != null) {
                if (credit.alumniUserId().equals(owner.getId())) {
                    continue;
                }
                matchedAlumni = appUserRepository.findById(credit.alumniUserId())
                        .filter(u -> u.isActiveAndNotDeleted() && u.getRole() == UserRole.ALUMNI)
                        .orElseThrow(() -> new BadRequestException("Referenced alumni supporter was not found."));
                alumniProfile = alumniProfileRepository.findWithUserAndBranchByUserId(matchedAlumni.getId()).orElse(null);
                alumniName = matchedAlumni.getFullName();
            } else {
                if (!StringUtils.hasText(credit.alumniName())) {
                    continue;
                }
                alumniName = credit.alumniName().trim();
            }

            String dedupeKey = matchedAlumni != null
                    ? "uid:" + matchedAlumni.getId()
                    : "name:" + alumniName.toLowerCase() + ":" + credit.supportRole().name();

            ProjectAlumniSupport entity = new ProjectAlumniSupport();
            entity.setProject(project);
            entity.setAlumniUser(matchedAlumni);
            entity.setAlumniName(alumniName);
            entity.setCompany(alumniProfile != null ? alumniProfile.getCompany() : null);
            entity.setJobRole(alumniProfile != null ? alumniProfile.getJobRole() : null);
            entity.setSupportRole(credit.supportRole());
            deduped.put(dedupeKey, entity);

            if (matchedAlumni != null && !skipNotificationIds.contains(matchedAlumni.getId())) {
                notifyAlumniIds.add(matchedAlumni.getId());
            }
        }

        if (deduped.isEmpty()) {
            return List.of();
        }
        List<ProjectAlumniSupport> saved = supportRepository.saveAll(new ArrayList<>(deduped.values()));

        Set<UUID> uniqueNotifyIds = new LinkedHashSet<>(notifyAlumniIds);
        if (uniqueNotifyIds.size() == 1) {
            notificationService.notifyUser(
                    uniqueNotifyIds.iterator().next(),
                    NotificationType.PROJECT_INTERACTION.name(),
                    truncateTitle("Credited on \"" + project.getTitle() + "\""),
                    owner.getFullName() + " published \"" + project.getTitle() + "\" with your alumni support attribution.",
                    owner.getId(),
                    null,
                    "/projects/" + project.getId()
            );
        } else if (!uniqueNotifyIds.isEmpty()) {
            notificationService.notifyUsersBatch(
                    uniqueNotifyIds,
                    NotificationType.PROJECT_INTERACTION.name(),
                    truncateTitle("Credited on \"" + project.getTitle() + "\""),
                    owner.getFullName() + " published \"" + project.getTitle() + "\" with your alumni support attribution.",
                    owner.getId(),
                    null,
                    "/projects/" + project.getId()
            );
        }
        return saved;
    }

    private static String truncateTitle(String value) {
        if (value == null || value.length() <= 180) {
            return value;
        }
        return value.substring(0, 177) + "...";
    }

    private ProjectDtos.ProjectResponse loadProjectResponse(Project project, UUID viewerUserId) {
        List<ProjectAlumniSupport> supports = supportRepository.findAllByProjectIdOrderByJoinedAtAsc(project.getId());
        List<ProjectScreenshot> screenshots = screenshotRepository.findAllByProjectIdOrderByDisplayOrderAscCreatedAtAsc(project.getId());
        long likeCount = likeRepository.countByIdProjectId(project.getId());
        boolean likedByViewer = viewerUserId != null
                && likeRepository.existsByIdProjectIdAndIdUserId(project.getId(), viewerUserId);
        return toResponse(project, viewerUserId, supports, screenshots, likeCount, likedByViewer);
    }

    private List<ProjectScreenshot> saveScreenshots(
            Project project,
            List<ProjectDtos.ScreenshotInput> inputs,
            VistaraUserPrincipal actor
    ) {
        if (inputs == null || inputs.isEmpty()) {
            return List.of();
        }
        List<ProjectScreenshot> entities = new ArrayList<>();
        int idx = 0;
        for (ProjectDtos.ScreenshotInput input : inputs) {
            if (input == null || !StringUtils.hasText(input.storagePath())) {
                continue;
            }
            String validatedPath = StorageService.validateOwnedStoragePath(input.storagePath(), actor);
            ProjectScreenshot shot = new ProjectScreenshot();
            shot.setProject(project);
            shot.setStoragePath(validatedPath);
            shot.setUrl(storageService.buildPublicUrl(validatedPath));
            shot.setFileName(StringUtils.hasText(input.fileName()) ? input.fileName().trim() : null);
            shot.setMimeType(StringUtils.hasText(input.mimeType()) ? input.mimeType().trim() : null);
            shot.setSizeBytes(input.sizeBytes());
            shot.setDisplayOrder(idx++);
            entities.add(shot);
        }
        if (entities.isEmpty()) {
            return List.of();
        }
        return screenshotRepository.saveAll(entities);
    }

    private String validateOptionalOwnedStoragePath(String rawPath, VistaraUserPrincipal actor) {
        if (!StringUtils.hasText(rawPath)) {
            return null;
        }
        return StorageService.validateOwnedStoragePath(rawPath, actor);
    }

    private static VistaraUserPrincipal principalFromUser(AppUser user) {
        return new VistaraUserPrincipal(user.getId(), user.getSupabaseUserId(), user.getEmail(), user.getRole(), user.getAccountStatus());
    }

    private ProjectDtos.ProjectResponse toResponse(
            Project project,
            UUID viewerUserId,
            List<ProjectAlumniSupport> supports,
            List<ProjectScreenshot> screenshots,
            long likesCount,
            boolean likedByViewer
    ) {
        AppUser owner = project.getOwnerUser();
        return new ProjectDtos.ProjectResponse(
                project.getId(),
                owner.getId(),
                owner.getFullName(),
                owner.getRole(),
                owner.getAvatarUrl(),
                project.getTitle(),
                project.getDomain(),
                project.getThumbnailUrl(),
                project.getVideoUrl(),
                screenshots.stream().map(ProjectDtos.ScreenshotDto::from).toList(),
                project.getSummary(),
                project.getDescription(),
                project.getTechStack() != null ? List.copyOf(project.getTechStack()) : List.of(),
                project.getTeamMembers() != null ? List.copyOf(project.getTeamMembers()) : List.of(),
                project.getGithubUrl(),
                project.getDeploymentUrl(),
                likesCount,
                likedByViewer,
                viewerUserId != null && owner.getId().equals(viewerUserId),
                supports.stream().map(ProjectDtos.AlumniSupportDto::from).toList(),
                project.getCreatedAt(),
                project.getUpdatedAt()
        );
    }

    private AppUser requireEligibleActor(UUID userId) {
        AppUser user = appUserRepository.findById(userId)
                .filter(AppUser::isActiveAndNotDeleted)
                .orElseThrow(() -> new ResourceNotFoundException("User account not found."));
        if (user.getRole() != UserRole.STUDENT && user.getRole() != UserRole.ALUMNI) {
            throw new ForbiddenException("Only Student and Alumni accounts can access projects.");
        }
        return user;
    }

    private Project requireActiveProject(UUID projectId) {
        return projectRepository.findWithOwnerById(projectId)
                .filter(p -> p.getOwnerUser().isActiveAndNotDeleted())
                .orElseThrow(() -> new ResourceNotFoundException("Project not found."));
    }

    private static List<String> sanitizeRequiredList(List<String> raw, String errorMessage) {
        if (raw == null) {
            throw new BadRequestException(errorMessage);
        }
        Set<String> cleaned = new LinkedHashSet<>();
        for (String item : raw) {
            if (StringUtils.hasText(item)) {
                cleaned.add(item.trim());
            }
        }
        if (cleaned.isEmpty()) {
            throw new BadRequestException(errorMessage);
        }
        return new ArrayList<>(cleaned);
    }

    private static List<String> buildTeamMembers(String ownerName, List<String> extraMembers) {
        Set<String> members = new LinkedHashSet<>();
        if (StringUtils.hasText(ownerName)) {
            members.add(ownerName.trim());
        }
        if (extraMembers != null) {
            for (String m : extraMembers) {
                if (StringUtils.hasText(m)) {
                    members.add(m.trim());
                }
            }
        }
        return new ArrayList<>(members);
    }

    private static List<String> ensureOwnerInTeam(String ownerName, List<String> existing) {
        return buildTeamMembers(ownerName, existing);
    }

    private static String validateRequiredHttpUrl(String raw, String fieldLabel) {
        if (!StringUtils.hasText(raw)) {
            throw new BadRequestException(fieldLabel + " is required.");
        }
        String trimmed = raw.trim();
        try {
            URI uri = URI.create(trimmed);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme))) {
                throw new BadRequestException(fieldLabel + " must start with https:// or http://.");
            }
            if (!StringUtils.hasText(host) || (!host.contains(".") && !"localhost".equalsIgnoreCase(host))) {
                throw new BadRequestException("Enter a valid " + fieldLabel + " with a valid hostname.");
            }
            return trimmed;
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Enter a valid " + fieldLabel + ".");
        }
    }

    private static String validateOptionalMediaOrHttpUrl(String raw, String fieldLabel) {
        if (!StringUtils.hasText(raw)) {
            return null;
        }
        String trimmed = raw.trim();
        if (trimmed.startsWith("/images/") && !trimmed.contains("..")) {
            return trimmed;
        }
        return validateRequiredHttpUrl(trimmed, fieldLabel);
    }
}
