package com.vistara.community;

import com.vistara.community.dto.ApplyMembershipRequest;
import com.vistara.community.dto.CommunityDashboardDtos;
import com.vistara.community.dto.CommunityDetailResponse;
import com.vistara.community.dto.CommunityMembershipDto;
import com.vistara.community.dto.CommunitySummaryResponse;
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
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/communities")
@RequiredArgsConstructor
@Tag(name = "Communities — Discovery & Membership", description = "Student community discovery and join/leave lifecycle")
public class CommunityController {

    private final CommunityDiscoveryService discoveryService;

    @GetMapping
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Browse approved communities")
    public ResponseEntity<Page<CommunitySummaryResponse>> listCommunities(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String branchCode,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(discoveryService.listCommunities(
                principal.appUserId(), search, category, branchCode, page, size
        ));
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('STUDENT', 'COMMUNITY')")
    @Operation(summary = "View community details")
    public ResponseEntity<CommunityDetailResponse> getCommunityDetail(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(discoveryService.getCommunityDetail(id, principal));
    }

    @PostMapping("/{id}/memberships")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Apply to join a community")
    public ResponseEntity<CommunityMembershipDto> applyToJoin(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody(required = false) ApplyMembershipRequest request
    ) {
        CommunityMembershipDto created = discoveryService.applyToJoin(id, principal.appUserId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @DeleteMapping("/{id}/memberships/me")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Cancel pending join request or leave community")
    public ResponseEntity<Void> cancelOrLeave(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        discoveryService.cancelOrLeaveMembership(id, principal.appUserId());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/discussions")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Post a member query or suggestion to a community")
    public ResponseEntity<CommunityDashboardDtos.DiscussionDto> postMemberDiscussion(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody CommunityDashboardDtos.CreateDiscussionRequest request
    ) {
        CommunityDashboardDtos.DiscussionDto created = discoveryService.postMemberDiscussion(
                id, principal.appUserId(), request
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PostMapping("/{id}/events/{eventId}/register")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Register as an approved member for an upcoming community event")
    public ResponseEntity<CommunityDashboardDtos.EventRegistrationDto> registerForEvent(
            @PathVariable UUID id,
            @PathVariable UUID eventId,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        CommunityDashboardDtos.EventRegistrationDto created = discoveryService.registerMemberForEvent(
                id, eventId, principal.appUserId()
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }
}
