package com.vistara.connection;

import com.vistara.connection.dto.ConnectionDtos;
import com.vistara.security.VistaraUserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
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
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/connections")
@PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI')")
@RequiredArgsConstructor
@Tag(name = "Peer Connections", description = "Student & Alumni connection requests, acceptance, decline, cancellation, and removal")
public class ConnectionController {

    private final ConnectionService connectionService;

    @GetMapping
    @Operation(summary = "List connections and pending requests grouped with directional status map")
    public ResponseEntity<ConnectionDtos.ConnectionsOverviewResponse> listConnections(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestParam(required = false) ConnectionStatus status,
            @RequestParam(required = false) String direction,
            @RequestParam(required = false) String search
    ) {
        return ResponseEntity.ok(connectionService.listConnections(
                principal.appUserId(), status, direction, search
        ));
    }

    @GetMapping("/peers")
    @Operation(summary = "Paginated list of connections and pending requests")
    public ResponseEntity<Page<ConnectionDtos.ConnectionResponse>> listConnectionsPage(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestParam(required = false) ConnectionStatus status,
            @RequestParam(required = false) String direction,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(connectionService.listConnectionsPage(
                principal.appUserId(), status, direction, search, page, size
        ));
    }

    @GetMapping("/with/{targetUserId}")
    @Operation(summary = "Get connection status between authenticated user and target user")
    public ResponseEntity<ConnectionDtos.ConnectionStatusResponse> getConnectionStatus(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID targetUserId
    ) {
        return ResponseEntity.ok(connectionService.getConnectionStatus(principal.appUserId(), targetUserId));
    }

    @PostMapping("/requests/{targetUserId}")
    @Operation(summary = "Send a connection request to a Student or Alumni user")
    public ResponseEntity<ConnectionDtos.ConnectionResponse> sendRequest(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID targetUserId
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(connectionService.sendRequest(principal.appUserId(), targetUserId));
    }

    @PostMapping("/requests/{id}/accept")
    @Operation(summary = "Accept an incoming connection request by connection ID")
    public ResponseEntity<ConnectionDtos.ConnectionResponse> acceptRequest(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID id
    ) {
        return ResponseEntity.ok(connectionService.acceptRequest(principal.appUserId(), id));
    }

    @PostMapping("/with/{targetUserId}/accept")
    @Operation(summary = "Accept an incoming connection request by peer user ID")
    public ResponseEntity<ConnectionDtos.ConnectionResponse> acceptRequestFromUser(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID targetUserId
    ) {
        return ResponseEntity.ok(connectionService.acceptRequestFromUser(principal.appUserId(), targetUserId));
    }

    @DeleteMapping("/requests/{id}")
    @Operation(summary = "Decline incoming request, cancel outgoing request, or remove connection by connection ID")
    public ResponseEntity<Void> removeOrDeclineOrCancel(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID id
    ) {
        connectionService.removeOrDeclineOrCancel(principal.appUserId(), id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/with/{targetUserId}")
    @Operation(summary = "Decline incoming request, cancel outgoing request, or remove connection by peer user ID")
    public ResponseEntity<Void> removeOrDeclineOrCancelWithUser(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID targetUserId
    ) {
        connectionService.removeOrDeclineOrCancelWithUser(principal.appUserId(), targetUserId);
        return ResponseEntity.noContent().build();
    }
}
