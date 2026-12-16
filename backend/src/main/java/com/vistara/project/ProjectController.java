package com.vistara.project;

import com.vistara.project.dto.ProjectDtos;
import com.vistara.security.VistaraUserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/projects")
@PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI')")
@RequiredArgsConstructor
@Tag(name = "Projects & Collaboration", description = "Student & Alumni project showcase, likes, and alumni support attribution")
public class ProjectController {

    private final ProjectService projectService;

    @GetMapping
    @Operation(summary = "List and filter showcase projects")
    public ResponseEntity<Page<ProjectDtos.ProjectResponse>> listProjects(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestParam(required = false) String domain,
            @RequestParam(required = false) String tech,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) UUID ownerId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(projectService.listProjects(
                principal.appUserId(), domain, tech, search, ownerId, page, size
        ));
    }

    @GetMapping("/domains")
    @Operation(summary = "List distinct active project domains")
    public ResponseEntity<List<String>> listDomains() {
        return ResponseEntity.ok(projectService.listDomains());
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get project detail by ID")
    public ResponseEntity<ProjectDtos.ProjectResponse> getProjectById(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(projectService.getProjectById(id, principal.appUserId()));
    }

    @PostMapping
    @Operation(summary = "Create a new showcase project")
    public ResponseEntity<ProjectDtos.ProjectResponse> createProject(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody ProjectDtos.CreateProjectRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(projectService.createProject(principal.appUserId(), request));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Update an existing showcase project (owner only)")
    public ResponseEntity<ProjectDtos.ProjectResponse> updateProject(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody ProjectDtos.UpdateProjectRequest request
    ) {
        return ResponseEntity.ok(projectService.updateProject(id, principal.appUserId(), request));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete a showcase project (owner only)")
    public ResponseEntity<Void> deleteProject(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        projectService.deleteProject(id, principal.appUserId());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/like")
    @Operation(summary = "Toggle like on a showcase project")
    public ResponseEntity<ProjectDtos.ProjectLikeResponse> toggleLike(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(projectService.toggleLike(id, principal.appUserId()));
    }

    @PutMapping("/{id}/alumni-support")
    @PreAuthorize("hasRole('ALUMNI')")
    @Operation(summary = "Join or update alumni mentorship/guidance/funding role on a non-owned project")
    public ResponseEntity<ProjectDtos.ProjectResponse> upsertAlumniSupport(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody ProjectDtos.AlumniSupportUpsertRequest request
    ) {
        return ResponseEntity.ok(projectService.upsertAlumniSupport(id, principal.appUserId(), request));
    }

    @DeleteMapping("/{id}/alumni-support")
    @PreAuthorize("hasRole('ALUMNI')")
    @Operation(summary = "Remove alumni support attribution from a project")
    public ResponseEntity<Void> removeAlumniSupport(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        projectService.removeAlumniSupport(id, principal.appUserId());
        return ResponseEntity.noContent().build();
    }
}
