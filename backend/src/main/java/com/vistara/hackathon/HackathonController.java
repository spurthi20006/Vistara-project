package com.vistara.hackathon;

import com.vistara.hackathon.dto.HackathonDtos;
import com.vistara.security.VistaraUserPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@Validated
@RestController
@RequestMapping("/api/v1/hackathons")
@RequiredArgsConstructor
public class HackathonController {

    private final HackathonService hackathonService;

    @GetMapping
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<List<HackathonDtos.HackathonResponse>> listHackathons() {
        return ResponseEntity.ok(hackathonService.listHackathons());
    }

    @GetMapping("/applications")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<Page<HackathonDtos.ApplicationResponse>> listApplications(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size
    ) {
        return ResponseEntity.ok(hackathonService.listApplications(
                principal.appUserId(), page, size
        ));
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<HackathonDtos.HackathonResponse> getHackathon(@PathVariable UUID id) {
        return ResponseEntity.ok(hackathonService.getHackathon(id));
    }

    @PostMapping("/applications")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<HackathonDtos.ApplicationResponse> createApplication(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody HackathonDtos.CreateApplicationRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(hackathonService.createApplication(principal.appUserId(), request));
    }

    @PatchMapping("/applications/{id}/status")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<HackathonDtos.ApplicationResponse> updateApplicationStatus(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody HackathonDtos.UpdateApplicationStatusRequest request
    ) {
        return ResponseEntity.ok(hackathonService.updateApplicationStatus(
                id, principal.appUserId(), request.status()
        ));
    }

    @DeleteMapping("/applications/{id}")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<Void> deleteApplication(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        hackathonService.deleteApplication(id, principal.appUserId());
        return ResponseEntity.noContent().build();
    }
}
