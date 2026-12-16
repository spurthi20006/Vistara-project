package com.vistara.hackathon;

import com.vistara.hackathon.dto.HackathonTeamDtos;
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
@PreAuthorize("hasRole('STUDENT')")
public class HackathonTeamController {

    private final HackathonTeamService teamService;

    @GetMapping("/teams")
    public ResponseEntity<Page<HackathonTeamDtos.TeamPostResponse>> listDiscoverable(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String skill
    ) {
        return ResponseEntity.ok(teamService.listDiscoverable(
                principal.appUserId(), page, size, search, skill
        ));
    }

    @GetMapping("/teams/mine")
    public ResponseEntity<Page<HackathonTeamDtos.TeamPostResponse>> listMyPosts(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size
    ) {
        return ResponseEntity.ok(teamService.listMyPosts(principal.appUserId(), page, size));
    }

    @GetMapping("/teams/my-requests")
    public ResponseEntity<Page<HackathonTeamDtos.JoinRequestResponse>> listMyRequests(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size
    ) {
        return ResponseEntity.ok(teamService.listMyRequests(principal.appUserId(), page, size));
    }

    @GetMapping("/teams/{id}")
    public ResponseEntity<HackathonTeamDtos.TeamPostResponse> getTeamPost(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(teamService.getTeamPost(id, principal.appUserId()));
    }

    @PostMapping("/teams")
    public ResponseEntity<HackathonTeamDtos.TeamPostResponse> createTeamPost(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody HackathonTeamDtos.CreateTeamPostRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(teamService.createTeamPost(principal.appUserId(), request));
    }

    @PostMapping("/teams/{id}/join-requests")
    public ResponseEntity<HackathonTeamDtos.JoinRequestResponse> submitJoinRequest(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody HackathonTeamDtos.CreateJoinRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(teamService.submitJoinRequest(id, principal.appUserId(), request));
    }

    @GetMapping("/teams/{id}/join-requests")
    public ResponseEntity<List<HackathonTeamDtos.JoinRequestResponse>> listPostRequests(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(teamService.listPostRequests(id, principal.appUserId()));
    }

    @PatchMapping("/join-requests/{id}/status")
    public ResponseEntity<HackathonTeamDtos.JoinRequestResponse> reviewJoinRequest(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody HackathonTeamDtos.UpdateJoinRequestStatus request
    ) {
        return ResponseEntity.ok(teamService.reviewJoinRequest(id, principal.appUserId(), request.status()));
    }

    @PatchMapping("/teams/{id}/close")
    public ResponseEntity<HackathonTeamDtos.TeamPostResponse> closeTeamPost(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(teamService.closeTeamPost(id, principal.appUserId()));
    }
}
