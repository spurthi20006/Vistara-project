package com.vistara.feed;

import com.vistara.admin.AuditLogService;
import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.community.Community;
import com.vistara.community.CommunityRepository;
import com.vistara.feed.dto.FeedDtos;
import com.vistara.meta.BranchRepository;
import com.vistara.notification.NotificationService;
import com.vistara.profile.AlumniProfile;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.security.VistaraUserPrincipal;
import com.vistara.storage.StorageService;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class FeedService {

    private final PostRepository postRepository;
    private final PostAudienceRepository audienceRepository;
    private final PostBranchTargetRepository branchTargetRepository;
    private final PostAttachmentRepository attachmentRepository;
    private final PostPinRepository pinRepository;
    private final PostLikeRepository likeRepository;
    private final PostCommentRepository commentRepository;
    private final AppUserRepository appUserRepository;
    private final StudentProfileRepository studentProfileRepository;
    private final AlumniProfileRepository alumniProfileRepository;
    private final CommunityRepository communityRepository;
    private final BranchRepository branchRepository;
    private final NotificationService notificationService;
    private final AuditLogService auditLogService;
    private final StorageService storageService;

    @Transactional(readOnly = true)
    public FeedDtos.FeedPageResponse getFeed(
            VistaraUserPrincipal viewer,
            PostType postTypeFilter,
            String search,
            int page,
            int size
    ) {
        List<Post> publishedPosts = postRepository.findAllByStatusOrderByCreatedAtDesc(PostStatus.PUBLISHED);
        if (publishedPosts.isEmpty()) {
            return new FeedDtos.FeedPageResponse(List.of(), Math.max(page, 0), clampSize(size), 0, 0);
        }

        List<UUID> postIds = publishedPosts.stream().map(Post::getId).toList();
        Map<UUID, PostAudience> audienceMap = audienceRepository.findAllByPostIdIn(postIds).stream()
                .collect(Collectors.toMap(PostAudience::getPostId, Function.identity()));
        Map<UUID, List<String>> branchesMap = branchTargetRepository.findAllByIdPostIdIn(postIds).stream()
                .collect(Collectors.groupingBy(
                        b -> b.getId().getPostId(),
                        Collectors.mapping(b -> b.getId().getBranchCode(), Collectors.toList())
                ));
        Map<UUID, PostPin> pinMap = pinRepository.findAllByPostIdIn(postIds).stream()
                .collect(Collectors.toMap(PostPin::getPostId, Function.identity()));

        String viewerBranch = resolveViewerBranchCode(viewer);
        String searchTerm = StringUtils.hasText(search) ? search.trim().toLowerCase() : null;

        List<Post> visible = publishedPosts.stream()
                .filter(p -> p.getAuthorUser().isActiveAndNotDeleted())
                .filter(p -> postTypeFilter == null || p.getPostType() == postTypeFilter)
                .filter(p -> isVisibleToViewer(p, audienceMap.get(p.getId()), branchesMap.getOrDefault(p.getId(), List.of()), viewer, viewerBranch))
                .filter(p -> matchesSearch(p, searchTerm))
                .sorted(feedComparator(pinMap))
                .toList();

        int safePage = Math.max(page, 0);
        int safeSize = clampSize(size);
        int fromIdx = Math.min(safePage * safeSize, visible.size());
        int toIdx = Math.min(fromIdx + safeSize, visible.size());
        List<Post> pageItems = visible.subList(fromIdx, toIdx);

        List<UUID> pageIds = pageItems.stream().map(Post::getId).toList();
        Map<UUID, List<PostAttachment>> attachmentsMap = pageIds.isEmpty() ? Map.of() :
                attachmentRepository.findAllByPostIdInOrderByCreatedAtAsc(pageIds).stream()
                        .collect(Collectors.groupingBy(a -> a.getPost().getId()));
        Map<UUID, List<PostComment>> commentsMap = pageIds.isEmpty() ? Map.of() :
                commentRepository.findAllByPostIdInOrderByCreatedAtAsc(pageIds).stream()
                        .collect(Collectors.groupingBy(c -> c.getPost().getId()));

        List<PostLike> pageLikes = pageIds.isEmpty() ? List.of() : likeRepository.findAllByIdPostIdIn(pageIds);
        Map<UUID, Long> likeCounts = pageLikes.stream()
                .collect(Collectors.groupingBy(l -> l.getId().getPostId(), Collectors.counting()));
        Set<UUID> likedByViewer = pageLikes.stream()
                .filter(l -> l.getId().getUserId().equals(viewer.appUserId()))
                .map(l -> l.getId().getPostId())
                .collect(Collectors.toSet());

        List<FeedDtos.PostResponse> responses = pageItems.stream()
                .map(p -> toPostResponse(
                        p,
                        audienceMap.get(p.getId()),
                        branchesMap.getOrDefault(p.getId(), List.of()),
                        attachmentsMap.getOrDefault(p.getId(), List.of()),
                        pinMap.get(p.getId()),
                        likeCounts.getOrDefault(p.getId(), 0L),
                        likedByViewer.contains(p.getId()),
                        commentsMap.getOrDefault(p.getId(), List.of()),
                        viewer
                ))
                .toList();

        int totalPages = (int) Math.ceil((double) visible.size() / safeSize);
        return new FeedDtos.FeedPageResponse(responses, safePage, safeSize, visible.size(), totalPages);
    }

    @Transactional(readOnly = true)
    public FeedDtos.PostResponse getPostById(UUID postId, VistaraUserPrincipal viewer) {
        Post post = requirePublishedPost(postId);
        PostAudience audience = audienceRepository.findById(postId).orElse(null);
        List<String> branches = branchTargetRepository.findAllByIdPostId(postId).stream()
                .map(b -> b.getId().getBranchCode())
                .toList();

        if (!isVisibleToViewer(post, audience, branches, viewer, resolveViewerBranchCode(viewer))) {
            throw new ForbiddenException("You do not have permission to view this post.");
        }
        return loadSinglePostResponse(post, viewer);
    }

    @Transactional
    public FeedDtos.PostResponse createAnnouncement(UUID adminUserId, FeedDtos.CreateAnnouncementRequest req) {
        AppUser admin = requireActiveUser(adminUserId);
        boolean allBranches = req.allBranches() || req.targetBranches() == null || req.targetBranches().isEmpty();
        List<String> validatedBranches = allBranches ? List.of() : validateBranchCodes(req.targetBranches());

        Post post = new Post();
        post.setPostType(PostType.ADMIN_ANNOUNCEMENT);
        post.setAuthorUser(admin);
        post.setTitle(req.title().trim());
        post.setContent(req.content().trim());
        post.setCategory(trimToNull(req.category()));
        post.setTags(sanitizeList(req.tags()));
        post.setScheduleLabel(trimToNull(req.scheduleLabel()));
        post.setLinkUrl(trimToNull(req.linkUrl()));
        post.setStatus(PostStatus.PUBLISHED);
        Post saved = postRepository.save(post);

        PostAudience audience = new PostAudience();
        audience.setPost(saved);
        audience.setTargetAudience(req.targetAudience());
        audience.setAllBranches(allBranches);
        audienceRepository.save(audience);

        if (!allBranches) {
            List<PostBranchTarget> branchTargets = validatedBranches.stream()
                    .map(code -> new PostBranchTarget(saved, code))
                    .toList();
            branchTargetRepository.saveAll(branchTargets);
        }

        saveAttachments(saved, req.attachments(), principalFromUser(admin));
        if (req.pinned()) {
            pinPostEntity(saved, admin);
        }

        notifyTargetedAudience(saved, admin, req.targetAudience(), allBranches, validatedBranches);

        auditLogService.record(
                adminUserId,
                "ANNOUNCEMENT_CREATED",
                "POST",
                saved.getId(),
                admin.getEmail(),
                admin.getRole().name(),
                null,
                Map.of(
                        "targetAudience", req.targetAudience().name(),
                        "allBranches", allBranches,
                        "branches", validatedBranches
                )
        );

        return loadSinglePostResponse(saved, principalFromUser(admin));
    }

    @Transactional
    public FeedDtos.PostResponse createAlumniPost(UUID alumniUserId, FeedDtos.CreateFeedPostRequest req) {
        AppUser alumni = requireActiveUser(alumniUserId);
        Post saved = createStandardPost(PostType.ALUMNI_POST, alumni, null, req);
        List<UUID> connectedPeers = notificationService.findConnectedPeerIds(alumniUserId);
        if (!connectedPeers.isEmpty()) {
            notificationService.notifyUsersBatch(
                    connectedPeers,
                    "FEED_POST",
                    truncateNotificationTitle(alumni.getFullName() + ": " + saved.getTitle()),
                    truncateNotificationDescription(saved.getContent()),
                    alumniUserId,
                    null,
                    "/home?postId=" + saved.getId()
            );
        }
        return loadSinglePostResponse(saved, principalFromUser(alumni));
    }

    @Transactional
    public FeedDtos.PostResponse createCommunityPost(UUID communityAccountUserId, FeedDtos.CreateFeedPostRequest req) {
        AppUser communityAccount = requireActiveUser(communityAccountUserId);
        Community community = communityRepository.findByAccountUserId(communityAccountUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Community linked to this account not found."));
        Post saved = createStandardPost(PostType.COMMUNITY_POST, communityAccount, community, req);
        List<UUID> memberIds = notificationService.findActiveApprovedStudentMemberIds(community.getId());
        if (!memberIds.isEmpty()) {
            notificationService.notifyUsersBatch(
                    memberIds,
                    "COMMUNITY_POST",
                    truncateNotificationTitle(community.getName() + ": " + saved.getTitle()),
                    truncateNotificationDescription(saved.getContent()),
                    communityAccountUserId,
                    community.getId(),
                    "/home?postId=" + saved.getId()
            );
        }
        return loadSinglePostResponse(saved, principalFromUser(communityAccount));
    }

    @Transactional
    public FeedDtos.PostResponse updatePost(
            UUID postId,
            VistaraUserPrincipal actor,
            FeedDtos.UpdatePostRequest req
    ) {
        Post post = requirePublishedPost(postId);
        if (!canEditPost(post, actor)) {
            throw new ForbiddenException("You do not have permission to edit this post.");
        }

        post.setTitle(req.title().trim());
        post.setContent(req.content().trim());
        post.setCategory(trimToNull(req.category()));
        post.setTags(sanitizeList(req.tags()));
        post.setScheduleLabel(trimToNull(req.scheduleLabel()));
        post.setLinkUrl(trimToNull(req.linkUrl()));
        Post saved = postRepository.save(post);

        if (post.getPostType() == PostType.ADMIN_ANNOUNCEMENT && req.targetAudience() != null) {
            boolean allBranches = Boolean.TRUE.equals(req.allBranches())
                    || req.targetBranches() == null
                    || req.targetBranches().isEmpty();
            List<String> validatedBranches = allBranches ? List.of() : validateBranchCodes(req.targetBranches());

            PostAudience audience = audienceRepository.findById(postId).orElseGet(() -> {
                PostAudience created = new PostAudience();
                created.setPost(saved);
                return created;
            });
            audience.setTargetAudience(req.targetAudience());
            audience.setAllBranches(allBranches);
            audienceRepository.save(audience);

            branchTargetRepository.deleteAllByIdPostId(postId);
            if (!allBranches) {
                branchTargetRepository.saveAll(
                        validatedBranches.stream().map(code -> new PostBranchTarget(saved, code)).toList()
                );
            }
        }

        List<String> removedStoragePaths = List.of();
        if (req.attachments() != null) {
            List<PostAttachment> oldAttachments = attachmentRepository.findAllByPostIdInOrderByCreatedAtAsc(List.of(postId));
            Set<String> keptPaths = req.attachments().stream()
                    .map(FeedDtos.AttachmentInput::storagePath)
                    .filter(StringUtils::hasText)
                    .map(String::trim)
                    .collect(Collectors.toSet());
            removedStoragePaths = oldAttachments.stream()
                    .map(PostAttachment::getStoragePath)
                    .filter(StringUtils::hasText)
                    .filter(p -> !keptPaths.contains(p))
                    .toList();
            attachmentRepository.deleteAllByPostId(postId);
            saveAttachments(saved, req.attachments(), actor);
        }

        if (saved.getPostType() == PostType.ADMIN_ANNOUNCEMENT && actor.role() == UserRole.ADMIN) {
            PostAudience updatedAudience = audienceRepository.findById(postId).orElse(null);
            List<String> updatedBranches = updatedAudience == null || updatedAudience.isAllBranches()
                    ? List.of()
                    : branchTargetRepository.findAllByIdPostId(postId).stream()
                            .map(b -> b.getId().getBranchCode())
                            .toList();
            Map<String, Object> auditDetails = new LinkedHashMap<>();
            auditDetails.put("postType", saved.getPostType().name());
            auditDetails.put("title", saved.getTitle());
            if (updatedAudience != null) {
                auditDetails.put("targetAudience", updatedAudience.getTargetAudience().name());
                auditDetails.put("allBranches", updatedAudience.isAllBranches());
                auditDetails.put("branches", updatedBranches);
            }
            auditLogService.record(
                    actor.appUserId(),
                    "ANNOUNCEMENT_UPDATED",
                    "POST",
                    saved.getId(),
                    saved.getAuthorUser().getEmail(),
                    saved.getAuthorUser().getRole().name(),
                    null,
                    auditDetails
            );
        }

        for (String removedPath : removedStoragePaths) {
            if (isPublicFeedStoragePath(removedPath)) {
                storageService.deleteObjectQuietly(false, removedPath);
            }
        }

        return loadSinglePostResponse(saved, actor);
    }

    @Transactional
    public void deletePost(UUID postId, VistaraUserPrincipal actor) {
        Post post = requirePublishedPost(postId);
        if (!canDeletePost(post, actor)) {
            throw new ForbiddenException("You do not have permission to delete this post.");
        }
        post.setStatus(PostStatus.DELETED);
        postRepository.save(post);
        List<PostAttachment> oldAttachments = attachmentRepository.findAllByPostIdInOrderByCreatedAtAsc(List.of(postId));
        for (PostAttachment att : oldAttachments) {
            if (isPublicFeedStoragePath(att.getStoragePath())) {
                storageService.deleteObjectQuietly(false, att.getStoragePath());
            }
        }

        if (actor.role() == UserRole.ADMIN) {
            if (post.getPostType() == PostType.ADMIN_ANNOUNCEMENT) {
                auditLogService.record(
                        actor.appUserId(),
                        "ANNOUNCEMENT_DELETED",
                        "POST",
                        post.getId(),
                        post.getAuthorUser().getEmail(),
                        post.getAuthorUser().getRole().name(),
                        post.getAuthorUser().getId().equals(actor.appUserId())
                                ? "Deleted by administrator"
                                : "Moderated by administrator",
                        Map.of("postType", post.getPostType().name(), "title", post.getTitle())
                );
            } else if (!post.getAuthorUser().getId().equals(actor.appUserId())) {
                auditLogService.record(
                        actor.appUserId(),
                        "POST_MODERATED_DELETED",
                        "POST",
                        post.getId(),
                        post.getAuthorUser().getEmail(),
                        post.getAuthorUser().getRole().name(),
                        "Moderated by administrator",
                        Map.of("postType", post.getPostType().name(), "title", post.getTitle())
                );
            }
        }
    }

    @Transactional
    public FeedDtos.PostResponse togglePin(UUID postId, VistaraUserPrincipal actor) {
        Post post = requirePublishedPost(postId);
        if (!canPinPost(post, actor)) {
            throw new ForbiddenException("You do not have permission to pin or unpin this post.");
        }

        AppUser actorUser = requireActiveUser(actor.appUserId());
        Optional<PostPin> existingPin = pinRepository.findById(postId);
        boolean nowPinned;
        if (existingPin.isPresent()) {
            pinRepository.delete(existingPin.get());
            nowPinned = false;
        } else {
            pinPostEntity(post, actorUser);
            nowPinned = true;
        }

        if (actor.role() == UserRole.ADMIN) {
            auditLogService.record(
                    actor.appUserId(),
                    nowPinned ? "POST_PINNED" : "POST_UNPINNED",
                    "POST",
                    post.getId(),
                    post.getAuthorUser().getEmail(),
                    post.getAuthorUser().getRole().name(),
                    null,
                    Map.of(
                            "postType", post.getPostType().name(),
                            "originalAuthorId", post.getAuthorUser().getId().toString(),
                            "title", post.getTitle(),
                            "pinned", nowPinned
                    )
            );
        }

        if (nowPinned && actor.role() == UserRole.ADMIN) {
            notifyAdminPinnedPost(post, actorUser);
        }

        return loadSinglePostResponse(post, actor);
    }

    @Transactional
    public Map<String, Object> toggleLike(UUID postId, VistaraUserPrincipal actor) {
        Post post = requirePublishedPost(postId);
        if (post.getPostType() == PostType.ADMIN_ANNOUNCEMENT) {
            throw new BadRequestException("LIKES_NOT_SUPPORTED", "Official announcements do not support likes.");
        }

        PostLike.PostLikeId likeId = new PostLike.PostLikeId(postId, actor.appUserId());
        boolean liked;
        if (likeRepository.existsByIdPostIdAndIdUserId(postId, actor.appUserId())) {
            likeRepository.deleteById(likeId);
            liked = false;
        } else {
            likeRepository.save(new PostLike(postId, actor.appUserId()));
            liked = true;
            UUID authorId = post.getAuthorUser().getId();
            String likeTargetUrl = "/home?postId=" + post.getId();
            if (!authorId.equals(actor.appUserId())
                    && !notificationService.existsForRecipientAndActorAndTarget(
                            authorId, List.of("FEED_POST", "ENGAGEMENT"), actor.appUserId(), likeTargetUrl)) {
                AppUser liker = requireActiveUser(actor.appUserId());
                notificationService.notifyUser(
                        authorId,
                        "FEED_POST",
                        truncateNotificationTitle(liker.getFullName() + " liked your post"),
                        truncateNotificationDescription(post.getTitle()),
                        actor.appUserId(),
                        post.getCommunity() != null ? post.getCommunity().getId() : null,
                        likeTargetUrl
                );
            }
        }

        long count = likeRepository.countByIdPostId(postId);
        return Map.of("postId", postId, "liked", liked, "likesCount", count);
    }

    @Transactional
    public FeedDtos.CommentDto addComment(UUID postId, VistaraUserPrincipal actor, FeedDtos.CreateCommentRequest req) {
        Post post = requirePublishedPost(postId);
        if (post.getPostType() == PostType.ADMIN_ANNOUNCEMENT) {
            throw new BadRequestException("COMMENTS_NOT_SUPPORTED", "Official announcements do not support comments.");
        }
        AppUser author = requireActiveUser(actor.appUserId());

        PostComment comment = new PostComment();
        comment.setPost(post);
        comment.setAuthorUser(author);
        comment.setBody(req.body().trim());

        PostComment savedComment = commentRepository.save(comment);
        UUID postAuthorId = post.getAuthorUser().getId();
        if (!postAuthorId.equals(author.getId())) {
            notificationService.notifyUser(
                    postAuthorId,
                    "FEED_POST",
                    truncateNotificationTitle(author.getFullName() + " commented on your post"),
                    truncateNotificationDescription(savedComment.getBody()),
                    author.getId(),
                    post.getCommunity() != null ? post.getCommunity().getId() : null,
                    "/home?postId=" + post.getId()
            );
        }
        return FeedDtos.CommentDto.from(savedComment);
    }

    @Transactional
    public void deleteComment(UUID postId, UUID commentId, VistaraUserPrincipal actor) {
        Post post = requirePublishedPost(postId);
        PostComment comment = commentRepository.findByIdAndPostId(commentId, postId)
                .orElseThrow(() -> new ResourceNotFoundException("Comment not found."));

        boolean isAdmin = actor.role() == UserRole.ADMIN;
        boolean isCommentAuthor = comment.getAuthorUser().getId().equals(actor.appUserId());
        boolean isPostAuthor = post.getAuthorUser().getId().equals(actor.appUserId());

        if (!isAdmin && !isCommentAuthor && !isPostAuthor) {
            throw new ForbiddenException("You do not have permission to delete this comment.");
        }
        commentRepository.delete(comment);
    }

    private Post createStandardPost(
            PostType postType,
            AppUser author,
            Community community,
            FeedDtos.CreateFeedPostRequest req
    ) {
        Post post = new Post();
        post.setPostType(postType);
        post.setAuthorUser(author);
        post.setCommunity(community);
        post.setTitle(req.title().trim());
        post.setContent(req.content().trim());
        post.setCategory(trimToNull(req.category()));
        post.setTags(sanitizeList(req.tags()));
        post.setScheduleLabel(trimToNull(req.scheduleLabel()));
        post.setLinkUrl(trimToNull(req.linkUrl()));
        post.setStatus(PostStatus.PUBLISHED);
        Post saved = postRepository.save(post);

        saveAttachments(saved, req.attachments(), principalFromUser(author));
        if (req.pinned()) {
            pinPostEntity(saved, author);
        }
        return saved;
    }

    private void saveAttachments(Post post, List<FeedDtos.AttachmentInput> inputs, VistaraUserPrincipal actor) {
        if (inputs == null || inputs.isEmpty()) {
            return;
        }
        List<PostAttachment> entities = inputs.stream().map(in -> {
            PostAttachment a = new PostAttachment();
            a.setPost(post);
            a.setAttachmentType(in.attachmentType());
            a.setFileName(trimToNull(in.fileName()));
            a.setMimeType(trimToNull(in.mimeType()));
            a.setSizeBytes(in.sizeBytes());
            String rawStoragePath = trimToNull(in.storagePath());
            if (rawStoragePath != null) {
                String validatedPath = StorageService.validateOwnedStoragePath(rawStoragePath, actor);
                a.setStoragePath(validatedPath);
                a.setUrl(isPublicFeedStoragePath(validatedPath)
                        ? storageService.buildPublicUrl(validatedPath)
                        : in.url().trim());
            } else {
                a.setStoragePath(null);
                a.setUrl(in.url().trim());
            }
            return a;
        }).toList();
        attachmentRepository.saveAll(entities);
    }

    private static boolean isPublicFeedStoragePath(String path) {
        return path != null && (path.startsWith("feed-images/") || path.startsWith("videos/"));
    }

    private void pinPostEntity(Post post, AppUser actor) {
        PostPin pin = new PostPin();
        pin.setPost(post);
        pin.setPinnedByUser(actor);
        pin.setPinnedAt(Instant.now());
        pinRepository.save(pin);
    }

    private void notifyTargetedAudience(
            Post announcement,
            AppUser admin,
            TargetAudience targetAudience,
            boolean allBranches,
            List<String> targetBranches
    ) {
        Set<UUID> recipientIds = resolveAudienceRecipientIds(targetAudience, allBranches, targetBranches);
        if (recipientIds.isEmpty()) {
            return;
        }

        notificationService.notifyUsersBatch(
                recipientIds,
                "OFFICIAL_ANNOUNCEMENT",
                truncateNotificationTitle("Official Announcement: " + announcement.getTitle()),
                truncateNotificationDescription(announcement.getContent()),
                admin.getId(),
                null,
                "/home"
        );
    }

    private void notifyAdminPinnedPost(Post post, AppUser admin) {
        String pinTargetUrl = "/home?postId=" + post.getId();
        if (notificationService.existsByTypeAndTargetUrl("POST_PINNED", pinTargetUrl)) {
            return;
        }

        Set<UUID> recipientIds;
        if (post.getPostType() == PostType.ADMIN_ANNOUNCEMENT) {
            PostAudience audience = audienceRepository.findById(post.getId()).orElse(null);
            TargetAudience targetAudience = audience != null ? audience.getTargetAudience() : TargetAudience.BOTH;
            boolean allBranches = audience == null || audience.isAllBranches();
            List<String> branches = allBranches
                    ? List.of()
                    : branchTargetRepository.findAllByIdPostId(post.getId()).stream()
                            .map(b -> b.getId().getBranchCode())
                            .toList();
            recipientIds = resolveAudienceRecipientIds(targetAudience, allBranches, branches);
        } else {
            recipientIds = resolveAudienceRecipientIds(TargetAudience.BOTH, true, List.of());
        }

        if (recipientIds.isEmpty()) {
            return;
        }

        notificationService.notifyUsersBatch(
                recipientIds,
                "POST_PINNED",
                truncateNotificationTitle("Pinned Post: " + post.getTitle()),
                truncateNotificationDescription(post.getContent()),
                admin.getId(),
                post.getCommunity() != null ? post.getCommunity().getId() : null,
                pinTargetUrl
        );
    }

    private Set<UUID> resolveAudienceRecipientIds(
            TargetAudience targetAudience,
            boolean allBranches,
            List<String> targetBranches
    ) {
        Set<UUID> recipientIds = new LinkedHashSet<>();

        if (targetAudience == TargetAudience.STUDENTS || targetAudience == TargetAudience.BOTH) {
            if (allBranches) {
                recipientIds.addAll(studentProfileRepository.findActiveStudentUserIds());
            } else if (!targetBranches.isEmpty()) {
                recipientIds.addAll(studentProfileRepository.findActiveStudentUserIdsByBranchCodes(targetBranches));
            }
        }
        if (targetAudience == TargetAudience.ALUMNI || targetAudience == TargetAudience.BOTH) {
            if (allBranches) {
                recipientIds.addAll(alumniProfileRepository.findActiveAlumniUserIds());
            } else if (!targetBranches.isEmpty()) {
                recipientIds.addAll(alumniProfileRepository.findActiveAlumniUserIdsByBranchCodes(targetBranches));
            }
        }
        return recipientIds;
    }

    private static String truncateNotificationTitle(String value) {
        if (value == null || value.length() <= 180) {
            return value;
        }
        return value.substring(0, 177) + "...";
    }

    private static String truncateNotificationDescription(String value) {
        if (value == null || value.length() <= 160) {
            return value;
        }
        return value.substring(0, 157) + "...";
    }

    private FeedDtos.PostResponse loadSinglePostResponse(Post post, VistaraUserPrincipal viewer) {
        PostAudience audience = audienceRepository.findById(post.getId()).orElse(null);
        List<String> branches = branchTargetRepository.findAllByIdPostId(post.getId()).stream()
                .map(b -> b.getId().getBranchCode())
                .toList();
        List<PostAttachment> attachments = attachmentRepository.findAllByPostIdOrderByCreatedAtAsc(post.getId());
        PostPin pin = pinRepository.findWithUserByPostId(post.getId()).orElse(null);
        long likesCount = likeRepository.countByIdPostId(post.getId());
        boolean likedByMe = likeRepository.existsByIdPostIdAndIdUserId(post.getId(), viewer.appUserId());
        List<PostComment> comments = commentRepository.findAllByPostIdOrderByCreatedAtAsc(post.getId());

        return toPostResponse(post, audience, branches, attachments, pin, likesCount, likedByMe, comments, viewer);
    }

    private FeedDtos.PostResponse toPostResponse(
            Post post,
            PostAudience audience,
            List<String> branches,
            List<PostAttachment> attachments,
            PostPin pin,
            long likesCount,
            boolean likedByMe,
            List<PostComment> comments,
            VistaraUserPrincipal viewer
    ) {
        String authorName = post.getPostType() == PostType.ADMIN_ANNOUNCEMENT
                ? "Vistara Administration"
                : post.getAuthorUser().getFullName();
        String authorRoleLabel = switch (post.getPostType()) {
            case ADMIN_ANNOUNCEMENT -> "Official Administration";
            case ALUMNI_POST -> "Alumni";
            case COMMUNITY_POST -> "Community";
        };

        boolean allBranches = audience == null || audience.isAllBranches();
        TargetAudience targetAudience = audience != null ? audience.getTargetAudience() : null;

        boolean pinnedByAdmin = pin != null
                && pin.getPinnedByUser() != null
                && pin.getPinnedByUser().getRole() == UserRole.ADMIN;

        return new FeedDtos.PostResponse(
                post.getId(),
                post.getPostType(),
                post.getAuthorUser().getId(),
                authorName,
                authorRoleLabel,
                post.getAuthorUser().getAvatarUrl(),
                post.getCommunity() != null ? post.getCommunity().getId() : null,
                post.getCommunity() != null ? post.getCommunity().getName() : null,
                post.getTitle(),
                post.getContent(),
                post.getCategory(),
                post.getTags(),
                post.getScheduleLabel(),
                post.getLinkUrl(),
                targetAudience,
                allBranches,
                allBranches ? List.of("ALL") : branches,
                attachments.stream().map(FeedDtos.AttachmentDto::from).toList(),
                pin != null,
                pin != null ? pin.getPinnedByUser().getId() : null,
                pin != null ? (pinnedByAdmin ? "Vistara Administration" : pin.getPinnedByUser().getFullName()) : null,
                pin != null ? pin.getPinnedAt() : null,
                pinnedByAdmin,
                likesCount,
                likedByMe,
                comments.size(),
                comments.stream().map(FeedDtos.CommentDto::from).toList(),
                canEditPost(post, viewer),
                canDeletePost(post, viewer),
                canPinPost(post, viewer),
                post.getCreatedAt(),
                post.getUpdatedAt()
        );
    }

    private static boolean isVisibleToViewer(
            Post post,
            PostAudience audience,
            List<String> targetBranches,
            VistaraUserPrincipal viewer,
            String viewerBranchCode
    ) {
        if (post.getPostType() != PostType.ADMIN_ANNOUNCEMENT) {
            return true;
        }
        if (viewer.role() == UserRole.ADMIN) {
            return true;
        }
        TargetAudience targetAudience = audience != null ? audience.getTargetAudience() : TargetAudience.BOTH;
        boolean allBranches = audience == null || audience.isAllBranches();

        if (viewer.role() == UserRole.STUDENT) {
            if (targetAudience != TargetAudience.STUDENTS && targetAudience != TargetAudience.BOTH) {
                return false;
            }
            return allBranches || (viewerBranchCode != null && targetBranches.contains(viewerBranchCode));
        }
        if (viewer.role() == UserRole.ALUMNI) {
            if (targetAudience != TargetAudience.ALUMNI && targetAudience != TargetAudience.BOTH) {
                return false;
            }
            return allBranches || (viewerBranchCode != null && targetBranches.contains(viewerBranchCode));
        }
        // COMMUNITY accounts only see BOTH + ALL-branch announcements
        return targetAudience == TargetAudience.BOTH && allBranches;
    }

    private static boolean canEditPost(Post post, VistaraUserPrincipal actor) {
        if (post.getPostType() == PostType.ADMIN_ANNOUNCEMENT) {
            return actor.role() == UserRole.ADMIN;
        }
        return post.getAuthorUser().getId().equals(actor.appUserId());
    }

    private static boolean canDeletePost(Post post, VistaraUserPrincipal actor) {
        return actor.role() == UserRole.ADMIN || canEditPost(post, actor);
    }

    private static boolean canPinPost(Post post, VistaraUserPrincipal actor) {
        return actor.role() == UserRole.ADMIN || post.getAuthorUser().getId().equals(actor.appUserId());
    }

    private static Comparator<Post> feedComparator(Map<UUID, PostPin> pinMap) {
        return (a, b) -> {
            int tierA = pinTier(a, pinMap.get(a.getId()));
            int tierB = pinTier(b, pinMap.get(b.getId()));
            if (tierA != tierB) {
                return Integer.compare(tierA, tierB);
            }
            if (tierA < 2) {
                Instant pinTimeA = pinMap.get(a.getId()).getPinnedAt();
                Instant pinTimeB = pinMap.get(b.getId()).getPinnedAt();
                int pinCmp = pinTimeB.compareTo(pinTimeA);
                if (pinCmp != 0) {
                    return pinCmp;
                }
            }
            return b.getCreatedAt().compareTo(a.getCreatedAt());
        };
    }

    private static int pinTier(Post post, PostPin pin) {
        if (pin == null) {
            return 2;
        }
        return post.getPostType() == PostType.ADMIN_ANNOUNCEMENT ? 0 : 1;
    }

    private String resolveViewerBranchCode(VistaraUserPrincipal viewer) {
        if (viewer.role() == UserRole.STUDENT) {
            return studentProfileRepository.findWithUserAndBranchByUserId(viewer.appUserId())
                    .map(sp -> sp.getBranch().getCode())
                    .orElse(null);
        }
        if (viewer.role() == UserRole.ALUMNI) {
            return alumniProfileRepository.findWithUserAndBranchByUserId(viewer.appUserId())
                    .map(ap -> ap.getBranch().getCode())
                    .orElse(null);
        }
        return null;
    }

    private List<String> validateBranchCodes(List<String> requestedCodes) {
        List<String> cleaned = sanitizeList(requestedCodes);
        for (String code : cleaned) {
            if (!branchRepository.existsById(code)) {
                throw new BadRequestException("INVALID_BRANCH", "Unknown branch code: " + code);
            }
        }
        return cleaned;
    }

    private Post requirePublishedPost(UUID postId) {
        return postRepository.findWithDetailsByIdAndStatus(postId, PostStatus.PUBLISHED)
                .orElseThrow(() -> new ResourceNotFoundException("Post not found."));
    }

    private AppUser requireActiveUser(UUID userId) {
        return appUserRepository.findById(userId)
                .filter(AppUser::isActiveAndNotDeleted)
                .orElseThrow(() -> new ResourceNotFoundException("Active user account not found."));
    }

    private static boolean matchesSearch(Post post, String searchTerm) {
        if (searchTerm == null) {
            return true;
        }
        if (post.getTitle().toLowerCase().contains(searchTerm) || post.getContent().toLowerCase().contains(searchTerm)) {
            return true;
        }
        return post.getAuthorUser().getFullName().toLowerCase().contains(searchTerm);
    }

    private static VistaraUserPrincipal principalFromUser(AppUser user) {
        return new VistaraUserPrincipal(user.getId(), user.getSupabaseUserId(), user.getEmail(), user.getRole(), AccountStatus.ACTIVE);
    }

    private static List<String> sanitizeList(List<String> items) {
        if (items == null) {
            return List.of();
        }
        return items.stream().filter(StringUtils::hasText).map(String::trim).distinct().toList();
    }

    private static String trimToNull(String value) {
        return StringUtils.hasText(value) ? value.trim() : null;
    }

    private static int clampSize(int size) {
        return size <= 0 ? 20 : Math.min(size, 100);
    }
}
