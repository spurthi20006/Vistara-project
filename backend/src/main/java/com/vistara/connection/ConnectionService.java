package com.vistara.connection;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ConflictException;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.connection.dto.ConnectionDtos;
import com.vistara.notification.NotificationService;
import com.vistara.notification.NotificationType;
import com.vistara.profile.AlumniProfile;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Manages Student/Alumni peer connection requests, acceptance, cancellation, decline, and removal.
 */
@Service
@RequiredArgsConstructor
public class ConnectionService {

    private final UserConnectionRepository connectionRepository;
    private final AppUserRepository appUserRepository;
    private final StudentProfileRepository studentProfileRepository;
    private final AlumniProfileRepository alumniProfileRepository;
    private final NotificationService notificationService;

    @Transactional(readOnly = true)
    public ConnectionDtos.ConnectionsOverviewResponse listConnections(
            UUID viewerUserId,
            ConnectionStatus statusFilter,
            String directionFilter,
            String search
    ) {
        validatePeerParticipant(viewerUserId);
        List<UserConnection> all = connectionRepository.findAllActiveForUser(viewerUserId);
        List<ConnectionDtos.ConnectionResponse> mapped = mapConnections(all, viewerUserId);

        Map<UUID, ConnectionDtos.ConnectionResponse> byPeerId = new LinkedHashMap<>();
        Map<UUID, ViewerConnectionState> peerStatusMap = new LinkedHashMap<>();
        List<ConnectionDtos.ConnectionResponse> connected = new ArrayList<>();
        List<ConnectionDtos.ConnectionResponse> incoming = new ArrayList<>();
        List<ConnectionDtos.ConnectionResponse> outgoing = new ArrayList<>();

        for (ConnectionDtos.ConnectionResponse item : mapped) {
            peerStatusMap.put(item.peer().userId(), item.viewerState());
            byPeerId.put(item.peer().userId(), item);
            if (!matchesFilters(item, statusFilter, directionFilter, search)) {
                continue;
            }
            switch (item.viewerState()) {
                case CONNECTED -> connected.add(item);
                case INCOMING -> incoming.add(item);
                case PENDING -> outgoing.add(item);
                case NONE -> { }
            }
        }

        long totalConnected = mapped.stream().filter(c -> c.viewerState() == ViewerConnectionState.CONNECTED).count();
        long totalIncoming = mapped.stream().filter(c -> c.viewerState() == ViewerConnectionState.INCOMING).count();
        long totalOutgoing = mapped.stream().filter(c -> c.viewerState() == ViewerConnectionState.PENDING).count();

        return new ConnectionDtos.ConnectionsOverviewResponse(
                connected,
                incoming,
                outgoing,
                peerStatusMap,
                totalConnected,
                totalIncoming,
                totalOutgoing
        );
    }

    @Transactional(readOnly = true)
    public Page<ConnectionDtos.ConnectionResponse> listConnectionsPage(
            UUID viewerUserId,
            ConnectionStatus statusFilter,
            String directionFilter,
            String search,
            int page,
            int size
    ) {
        validatePeerParticipant(viewerUserId);
        int safePage = Math.max(page, 0);
        int safeSize = size <= 0 ? 20 : Math.min(size, 100);
        Pageable pageable = PageRequest.of(safePage, safeSize);

        List<ConnectionDtos.ConnectionResponse> filtered = mapConnections(
                connectionRepository.findAllActiveForUser(viewerUserId),
                viewerUserId
        ).stream()
                .filter(item -> matchesFilters(item, statusFilter, directionFilter, search))
                .toList();

        int start = Math.min(safePage * safeSize, filtered.size());
        int end = Math.min(start + safeSize, filtered.size());
        return new PageImpl<>(filtered.subList(start, end), pageable, filtered.size());
    }

    @Transactional(readOnly = true)
    public ConnectionDtos.ConnectionStatusResponse getConnectionStatus(UUID viewerUserId, UUID targetUserId) {
        validatePeerParticipant(viewerUserId);
        if (viewerUserId.equals(targetUserId)) {
            return new ConnectionDtos.ConnectionStatusResponse(targetUserId, null, ViewerConnectionState.NONE);
        }
        AppUser target = loadActivePeerTarget(targetUserId);
        Optional<UserConnection> existing = connectionRepository.findBetweenUsers(viewerUserId, target.getId());
        return existing.map(uc -> new ConnectionDtos.ConnectionStatusResponse(
                target.getId(),
                uc.getId(),
                uc.viewerStateFor(viewerUserId)
        )).orElseGet(() -> new ConnectionDtos.ConnectionStatusResponse(
                target.getId(),
                null,
                ViewerConnectionState.NONE
        ));
    }

    @Transactional
    public ConnectionDtos.ConnectionResponse sendRequest(UUID requesterUserId, UUID targetUserId) {
        if (requesterUserId.equals(targetUserId)) {
            throw new BadRequestException("You cannot send a connection request to yourself.");
        }

        AppUser requester = validatePeerParticipant(requesterUserId);
        AppUser recipient = loadActivePeerTarget(targetUserId);

        Optional<UserConnection> existingOpt = connectionRepository.findBetweenUsers(requesterUserId, targetUserId);
        if (existingOpt.isPresent()) {
            UserConnection existing = existingOpt.get();
            if (existing.getStatus() == ConnectionStatus.CONNECTED) {
                throw new ConflictException("You are already connected with this user.");
            }
            if (existing.getRequesterUser().getId().equals(requesterUserId)) {
                throw new ConflictException("Connection request already sent.");
            }
            throw new ConflictException("This user has already sent you a connection request. Accept their request instead.");
        }

        UserConnection connection = new UserConnection();
        connection.setRequesterUser(requester);
        connection.setRecipientUser(recipient);
        connection.setStatus(ConnectionStatus.PENDING);

        UserConnection saved;
        try {
            saved = connectionRepository.saveAndFlush(connection);
        } catch (DataIntegrityViolationException ex) {
            throw new ConflictException("A connection or request already exists between these users.");
        }

        notificationService.notifyUser(
                recipient.getId(),
                NotificationType.CONNECTION_REQUEST.name(),
                "New connection request",
                requester.getFullName() + " sent you a connection request.",
                requester.getId(),
                null,
                profileUrlFor(requester)
        );

        return mapSingleConnection(saved, requesterUserId);
    }

    @Transactional
    public ConnectionDtos.ConnectionResponse acceptRequest(UUID actorUserId, UUID connectionId) {
        validatePeerParticipant(actorUserId);
        UserConnection connection = connectionRepository.findByIdWithUsers(connectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Connection request not found."));

        return acceptLoadedConnection(actorUserId, connection);
    }

    @Transactional
    public ConnectionDtos.ConnectionResponse acceptRequestFromUser(UUID actorUserId, UUID requesterUserId) {
        validatePeerParticipant(actorUserId);
        UserConnection connection = connectionRepository.findBetweenUsers(actorUserId, requesterUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Connection request not found."));

        return acceptLoadedConnection(actorUserId, connection);
    }

    @Transactional
    public void removeOrDeclineOrCancel(UUID actorUserId, UUID connectionId) {
        validatePeerParticipant(actorUserId);
        UserConnection connection = connectionRepository.findByIdWithUsers(connectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Connection not found."));

        if (!connection.involves(actorUserId)) {
            throw new ForbiddenException("You do not have permission to modify this connection.");
        }
        connectionRepository.delete(connection);
    }

    @Transactional
    public void removeOrDeclineOrCancelWithUser(UUID actorUserId, UUID peerUserId) {
        validatePeerParticipant(actorUserId);
        UserConnection connection = connectionRepository.findBetweenUsers(actorUserId, peerUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Connection not found."));

        if (!connection.involves(actorUserId)) {
            throw new ForbiddenException("You do not have permission to modify this connection.");
        }
        connectionRepository.delete(connection);
    }

    private ConnectionDtos.ConnectionResponse acceptLoadedConnection(UUID actorUserId, UserConnection connection) {
        if (!connection.involves(actorUserId)) {
            throw new ForbiddenException("You do not have permission to accept this connection request.");
        }
        if (!connection.getRecipientUser().getId().equals(actorUserId)) {
            throw new ForbiddenException("Only the recipient can accept a connection request.");
        }
        if (!connection.getRequesterUser().isActiveAndNotDeleted() || !connection.getRecipientUser().isActiveAndNotDeleted()) {
            throw new ResourceNotFoundException("Connection user account is no longer active.");
        }
        if (connection.getStatus() == ConnectionStatus.CONNECTED) {
            throw new ConflictException("Connection request has already been accepted.");
        }

        connection.setStatus(ConnectionStatus.CONNECTED);
        UserConnection saved = connectionRepository.save(connection);

        AppUser accepter = saved.getRecipientUser();
        AppUser requester = saved.getRequesterUser();

        notificationService.notifyUser(
                requester.getId(),
                NotificationType.CONNECTION_ACCEPTED.name(),
                "Connection request accepted",
                accepter.getFullName() + " accepted your connection request.",
                accepter.getId(),
                null,
                profileUrlFor(accepter)
        );

        return mapSingleConnection(saved, actorUserId);
    }

    private AppUser validatePeerParticipant(UUID userId) {
        AppUser user = appUserRepository.findById(userId)
                .filter(AppUser::isActiveAndNotDeleted)
                .orElseThrow(() -> new ResourceNotFoundException("User account not found."));
        if (user.getRole() != UserRole.STUDENT && user.getRole() != UserRole.ALUMNI) {
            throw new ForbiddenException("Only Student and Alumni accounts can participate in peer connections.");
        }
        return user;
    }

    private AppUser loadActivePeerTarget(UUID targetUserId) {
        AppUser target = appUserRepository.findById(targetUserId)
                .filter(AppUser::isActiveAndNotDeleted)
                .orElseThrow(() -> new ResourceNotFoundException("Target user not found."));
        if (target.getRole() != UserRole.STUDENT && target.getRole() != UserRole.ALUMNI) {
            throw new BadRequestException("Connections are only supported between Student and Alumni accounts.");
        }
        return target;
    }

    private ConnectionDtos.ConnectionResponse mapSingleConnection(UserConnection connection, UUID viewerUserId) {
        return mapConnections(List.of(connection), viewerUserId).get(0);
    }

    private List<ConnectionDtos.ConnectionResponse> mapConnections(List<UserConnection> connections, UUID viewerUserId) {
        if (connections.isEmpty()) {
            return List.of();
        }

        Set<UUID> studentIds = connections.stream()
                .map(c -> c.getPeerOf(viewerUserId))
                .filter(u -> u.getRole() == UserRole.STUDENT)
                .map(AppUser::getId)
                .collect(Collectors.toSet());

        Set<UUID> alumniIds = connections.stream()
                .map(c -> c.getPeerOf(viewerUserId))
                .filter(u -> u.getRole() == UserRole.ALUMNI)
                .map(AppUser::getId)
                .collect(Collectors.toSet());

        Map<UUID, StudentProfile> studentProfiles = studentIds.isEmpty()
                ? Map.of()
                : studentProfileRepository.findWithBranchByUserIdIn(studentIds).stream()
                .collect(Collectors.toMap(StudentProfile::getUserId, sp -> sp));

        Map<UUID, AlumniProfile> alumniProfiles = alumniIds.isEmpty()
                ? Map.of()
                : alumniProfileRepository.findWithBranchByUserIdIn(alumniIds).stream()
                .collect(Collectors.toMap(AlumniProfile::getUserId, ap -> ap));

        return connections.stream()
                .map(c -> toResponse(c, viewerUserId, studentProfiles, alumniProfiles))
                .toList();
    }

    private ConnectionDtos.ConnectionResponse toResponse(
            UserConnection connection,
            UUID viewerUserId,
            Map<UUID, StudentProfile> studentProfiles,
            Map<UUID, AlumniProfile> alumniProfiles
    ) {
        AppUser peer = connection.getPeerOf(viewerUserId);
        String branchCode = null;
        String branchName = null;
        String subtitle;

        if (peer.getRole() == UserRole.ALUMNI) {
            AlumniProfile ap = alumniProfiles.get(peer.getId());
            if (ap != null) {
                branchCode = ap.getBranch().getCode();
                branchName = ap.getBranch().getName();
                subtitle = ap.getJobRole() + " at " + ap.getCompany();
            } else {
                subtitle = "Alumni";
            }
        } else {
            StudentProfile sp = studentProfiles.get(peer.getId());
            if (sp != null) {
                branchCode = sp.getBranch().getCode();
                branchName = sp.getBranch().getName();
                subtitle = StringUtils.hasText(sp.getAcademicYear())
                        ? sp.getAcademicYear() + " Student"
                        : "Student";
            } else {
                subtitle = "Student";
            }
        }

        ConnectionDtos.ConnectionPeerSummary peerSummary = new ConnectionDtos.ConnectionPeerSummary(
                peer.getId(),
                peer.getFullName(),
                peer.getRole(),
                peer.getAvatarUrl(),
                branchCode,
                branchName,
                subtitle,
                profileUrlFor(peer)
        );

        return new ConnectionDtos.ConnectionResponse(
                connection.getId(),
                connection.getStatus(),
                connection.viewerStateFor(viewerUserId),
                connection.getRequesterUser().getId(),
                connection.getRecipientUser().getId(),
                peerSummary,
                connection.getCreatedAt(),
                connection.getUpdatedAt()
        );
    }

    private static boolean matchesFilters(
            ConnectionDtos.ConnectionResponse item,
            ConnectionStatus statusFilter,
            String directionFilter,
            String search
    ) {
        if (statusFilter != null && item.status() != statusFilter) {
            return false;
        }
        if (StringUtils.hasText(directionFilter) && !"ALL".equalsIgnoreCase(directionFilter.trim())) {
            String dir = directionFilter.trim().toUpperCase();
            if ("INCOMING".equals(dir) && item.viewerState() != ViewerConnectionState.INCOMING) {
                return false;
            }
            if ("OUTGOING".equals(dir) && item.viewerState() != ViewerConnectionState.PENDING) {
                return false;
            }
            if ("CONNECTED".equals(dir) && item.viewerState() != ViewerConnectionState.CONNECTED) {
                return false;
            }
        }
        if (StringUtils.hasText(search)) {
            String q = search.trim().toLowerCase();
            ConnectionDtos.ConnectionPeerSummary p = item.peer();
            String combined = (p.fullName() + " "
                    + (p.subtitle() != null ? p.subtitle() : "") + " "
                    + (p.branchCode() != null ? p.branchCode() : "") + " "
                    + (p.branchName() != null ? p.branchName() : "")).toLowerCase();
            return combined.contains(q);
        }
        return true;
    }

    private static String profileUrlFor(AppUser user) {
        return user.getRole() == UserRole.ALUMNI
                ? "/alumni/" + user.getId()
                : "/students/" + user.getId();
    }
}
