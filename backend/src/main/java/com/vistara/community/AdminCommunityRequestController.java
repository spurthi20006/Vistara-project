package com.vistara.community;

import com.vistara.community.dto.AdminCommunityRequestListResponse;
import com.vistara.community.dto.CommunityRequestDetailResponse;
import com.vistara.community.dto.RejectCommunityRequestDto;
import com.vistara.security.VistaraUserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/community-requests")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
@Tag(name = "Admin — Community Requests", description = "Admin review, approval, and rejection of Community creation requests")
public class AdminCommunityRequestController {

    private final CommunityRequestService communityRequestService;

    @GetMapping
    @Operation(summary = "List Community requests with optional status/search filters and KPI stats")
    public ResponseEntity<AdminCommunityRequestListResponse> listRequests(
            @RequestParam(required = false) CommunityRequestStatus status,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(communityRequestService.listAdminRequests(status, search, page, size));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get Community request details including requester info")
    public ResponseEntity<CommunityRequestDetailResponse> getRequestDetail(@PathVariable UUID id) {
        return ResponseEntity.ok(communityRequestService.getAdminRequestDetail(id));
    }

    @PostMapping("/{id}/approve")
    @Operation(summary = "Approve Community request, activate Community identity, assign default Community Head, and notify Student")
    public ResponseEntity<CommunityRequestDetailResponse> approveRequest(
            @AuthenticationPrincipal VistaraUserPrincipal actor,
            @PathVariable UUID id
    ) {
        return ResponseEntity.ok(communityRequestService.approveRequest(actor.appUserId(), id));
    }

    @PostMapping("/{id}/reject")
    @Operation(summary = "Reject Community request with reason, clean pending identity, and notify Student")
    public ResponseEntity<CommunityRequestDetailResponse> rejectRequest(
            @AuthenticationPrincipal VistaraUserPrincipal actor,
            @PathVariable UUID id,
            @Valid @RequestBody RejectCommunityRequestDto request
    ) {
        return ResponseEntity.ok(communityRequestService.rejectRequest(actor.appUserId(), id, request));
    }
}
