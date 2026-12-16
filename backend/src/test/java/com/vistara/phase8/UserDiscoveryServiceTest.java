package com.vistara.phase8;

import com.vistara.community.CommunityRepository;
import com.vistara.connection.UserConnectionRepository;
import com.vistara.meta.Branch;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.profile.StudentCertificateRepository;
import com.vistara.profile.StudentExperienceRepository;
import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.profile.TeammateVisibility;
import com.vistara.security.VistaraUserPrincipal;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserQueryService;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class UserDiscoveryServiceTest {

    @Mock private AppUserRepository appUserRepository;
    @Mock private StudentProfileRepository studentProfileRepository;
    @Mock private StudentCertificateRepository certificateRepository;
    @Mock private StudentExperienceRepository experienceRepository;
    @Mock private AlumniProfileRepository alumniProfileRepository;
    @Mock private CommunityRepository communityRepository;
    @Mock private UserConnectionRepository userConnectionRepository;

    private UserQueryService userQueryService;

    @BeforeEach
    void setUp() {
        userQueryService = new UserQueryService(
                appUserRepository,
                studentProfileRepository,
                certificateRepository,
                experienceRepository,
                alumniProfileRepository,
                communityRepository,
                userConnectionRepository
        );
    }

    @Test
    void getStudentDetailRevealsConnectionsOnlyTeammateDetailsOnlyToConnectedPeers() {
        UUID ownerId = UUID.randomUUID();
        UUID connectedPeerId = UUID.randomUUID();
        UUID strangerId = UUID.randomUUID();

        AppUser owner = new AppUser();
        owner.setId(ownerId);
        owner.setFullName("Aarav Rao");
        owner.setEmail("aarav@biet.edu");
        owner.setRole(UserRole.STUDENT);
        owner.setAccountStatus(AccountStatus.ACTIVE);

        Branch branch = new Branch();
        branch.setCode("CS&E");
        branch.setName("Computer Science & Engineering");

        StudentProfile profile = new StudentProfile();
        profile.setUserId(ownerId);
        profile.setUser(owner);
        profile.setBranch(branch);
        profile.setLookingForTeam(true);
        profile.setPreferredTrack("AI & Sustainability");
        profile.setTeammateNote("Need backend dev");
        profile.setTeammateVisibility(TeammateVisibility.CONNECTIONS);
        profile.setTeammateBranches(List.of("CS&E"));

        when(studentProfileRepository.findWithUserAndBranchByUserId(ownerId)).thenReturn(Optional.of(profile));
        when(certificateRepository.findAllByStudentProfileUserIdOrderByCreatedAtDesc(ownerId)).thenReturn(List.of());
        when(experienceRepository.findAllByStudentProfileUserIdOrderByCreatedAtDesc(ownerId)).thenReturn(List.of());
        when(userConnectionRepository.areUsersConnected(ownerId, connectedPeerId)).thenReturn(true);
        when(userConnectionRepository.areUsersConnected(ownerId, strangerId)).thenReturn(false);

        VistaraUserPrincipal connectedViewer = new VistaraUserPrincipal(
                connectedPeerId, UUID.randomUUID(), "peer@biet.edu", UserRole.STUDENT, AccountStatus.ACTIVE
        );
        VistaraUserPrincipal strangerViewer = new VistaraUserPrincipal(
                strangerId, UUID.randomUUID(), "stranger@biet.edu", UserRole.STUDENT, AccountStatus.ACTIVE
        );

        var connectedDto = userQueryService.getStudentDetail(ownerId, connectedViewer);
        assertThat(connectedDto.lookingForTeam()).isTrue();
        assertThat(connectedDto.preferredTrack()).isEqualTo("AI & Sustainability");
        assertThat(connectedDto.teammateNote()).isEqualTo("Need backend dev");

        var strangerDto = userQueryService.getStudentDetail(ownerId, strangerViewer);
        assertThat(strangerDto.lookingForTeam()).isFalse();
        assertThat(strangerDto.preferredTrack()).isNull();
        assertThat(strangerDto.teammateNote()).isNull();
    }
}
