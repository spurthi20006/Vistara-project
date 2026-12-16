package com.vistara.connection.dto;

import com.vistara.connection.ConnectionStatus;
import com.vistara.connection.ViewerConnectionState;
import com.vistara.user.UserRole;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class ConnectionDtos {

    private ConnectionDtos() {
    }

    public record ConnectionPeerSummary(
            UUID userId,
            String fullName,
            UserRole role,
            String avatarUrl,
            String branchCode,
            String branchName,
            String subtitle,
            String targetUrl
    ) {
    }

    public record ConnectionResponse(
            UUID connectionId,
            ConnectionStatus status,
            ViewerConnectionState viewerState,
            UUID requesterUserId,
            UUID recipientUserId,
            ConnectionPeerSummary peer,
            Instant createdAt,
            Instant updatedAt
    ) {
    }

    public record ConnectionsOverviewResponse(
            List<ConnectionResponse> connected,
            List<ConnectionResponse> incoming,
            List<ConnectionResponse> outgoing,
            Map<UUID, ViewerConnectionState> peerStatusMap,
            long connectedCount,
            long incomingCount,
            long outgoingCount
    ) {
    }

    public record ConnectionStatusResponse(
            UUID targetUserId,
            UUID connectionId,
            ViewerConnectionState viewerState
    ) {
    }
}
