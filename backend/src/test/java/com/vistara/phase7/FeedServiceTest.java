package com.vistara.phase7;

import com.vistara.admin.AuditLogService;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.community.Community;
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
import com.vistara.storage.StorageService;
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
import static org.mockito.Mockito.never;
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
    @Mock private StorageService storageService;

    private FeedService feedService;

    @BeforeEach
    void setUp() {
        feedService = new FeedService(
                postRepository, audienceRepository, branchTargetRepository, attachmentRepository,
                pinRepository, likeRepository, commentRepository, appUserRepository,
                studentProfileRepository, alumniProfileRepository, communityRepository,
                branchRepository, notificationService, auditLogService, storageService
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

    @Test
    void createAnnouncementUsesTargetedQueriesAndBatchNotifications() {
        UUID adminId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID alumniId = UUID.randomUUID();
        AppUser admin = user(adminId, "admin@vistara.edu.in", "Admin", UserRole.ADMIN);

        when(appUserRepository.findById(adminId)).thenReturn(Optional.of(admin));
        when(branchRepository.existsById("CS&E")).thenReturn(true);
        when(postRepository.save(any(Post.class))).thenAnswer(inv -> {
            Post saved = inv.getArgument(0);
            saved.setId(UUID.randomUUID());
            saved.setCreatedAt(Instant.now());
            saved.setUpdatedAt(Instant.now());
            return saved;
        });
        when(studentProfileRepository.findActiveStudentUserIdsByBranchCodes(List.of("CS&E")))
                .thenReturn(List.of(studentId));
        when(alumniProfileRepository.findActiveAlumniUserIdsByBranchCodes(List.of("CS&E")))
                .thenReturn(List.of(alumniId));

        FeedDtos.CreateAnnouncementRequest req = new FeedDtos.CreateAnnouncementRequest(
                "Placement Drive",
                "CS&E placement briefing at 10 AM.",
                "Placements",
                List.of("placements"),
                null,
                null,
                TargetAudience.BOTH,
                false,
                List.of("CS&E"),
                List.of(),
                false
        );

        feedService.createAnnouncement(adminId, req);

        verify(studentProfileRepository, never()).findAll();
        verify(alumniProfileRepository, never()).findAll();
        verify(notificationService).notifyUsersBatch(
                eq(new java.util.LinkedHashSet<>(List.of(studentId, alumniId))),
                eq("OFFICIAL_ANNOUNCEMENT"),
                eq("Official Announcement: Placement Drive"),
                eq("CS&E placement briefing at 10 AM."),
                eq(adminId),
                eq(null),
                eq("/home")
        );
    }

    @Test
    void homeFeedTriggersCoverAlumniPostCommunityPostLikesCommentsAndPinDeduplication() {
        UUID alumniId = UUID.randomUUID();
        UUID connectedStudentId = UUID.randomUUID();
        UUID commUserId = UUID.randomUUID();
        UUID communityId = UUID.randomUUID();
        UUID adminId = UUID.randomUUID();

        AppUser alumni = user(alumniId, "alum@biet.edu", "Priya", UserRole.ALUMNI);
        AppUser connected = user(connectedStudentId, "stud@biet.edu", "Kabir", UserRole.STUDENT);
        AppUser commUser = user(commUserId, "club@biet.edu", "IEEE", UserRole.COMMUNITY);
        AppUser admin = user(adminId, "admin@vistara.edu.in", "Admin", UserRole.ADMIN);

        Community community = new Community();
        community.setId(communityId);
        community.setName("IEEE Club");
        community.setAccountUser(commUser);

        when(appUserRepository.findById(alumniId)).thenReturn(Optional.of(alumni));
        when(appUserRepository.findById(connectedStudentId)).thenReturn(Optional.of(connected));
        when(appUserRepository.findById(commUserId)).thenReturn(Optional.of(commUser));
        when(appUserRepository.findById(adminId)).thenReturn(Optional.of(admin));
        when(communityRepository.findByAccountUserId(commUserId)).thenReturn(Optional.of(community));
        when(postRepository.save(any(Post.class))).thenAnswer(inv -> {
            Post p = inv.getArgument(0);
            if (p.getId() == null) p.setId(UUID.randomUUID());
            p.setCreatedAt(Instant.now());
            p.setUpdatedAt(Instant.now());
            return p;
        });

        // 1. Alumni post notifies connected peers with FEED_POST
        when(notificationService.findConnectedPeerIds(alumniId)).thenReturn(List.of(connectedStudentId));
        var alumniPostResp = feedService.createAlumniPost(alumniId, new FeedDtos.CreateFeedPostRequest(
                "Alumni Note", "Tips for interviews.", null, null, null, null, List.of(), false
        ));
        verify(notificationService).notifyUsersBatch(
                eq(List.of(connectedStudentId)),
                eq("FEED_POST"),
                any(),
                any(),
                eq(alumniId),
                eq(null),
                eq("/home?postId=" + alumniPostResp.id())
        );

        // 2. Community post notifies active student members with COMMUNITY_POST
        when(notificationService.findActiveApprovedStudentMemberIds(communityId)).thenReturn(List.of(connectedStudentId));
        var commPostResp = feedService.createCommunityPost(commUserId, new FeedDtos.CreateFeedPostRequest(
                "Club Meetup", "Join us Friday.", null, null, null, null, List.of(), false
        ));
        verify(notificationService).notifyUsersBatch(
                eq(List.of(connectedStudentId)),
                eq("COMMUNITY_POST"),
                any(),
                any(),
                eq(commUserId),
                eq(communityId),
                eq("/home?postId=" + commPostResp.id())
        );

        // 3. Like & comment on alumni post notify author with FEED_POST (and re-like deduplicates)
        Post alumniPost = post(alumniPostResp.id(), PostType.ALUMNI_POST, alumni, "Alumni Note", Instant.now());
        when(postRepository.findWithDetailsByIdAndStatus(alumniPost.getId(), PostStatus.PUBLISHED))
                .thenReturn(Optional.of(alumniPost));
        when(likeRepository.existsByIdPostIdAndIdUserId(alumniPost.getId(), connectedStudentId)).thenReturn(false);
        when(notificationService.existsForRecipientAndActorAndTarget(
                eq(alumniId), any(), eq(connectedStudentId), eq("/home?postId=" + alumniPost.getId())
        )).thenReturn(false, true);
        when(commentRepository.save(any(PostComment.class))).thenAnswer(inv -> {
            PostComment c = inv.getArgument(0);
            c.setId(UUID.randomUUID());
            c.setCreatedAt(Instant.now());
            return c;
        });

        feedService.toggleLike(alumniPost.getId(), principal(connectedStudentId, UserRole.STUDENT));
        feedService.toggleLike(alumniPost.getId(), principal(connectedStudentId, UserRole.STUDENT));
        feedService.addComment(alumniPost.getId(), principal(connectedStudentId, UserRole.STUDENT), new FeedDtos.CreateCommentRequest("Helpful!"));

        verify(notificationService, org.mockito.Mockito.times(2)).notifyUser(
                eq(alumniId), eq("FEED_POST"), any(), any(), eq(connectedStudentId), eq(null), eq("/home?postId=" + alumniPost.getId())
        );

        // 4. Admin pin notifies once on unpinned -> pinned, and skips duplicate on unpin -> re-pin
        when(pinRepository.findById(alumniPost.getId())).thenReturn(Optional.empty());
        when(studentProfileRepository.findActiveStudentUserIds()).thenReturn(List.of(connectedStudentId));
        when(alumniProfileRepository.findActiveAlumniUserIds()).thenReturn(List.of(alumniId));
        when(notificationService.existsByTypeAndTargetUrl("POST_PINNED", "/home?postId=" + alumniPost.getId()))
                .thenReturn(false, true);

        feedService.togglePin(alumniPost.getId(), principal(adminId, UserRole.ADMIN));
        feedService.togglePin(alumniPost.getId(), principal(adminId, UserRole.ADMIN));
        verify(notificationService, org.mockito.Mockito.times(1)).notifyUsersBatch(
                any(), eq("POST_PINNED"), any(), any(), eq(adminId), eq(null), eq("/home?postId=" + alumniPost.getId())
        );
    }

    @Test
    void postResponseExposesPinnedByAdminDistinguishingAdminFromNonAdminPins() {
        UUID adminId = UUID.randomUUID();
        UUID alumniId = UUID.randomUUID();
        AppUser admin = user(adminId, "admin@vistara.edu.in", "Admin", UserRole.ADMIN);
        AppUser alumni = user(alumniId, "alum@biet.edu", "Priya Nair", UserRole.ALUMNI);

        Post adminPinnedPost = post(UUID.randomUUID(), PostType.ALUMNI_POST, alumni, "Admin Pinned", Instant.now());
        PostPin adminPin = new PostPin();
        adminPin.setPostId(adminPinnedPost.getId());
        adminPin.setPost(adminPinnedPost);
        adminPin.setPinnedByUser(admin);
        adminPin.setPinnedAt(Instant.now());

        Post selfPinnedPost = post(UUID.randomUUID(), PostType.ALUMNI_POST, alumni, "Self Pinned", Instant.now().minusSeconds(10));
        PostPin alumniPin = new PostPin();
        alumniPin.setPostId(selfPinnedPost.getId());
        alumniPin.setPost(selfPinnedPost);
        alumniPin.setPinnedByUser(alumni);
        alumniPin.setPinnedAt(Instant.now().minusSeconds(10));

        when(postRepository.findAllByStatusOrderByCreatedAtDesc(PostStatus.PUBLISHED))
                .thenReturn(List.of(adminPinnedPost, selfPinnedPost));
        when(audienceRepository.findAllByPostIdIn(any())).thenReturn(List.of());
        when(branchTargetRepository.findAllByIdPostIdIn(any())).thenReturn(List.of());
        when(pinRepository.findAllByPostIdIn(any())).thenReturn(List.of(adminPin, alumniPin));
        when(attachmentRepository.findAllByPostIdInOrderByCreatedAtAsc(any())).thenReturn(List.of());
        when(commentRepository.findAllByPostIdInOrderByCreatedAtAsc(any())).thenReturn(List.of());
        when(likeRepository.findAllByIdPostIdIn(any())).thenReturn(List.of());

        var feed = feedService.getFeed(principal(UUID.randomUUID(), UserRole.STUDENT), null, null, 0, 20);
        assertThat(feed.content()).hasSize(2);
        assertThat(feed.content().get(0).pinnedByAdmin()).isTrue();
        assertThat(feed.content().get(0).pinnedByName()).isEqualTo("Vistara Administration");
        assertThat(feed.content().get(0).authorName()).isEqualTo("Priya Nair");
        assertThat(feed.content().get(1).pinnedByAdmin()).isFalse();
        assertThat(feed.content().get(1).pinnedByName()).isEqualTo("Priya Nair");
    }

    @Test
    void adminAnnouncementEditDeleteAndSelfPinUnpinRecordAuditLogsWithoutBreakingModerationAudit() {
        UUID adminId = UUID.randomUUID();
        UUID alumniId = UUID.randomUUID();
        AppUser admin = user(adminId, "admin@vistara.edu.in", "Admin", UserRole.ADMIN);
        AppUser alumni = user(alumniId, "alum@biet.edu", "Priya Nair", UserRole.ALUMNI);
        VistaraUserPrincipal adminPrincipal = principal(adminId, UserRole.ADMIN);

        Post announcement = post(UUID.randomUUID(), PostType.ADMIN_ANNOUNCEMENT, admin, "Exam Notice", Instant.now());
        PostAudience audience = new PostAudience();
        audience.setPostId(announcement.getId());
        audience.setPost(announcement);
        audience.setTargetAudience(TargetAudience.STUDENTS);
        audience.setAllBranches(true);

        when(postRepository.findWithDetailsByIdAndStatus(announcement.getId(), PostStatus.PUBLISHED))
                .thenReturn(Optional.of(announcement));
        when(postRepository.save(any(Post.class))).thenAnswer(inv -> inv.getArgument(0));
        when(audienceRepository.findById(announcement.getId())).thenReturn(Optional.of(audience));
        when(appUserRepository.findById(adminId)).thenReturn(Optional.of(admin));
        when(attachmentRepository.findAllByPostIdOrderByCreatedAtAsc(announcement.getId())).thenReturn(List.of());
        when(commentRepository.findAllByPostIdOrderByCreatedAtAsc(announcement.getId())).thenReturn(List.of());

        // 1. Editing an ADMIN_ANNOUNCEMENT records ANNOUNCEMENT_UPDATED
        feedService.updatePost(
                announcement.getId(),
                adminPrincipal,
                new FeedDtos.UpdatePostRequest("Exam Notice Updated", "Updated content.", null, List.of(), null, null, TargetAudience.STUDENTS, true, List.of(), List.of())
        );
        verify(auditLogService).record(
                eq(adminId), eq("ANNOUNCEMENT_UPDATED"), eq("POST"), eq(announcement.getId()),
                eq(admin.getEmail()), eq("ADMIN"), eq(null), any()
        );

        // 2. Failed edit (unauthorized alumni) does not record audit log
        assertThatThrownBy(() -> feedService.updatePost(
                announcement.getId(),
                principal(alumniId, UserRole.ALUMNI),
                new FeedDtos.UpdatePostRequest("Hack", "Nope", null, List.of(), null, null, null, null, null, List.of())
        )).isInstanceOf(ForbiddenException.class);
        verify(auditLogService, org.mockito.Mockito.times(1)).record(
                any(), eq("ANNOUNCEMENT_UPDATED"), any(), any(), any(), any(), any(), any()
        );

        // 3. Admin self-pin & self-unpin of own announcement record POST_PINNED and POST_UNPINNED
        PostPin existingPin = new PostPin();
        existingPin.setPostId(announcement.getId());
        existingPin.setPost(announcement);
        existingPin.setPinnedByUser(admin);
        when(pinRepository.findById(announcement.getId())).thenReturn(Optional.empty(), Optional.of(existingPin));
        when(pinRepository.findWithUserByPostId(announcement.getId())).thenReturn(Optional.of(existingPin), Optional.empty());

        feedService.togglePin(announcement.getId(), adminPrincipal);
        feedService.togglePin(announcement.getId(), adminPrincipal);
        verify(auditLogService).record(
                eq(adminId), eq("POST_PINNED"), eq("POST"), eq(announcement.getId()),
                eq(admin.getEmail()), eq("ADMIN"), eq(null), any()
        );
        verify(auditLogService).record(
                eq(adminId), eq("POST_UNPINNED"), eq("POST"), eq(announcement.getId()),
                eq(admin.getEmail()), eq("ADMIN"), eq(null), any()
        );

        // 4. Admin deleting own announcement records ANNOUNCEMENT_DELETED; moderating alumni post records POST_MODERATED_DELETED
        feedService.deletePost(announcement.getId(), adminPrincipal);
        verify(auditLogService).record(
                eq(adminId), eq("ANNOUNCEMENT_DELETED"), eq("POST"), eq(announcement.getId()),
                eq(admin.getEmail()), eq("ADMIN"), eq("Deleted by administrator"), any()
        );

        Post alumniPost = post(UUID.randomUUID(), PostType.ALUMNI_POST, alumni, "Alumni Post", Instant.now());
        when(postRepository.findWithDetailsByIdAndStatus(alumniPost.getId(), PostStatus.PUBLISHED))
                .thenReturn(Optional.of(alumniPost));
        feedService.deletePost(alumniPost.getId(), adminPrincipal);
        verify(auditLogService).record(
                eq(adminId), eq("POST_MODERATED_DELETED"), eq("POST"), eq(alumniPost.getId()),
                eq(alumni.getEmail()), eq("ALUMNI"), eq("Moderated by administrator"), any()
        );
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
