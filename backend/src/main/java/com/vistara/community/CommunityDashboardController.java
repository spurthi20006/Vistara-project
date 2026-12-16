package com.vistara.community;

import com.vistara.community.dto.CommunityDashboardDtos;
import com.vistara.community.dto.CommunityMembershipDto;
import com.vistara.community.dto.CommunitySummaryResponse;
import com.vistara.security.VistaraUserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * Community Dashboard REST endpoints.
 * Strictly restricted to {@code ROLE_COMMUNITY}; student accounts cannot access these endpoints.
 */
@RestController
@RequestMapping("/api/v1/community")
@PreAuthorize("hasRole('COMMUNITY')")
@RequiredArgsConstructor
@Tag(name = "Community — Dashboard", description = "Community-account-only operational dashboard endpoints")
public class CommunityDashboardController {

    private final CommunityDashboardService dashboardService;

    @GetMapping("/dashboard")
    @Operation(summary = "Load full 10-section Community Dashboard")
    public ResponseEntity<CommunityDashboardDtos.DashboardResponse> getDashboard(
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(dashboardService.getDashboard(principal.appUserId()));
    }

    @PutMapping("/profile")
    @Operation(summary = "Update community profile metadata")
    public ResponseEntity<CommunitySummaryResponse> updateProfile(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody CommunityDashboardDtos.UpdateCommunityProfileRequest request
    ) {
        return ResponseEntity.ok(dashboardService.updateProfile(principal.appUserId(), request));
    }

    // --- Memberships & Roster ---

    @GetMapping("/memberships/requests")
    @Operation(summary = "List membership requests by status")
    public ResponseEntity<List<CommunityMembershipDto>> listRequests(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestParam(required = false) MembershipApplicationStatus status
    ) {
        return ResponseEntity.ok(dashboardService.listMembershipRequests(principal.appUserId(), status));
    }

    @PatchMapping("/memberships/requests/{reqId}/approve")
    @Operation(summary = "Approve a student membership application")
    public ResponseEntity<CommunityMembershipDto> approveJoinRequest(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID reqId,
            @Valid @RequestBody(required = false) CommunityDashboardDtos.ApproveMembershipRequest request
    ) {
        return ResponseEntity.ok(dashboardService.approveJoinRequest(principal.appUserId(), reqId, request));
    }

    @PatchMapping("/memberships/requests/{reqId}/reject")
    @Operation(summary = "Reject a student membership application")
    public ResponseEntity<CommunityMembershipDto> rejectJoinRequest(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID reqId
    ) {
        return ResponseEntity.ok(dashboardService.rejectJoinRequest(principal.appUserId(), reqId));
    }

    @PostMapping("/members")
    @Operation(summary = "Add an approved member directly to roster")
    public ResponseEntity<CommunityMembershipDto> addMember(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody CommunityDashboardDtos.AddMemberRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(dashboardService.addMember(principal.appUserId(), request));
    }

    @PutMapping("/members/{memberId}")
    @Operation(summary = "Update member role, responsibility, or status")
    public ResponseEntity<CommunityMembershipDto> updateMember(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID memberId,
            @Valid @RequestBody CommunityDashboardDtos.UpdateMemberRequest request
    ) {
        return ResponseEntity.ok(dashboardService.updateMember(principal.appUserId(), memberId, request));
    }

    @DeleteMapping("/members/{memberId}")
    @Operation(summary = "Remove member from community roster")
    public ResponseEntity<Void> removeMember(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID memberId
    ) {
        dashboardService.removeMember(principal.appUserId(), memberId);
        return ResponseEntity.noContent().build();
    }

    // --- Internal Announcements ---

    @PostMapping("/internal-announcements")
    public ResponseEntity<CommunityDashboardDtos.AnnouncementDto> createAnnouncement(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody CommunityDashboardDtos.SaveAnnouncementRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(dashboardService.saveAnnouncement(principal.appUserId(), null, request));
    }

    @PutMapping("/internal-announcements/{id}")
    public ResponseEntity<CommunityDashboardDtos.AnnouncementDto> updateAnnouncement(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody CommunityDashboardDtos.SaveAnnouncementRequest request
    ) {
        return ResponseEntity.ok(dashboardService.saveAnnouncement(principal.appUserId(), id, request));
    }

    @DeleteMapping("/internal-announcements/{id}")
    public ResponseEntity<Void> deleteAnnouncement(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID id
    ) {
        dashboardService.deleteAnnouncement(principal.appUserId(), id);
        return ResponseEntity.noContent().build();
    }

    // --- Events & Registrations ---

    @PostMapping("/events")
    public ResponseEntity<CommunityDashboardDtos.EventDto> createEvent(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody CommunityDashboardDtos.SaveEventRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(dashboardService.saveEvent(principal.appUserId(), null, request));
    }

    @PutMapping("/events/{id}")
    public ResponseEntity<CommunityDashboardDtos.EventDto> updateEvent(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody CommunityDashboardDtos.SaveEventRequest request
    ) {
        return ResponseEntity.ok(dashboardService.saveEvent(principal.appUserId(), id, request));
    }

    @DeleteMapping("/events/{id}")
    public ResponseEntity<Void> deleteEvent(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID id
    ) {
        dashboardService.deleteEvent(principal.appUserId(), id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/events/{eventId}/registrations")
    public ResponseEntity<CommunityDashboardDtos.EventRegistrationDto> addRegistration(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID eventId,
            @Valid @RequestBody CommunityDashboardDtos.AddEventRegistrationRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(dashboardService.addEventRegistration(principal.appUserId(), eventId, request));
    }

    @PatchMapping("/events/{eventId}/registrations/{regId}")
    public ResponseEntity<CommunityDashboardDtos.EventRegistrationDto> updateRegistrationStatus(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID eventId,
            @PathVariable UUID regId,
            @Valid @RequestBody CommunityDashboardDtos.UpdateRegistrationStatusRequest request
    ) {
        return ResponseEntity.ok(
                dashboardService.updateRegistrationStatus(principal.appUserId(), eventId, regId, request)
        );
    }

    // --- Tasks ---

    @PostMapping("/tasks")
    public ResponseEntity<CommunityDashboardDtos.TaskDto> createTask(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody CommunityDashboardDtos.SaveTaskRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(dashboardService.saveTask(principal.appUserId(), null, request));
    }

    @PutMapping("/tasks/{id}")
    public ResponseEntity<CommunityDashboardDtos.TaskDto> updateTask(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody CommunityDashboardDtos.SaveTaskRequest request
    ) {
        return ResponseEntity.ok(dashboardService.saveTask(principal.appUserId(), id, request));
    }

    @PatchMapping("/tasks/{id}/status")
    public ResponseEntity<CommunityDashboardDtos.TaskDto> updateTaskStatus(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody CommunityDashboardDtos.UpdateTaskStatusRequest request
    ) {
        return ResponseEntity.ok(dashboardService.updateTaskStatus(principal.appUserId(), id, request));
    }

    @DeleteMapping("/tasks/{id}")
    public ResponseEntity<Void> deleteTask(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID id
    ) {
        dashboardService.deleteTask(principal.appUserId(), id);
        return ResponseEntity.noContent().build();
    }

    // --- Discussions ---

    @PostMapping("/discussions")
    public ResponseEntity<CommunityDashboardDtos.DiscussionDto> createDiscussion(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody CommunityDashboardDtos.CreateDiscussionRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(dashboardService.createDiscussion(principal.appUserId(), request));
    }

    @PatchMapping("/discussions/{id}")
    public ResponseEntity<CommunityDashboardDtos.DiscussionDto> updateDiscussion(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody CommunityDashboardDtos.UpdateDiscussionRequest request
    ) {
        return ResponseEntity.ok(dashboardService.updateDiscussion(principal.appUserId(), id, request));
    }

    // --- Resources ---

    @PostMapping("/resources")
    public ResponseEntity<CommunityDashboardDtos.ResourceDto> addResource(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody CommunityDashboardDtos.CreateResourceRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(dashboardService.addResource(principal.appUserId(), request));
    }

    @DeleteMapping("/resources/{id}")
    public ResponseEntity<Void> deleteResource(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID id
    ) {
        dashboardService.deleteResource(principal.appUserId(), id);
        return ResponseEntity.noContent().build();
    }

    // --- Meetings ---

    @PostMapping("/meetings")
    public ResponseEntity<CommunityDashboardDtos.MeetingDto> createMeeting(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody CommunityDashboardDtos.SaveMeetingRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(dashboardService.saveMeeting(principal.appUserId(), null, request));
    }

    @PutMapping("/meetings/{id}")
    public ResponseEntity<CommunityDashboardDtos.MeetingDto> updateMeeting(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody CommunityDashboardDtos.SaveMeetingRequest request
    ) {
        return ResponseEntity.ok(dashboardService.saveMeeting(principal.appUserId(), id, request));
    }

    @DeleteMapping("/meetings/{id}")
    public ResponseEntity<Void> deleteMeeting(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID id
    ) {
        dashboardService.deleteMeeting(principal.appUserId(), id);
        return ResponseEntity.noContent().build();
    }
}
