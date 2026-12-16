package com.vistara.community;

import com.vistara.community.dto.CommunityRequestResponse;
import com.vistara.community.dto.CreateCommunityRequestDto;
import com.vistara.security.VistaraUserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/community-requests")
@PreAuthorize("hasRole('STUDENT')")
@RequiredArgsConstructor
@Tag(name = "Community Requests", description = "Student-submitted Community creation proposals")
public class CommunityRequestController {

    private final CommunityRequestService communityRequestService;

    @PostMapping
    @Operation(summary = "Submit a Community creation request")
    public ResponseEntity<CommunityRequestResponse> submitRequest(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody CreateCommunityRequestDto request
    ) {
        CommunityRequestResponse created = communityRequestService.submitRequest(principal.appUserId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping("/mine")
    @Operation(summary = "List own submitted Community requests")
    public ResponseEntity<List<CommunityRequestResponse>> listMyRequests(
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(communityRequestService.listMyRequests(principal.appUserId()));
    }
}
