package com.vistara.phase7;

import com.vistara.admin.AuditLogService;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.community.CommunityRepository;
import com.vistara.feed.*;
import com.vistara.feed.dto.FeedDtos;
import com.vistara.meta.Branch;
import com.vistara.meta.BranchRepository;
import com.vistara.notification.NotificationService;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.security.VistaraUserPrincipal;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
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
class FeedServiceTest {

    @Mock private PostRepository postRepository;
    @Mock private PostAudienceRepository audienceRepository;
    @Mock private PostBranchTargetRepository branchTargetRepository;
    @Mock private PostAttachmentRepository attachmentRepository;
    @Mock private PostPinRepository pinRepository;
    @Mock private PostLikeRepository likeRepository;
    @Mock private PostCommentRepository commentRepository;
    @Mock private AppUserRepository appUserRepository;
    @Mock private StudentProfileRepository studentProfileRepository;
    @Mock private AlumniProfileRepository alumniProfileRepository;
    @Mock private CommunityRepository communityRepository;
    @Mock private BranchRepository branchRepository;
    @Mock private NotificationService notificationService;
    @Mock private AuditLogService auditLogService;

    private FeedService feedService;

    @BeforeEach
    void setUp() {
        feedService = new FeedService(
                postRepository, audienceRepository, branchTargetRepository, attachmentRepository,
                pinRepository, likeRepository, commentRepository, appUserRepository,
                studentProfileRepository, alumniProfileRepository, communityRepository,
                branchRepository, notificationService, auditLogService
        );
    }

    @Test
    void enforcesAudienceBranchVisibilityAndThreeTierPinSorting() {
        UUID adminId = UUID.randomUUID();
        UUID alumniId = UUID.randomUUID();
        UUID cseStudentId = UUID.randomUUID();
        UUID eceStudentId = UUID.randomUUID();

        AppUser admin = user(adminId, "admin@vistara.edu.in", "Admin", UserRole.ADMIN);
        AppUser alumni = user(alumniId, "alum@biet.edu", "Alumni Author", UserRole.ALUMNI);

        // Post 1: Official Announcement for STUDENTS in CS&E (pinned -> Tier 0)
        Post cseAnnouncement = post(UUID.randomUUID(), PostType.ADMIN_ANNOUNCEMENT, admin, "CS&E Briefing", Instant.now().minusSeconds(300));
        PostAudience cseAud = new PostAudience();
        cseAud.setPostId(cseAnnouncement.getId());
        cseAud.setTargetAudience(TargetAudience.STUDENTS);
        cseAud.setAllBranches(false);
        PostBranchTarget cseTarget = new PostBranchTarget(cseAnnouncement, "CS&E");
        PostPin tier0Pin = new PostPin();
        tier0Pin.setPostId(cseAnnouncement.getId());
        tier0Pin.setPost(cseAnnouncement);
        tier0Pin.setPinnedByUser(admin);
        tier0Pin.setPinnedAt(Instant.now().minusSeconds(100));

        // Post 2: Alumni Post (pinned -> Tier 1, even if pinned more recently than Tier 0!)
        Post alumniPinned = post(UUID.randomUUID(), PostType.ALUMNI_POST, alumni, "Pinned Alumni Post", Instant.now().minusSeconds(200));
        PostPin tier1Pin = new PostPin();
        tier1Pin.setPostId(alumniPinned.getId());
        tier1Pin.setPost(alumniPinned);
        tier1Pin.setPinnedByUser(admin);
        tier1Pin.setPinnedAt(Instant.now().minusSeconds(10));

        // Post 3: Unpinned Alumni Post (newest -> Tier 2)
        Post alumniUnpinned = post(UUID.randomUUID(), PostType.ALUMNI_POST, alumni, "Recent Alumni Post", Instant.now());

        when(postRepository.findAllByStatusOrderByCreatedAtDesc(PostStatus.PUBLISHED))
                .thenReturn(List.of(alumniUnpinned, alumniPinned, cseAnnouncement));
        when(audienceRepository.findAllByPostIdIn(any())).thenReturn(List.of(cseAud));
        when(branchTargetRepository.findAllByIdPostIdIn(any())).thenReturn(List.of(cseTarget));
        when(pinRepository.findAllByPostIdIn(any())).thenReturn(List.of(tier0Pin, tier1Pin));
        when(attachmentRepository.findAllByPostIdInOrderByCreatedAtAsc(any())).thenReturn(List.of());
        when(commentRepository.findAllByPostIdInOrderByCreatedAtAsc(any())).thenReturn(List.of());
        when(likeRepository.findAllByIdPostIdIn(any())).thenReturn(List.of());

        StudentProfile cseProfile = studentWithBranch(cseStudentId, "CS&E");
        StudentProfile eceProfile = studentWithBranch(eceStudentId, "EC&E");
        when(studentProfileRepository.findWithUserAndBranchByUserId(cseStudentId)).thenReturn(Optional.of(cseProfile));
        when(studentProfileRepository.findWithUserAndBranchByUserId(eceStudentId)).thenReturn(Optional.of(eceProfile));

        VistaraUserPrincipal cseViewer = principal(cseStudentId, UserRole.STUDENT);
        var cseFeed = feedService.getFeed(cseViewer, null, null, 0, 20);
        assertThat(cseFeed.content()).extracting(FeedDtos.PostResponse::title)
                .containsExactly("CS&E Briefing", "Pinned Alumni Post", "Recent Alumni Post");

        VistaraUserPrincipal eceViewer = principal(eceStudentId, UserRole.STUDENT);
        var eceFeed = feedService.getFeed(eceViewer, null, null, 0, 20);
        assertThat(eceFeed.content()).extracting(FeedDtos.PostResponse::title)
                .containsExactly("Pinned Alumni Post", "Recent Alumni Post");

        VistaraUserPrincipal commViewer = principal(UUID.randomUUID(), UserRole.COMMUNITY);
        var commFeed = feedService.getFeed(commViewer, null, null, 0, 20);
        assertThat(commFeed.content()).extracting(FeedDtos.PostResponse::title)
                .containsExactly("Pinned Alumni Post", "Recent Alumni Post");
    }

    @Test
    void adminPinPreservesOriginalAuthorAndAdminCannotEditAlumniPostContent() {
        UUID adminId = UUID.randomUUID();
        UUID alumniId = UUID.randomUUID();
        AppUser admin = user(adminId, "admin@vistara.edu.in", "Admin", UserRole.ADMIN);
        AppUser alumni = user(alumniId, "alum@biet.edu", "Priya Nair", UserRole.ALUMNI);
        Post alumniPost = post(UUID.randomUUID(), PostType.ALUMNI_POST, alumni, "Mentorship Note", Instant.now());

        when(postRepository.findWithDetailsByIdAndStatus(alumniPost.getId(), PostStatus.PUBLISHED))
                .thenReturn(Optional.of(alumniPost));
        when(appUserRepository.findById(adminId)).thenReturn(Optional.of(admin));
        when(pinRepository.findById(alumniPost.getId())).thenReturn(Optional.empty());
        when(pinRepository.findWithUserByPostId(alumniPost.getId())).thenReturn(Optional.empty());

        VistaraUserPrincipal adminPrincipal = principal(adminId, UserRole.ADMIN);

        // Admin cannot edit Alumni post content
        assertThatThrownBy(() -> feedService.updatePost(
                alumniPost.getId(),
                adminPrincipal,
                new FeedDtos.UpdatePostRequest("Hijacked", "Body", null, null, null, null, null, null, null, null)
        )).isInstanceOf(ForbiddenException.class);

        // Admin pins Alumni post while preserving original author
        var pinnedResponse = feedService.togglePin(alumniPost.getId(), adminPrincipal);
        assertThat(pinnedResponse.authorUserId()).isEqualTo(alumniId);
        assertThat(pinnedResponse.authorName()).isEqualTo("Priya Nair");
        verify(pinRepository).save(any(PostPin.class));
        verify(auditLogService).record(eq(adminId), eq("POST_PINNED"), eq("POST"), eq(alumniPost.getId()), any(), eq("ALUMNI"), any(), any());
    }

    private static AppUser user(UUID id, String email, String name, UserRole role) {
        AppUser u = new AppUser();
        u.setId(id);
        u.setSupabaseUserId(UUID.randomUUID());
        u.setEmail(email);
        u.setFullName(name);
        u.setRole(role);
        u.setAccountStatus(AccountStatus.ACTIVE);
        return u;
    }

    private static Post post(UUID id, PostType type, AppUser author, String title, Instant createdAt) {
        Post p = new Post();
        p.setId(id);
        p.setPostType(type);
        p.setAuthorUser(author);
        p.setTitle(title);
        p.setContent("Content for " + title);
        p.setStatus(PostStatus.PUBLISHED);
        p.setCreatedAt(createdAt);
        p.setUpdatedAt(createdAt);
        return p;
    }

    private static StudentProfile studentWithBranch(UUID id, String branchCode) {
        Branch b = new Branch();
        b.setCode(branchCode);
        b.setName(branchCode);
        StudentProfile sp = new StudentProfile();
        sp.setUserId(id);
        sp.setBranch(b);
        return sp;
    }

    private static VistaraUserPrincipal principal(UUID id, UserRole role) {
        return new VistaraUserPrincipal(id, UUID.randomUUID(), "user@biet.edu", role, AccountStatus.ACTIVE);
    }
}
