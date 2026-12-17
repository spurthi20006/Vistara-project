package com.vistara.phase8;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ConflictException;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.connection.ConnectionService;
import com.vistara.connection.ConnectionStatus;
import com.vistara.connection.UserConnection;
import com.vistara.connection.UserConnectionRepository;
import com.vistara.connection.ViewerConnectionState;
import com.vistara.meta.Branch;
import com.vistara.notification.NotificationService;
import com.vistara.profile.AlumniProfile;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ConnectionServiceTest {

    @Mock private UserConnectionRepository connectionRepository;
    @Mock private AppUserRepository appUserRepository;
    @Mock private StudentProfileRepository studentProfileRepository;
    @Mock private AlumniProfileRepository alumniProfileRepository;
    @Mock private NotificationService notificationService;

    private ConnectionService connectionService;

    @BeforeEach
    void setUp() {
        connectionService = new ConnectionService(
                connectionRepository,
                appUserRepository,
                studentProfileRepository,
                alumniProfileRepository,
                notificationService
        );
    }

    @Test
    void sendRequestPersistsPendingConnectionAndNotifiesRecipient() {
        UUID studentId = UUID.randomUUID();
        UUID alumniId = UUID.randomUUID();
        AppUser student = user(studentId, "Aarav Rao", UserRole.STUDENT);
        AppUser alumni = user(alumniId, "Ananya Iyer", UserRole.ALUMNI);

        when(appUserRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(appUserRepository.findById(alumniId)).thenReturn(Optional.of(alumni));
        when(connectionRepository.findBetweenUsers(studentId, alumniId)).thenReturn(Optional.empty());
        when(connectionRepository.saveAndFlush(any(UserConnection.class))).thenAnswer(inv -> {
            UserConnection saved = inv.getArgument(0);
            saved.setId(UUID.randomUUID());
            saved.setCreatedAt(Instant.now());
            saved.setUpdatedAt(Instant.now());
            return saved;
        });

        AlumniProfile alumniProfile = alumniProfile(alumni, "CloudScale", "Staff Engineer");
        when(alumniProfileRepository.findWithBranchByUserIdIn(any())).thenReturn(List.of(alumniProfile));

        var response = connectionService.sendRequest(studentId, alumniId);

        assertThat(response.status()).isEqualTo(ConnectionStatus.PENDING);
        assertThat(response.viewerState()).isEqualTo(ViewerConnectionState.PENDING);
        assertThat(response.peer().userId()).isEqualTo(alumniId);
        assertThat(response.peer().subtitle()).isEqualTo("Staff Engineer at CloudScale");

        verify(notificationService).notifyUser(
                eq(alumniId),
                eq("CONNECTION_REQUEST"),
                eq("New connection request"),
                eq("Aarav Rao sent you a connection request."),
                eq(studentId),
                eq(null),
                eq("/students/" + studentId)
        );
    }

    @Test
    void rejectsSelfNonPeerAndDuplicateOrReverseRequests() {
        UUID studentId = UUID.randomUUID();
        UUID adminId = UUID.randomUUID();
        UUID peerId = UUID.randomUUID();
        AppUser student = user(studentId, "Student", UserRole.STUDENT);
        AppUser admin = user(adminId, "Admin", UserRole.ADMIN);
        AppUser peer = user(peerId, "Peer", UserRole.STUDENT);

        assertThatThrownBy(() -> connectionService.sendRequest(studentId, studentId))
                .isInstanceOf(BadRequestException.class);

        when(appUserRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(appUserRepository.findById(adminId)).thenReturn(Optional.of(admin));
        assertThatThrownBy(() -> connectionService.sendRequest(studentId, adminId))
                .isInstanceOf(BadRequestException.class);

        when(appUserRepository.findById(peerId)).thenReturn(Optional.of(peer));
        UserConnection outgoing = connection(UUID.randomUUID(), student, peer, ConnectionStatus.PENDING);
        when(connectionRepository.findBetweenUsers(studentId, peerId)).thenReturn(Optional.of(outgoing));
        assertThatThrownBy(() -> connectionService.sendRequest(studentId, peerId))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("already sent");

        UserConnection incoming = connection(UUID.randomUUID(), peer, student, ConnectionStatus.PENDING);
        when(connectionRepository.findBetweenUsers(studentId, peerId)).thenReturn(Optional.of(incoming));
        assertThatThrownBy(() -> connectionService.sendRequest(studentId, peerId))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("Accept their request");

        UserConnection connected = connection(UUID.randomUUID(), peer, student, ConnectionStatus.CONNECTED);
        when(connectionRepository.findBetweenUsers(studentId, peerId)).thenReturn(Optional.of(connected));
        assertThatThrownBy(() -> connectionService.sendRequest(studentId, peerId))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("already connected");
    }

    @Test
    void onlyRecipientCanAcceptRequestAndAcceptanceNotifiesRequester() {
        UUID requesterId = UUID.randomUUID();
        UUID recipientId = UUID.randomUUID();
        UUID outsiderId = UUID.randomUUID();
        UUID connectionId = UUID.randomUUID();

        AppUser requester = user(requesterId, "Requester", UserRole.STUDENT);
        AppUser recipient = user(recipientId, "Recipient", UserRole.ALUMNI);
        AppUser outsider = user(outsiderId, "Outsider", UserRole.STUDENT);
        UserConnection pending = connection(connectionId, requester, recipient, ConnectionStatus.PENDING);

        when(appUserRepository.findById(requesterId)).thenReturn(Optional.of(requester));
        when(appUserRepository.findById(recipientId)).thenReturn(Optional.of(recipient));
        when(appUserRepository.findById(outsiderId)).thenReturn(Optional.of(outsider));
        when(connectionRepository.findByIdWithUsers(connectionId)).thenReturn(Optional.of(pending));

        // Sender cannot accept own outgoing request
        assertThatThrownBy(() -> connectionService.acceptRequest(requesterId, connectionId))
                .isInstanceOf(ForbiddenException.class);

        // Outsider cannot accept
        assertThatThrownBy(() -> connectionService.acceptRequest(outsiderId, connectionId))
                .isInstanceOf(ForbiddenException.class);

        when(connectionRepository.save(any(UserConnection.class))).thenAnswer(inv -> inv.getArgument(0));
        when(studentProfileRepository.findWithBranchByUserIdIn(any())).thenReturn(List.of(studentProfile(requester)));

        var accepted = connectionService.acceptRequest(recipientId, connectionId);

        assertThat(accepted.status()).isEqualTo(ConnectionStatus.CONNECTED);
        assertThat(accepted.viewerState()).isEqualTo(ViewerConnectionState.CONNECTED);
        verify(notificationService).notifyUser(
                eq(requesterId),
                eq("CONNECTION_ACCEPTED"),
                eq("Connection request accepted"),
                eq("Recipient accepted your connection request."),
                eq(recipientId),
                eq(null),
                eq("/alumni/" + recipientId)
        );
    }

    @Test
    void listConnectionsGroupsByDirectionAndSupportsRemovalByEitherParticipant() {
        UUID viewerId = UUID.randomUUID();
        UUID peer1Id = UUID.randomUUID();
        UUID peer2Id = UUID.randomUUID();
        UUID peer3Id = UUID.randomUUID();

        AppUser viewer = user(viewerId, "Viewer", UserRole.STUDENT);
        AppUser peer1 = user(peer1Id, "Connected Alum", UserRole.ALUMNI);
        AppUser peer2 = user(peer2Id, "Incoming Student", UserRole.STUDENT);
        AppUser peer3 = user(peer3Id, "Outgoing Student", UserRole.STUDENT);

        UserConnection c1 = connection(UUID.randomUUID(), viewer, peer1, ConnectionStatus.CONNECTED);
        UserConnection c2 = connection(UUID.randomUUID(), peer2, viewer, ConnectionStatus.PENDING);
        UserConnection c3 = connection(UUID.randomUUID(), viewer, peer3, ConnectionStatus.PENDING);

        when(appUserRepository.findById(viewerId)).thenReturn(Optional.of(viewer));
        when(connectionRepository.findAllActiveForUser(viewerId)).thenReturn(List.of(c1, c2, c3));
        when(studentProfileRepository.findWithBranchByUserIdIn(any()))
                .thenReturn(List.of(studentProfile(peer2), studentProfile(peer3)));
        when(alumniProfileRepository.findWithBranchByUserIdIn(any()))
                .thenReturn(List.of(alumniProfile(peer1, "TechCorp", "Lead")));

        var overview = connectionService.listConnections(viewerId, null, null, null);

        assertThat(overview.connectedCount()).isEqualTo(1);
        assertThat(overview.incomingCount()).isEqualTo(1);
        assertThat(overview.outgoingCount()).isEqualTo(1);
        assertThat(overview.peerStatusMap())
                .containsEntry(peer1Id, ViewerConnectionState.CONNECTED)
                .containsEntry(peer2Id, ViewerConnectionState.INCOMING)
                .containsEntry(peer3Id, ViewerConnectionState.PENDING);

        when(connectionRepository.findByIdWithUsers(c1.getId())).thenReturn(Optional.of(c1));
        connectionService.removeOrDeclineOrCancel(viewerId, c1.getId());
        ArgumentCaptor<UserConnection> deletedCaptor = ArgumentCaptor.forClass(UserConnection.class);
        verify(connectionRepository).delete(deletedCaptor.capture());
        assertThat(deletedCaptor.getValue().getId()).isEqualTo(c1.getId());
    }

    private static AppUser user(UUID id, String name, UserRole role) {
        AppUser u = new AppUser();
        u.setId(id);
        u.setSupabaseUserId(UUID.randomUUID());
        u.setEmail(name.toLowerCase().replace(" ", "") + "@biet.edu");
        u.setFullName(name);
        u.setRole(role);
        u.setAccountStatus(AccountStatus.ACTIVE);
        return u;
    }

    private static UserConnection connection(UUID id, AppUser req, AppUser rec, ConnectionStatus status) {
        UserConnection uc = new UserConnection();
        uc.setId(id);
        uc.setRequesterUser(req);
        uc.setRecipientUser(rec);
        uc.setStatus(status);
        uc.setCreatedAt(Instant.now());
        uc.setUpdatedAt(Instant.now());
        return uc;
    }

    private static StudentProfile studentProfile(AppUser user) {
        Branch b = new Branch();
        b.setCode("CS&E");
        b.setName("Computer Science & Engineering");
        StudentProfile sp = new StudentProfile();
        sp.setUserId(user.getId());
        sp.setUser(user);
        sp.setBranch(b);
        sp.setAcademicYear("3rd Year B.E");
        return sp;
    }

    private static AlumniProfile alumniProfile(AppUser user, String company, String jobRole) {
        Branch b = new Branch();
        b.setCode("CS&E");
        b.setName("Computer Science & Engineering");
        AlumniProfile ap = new AlumniProfile();
        ap.setUserId(user.getId());
        ap.setUser(user);
        ap.setBranch(b);
        ap.setCompany(company);
        ap.setJobRole(jobRole);
        ap.setGraduationYear(2020);
        return ap;
    }
}
