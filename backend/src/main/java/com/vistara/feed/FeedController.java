package com.vistara.feed;

import com.vistara.feed.dto.FeedDtos;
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

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/posts")
@RequiredArgsConstructor
@Tag(name = "Shared Home Feed & Announcements", description = "Unified feed for Admin announcements, Alumni posts, and Community updates")
public class FeedController {

    private final FeedService feedService;

    @GetMapping
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')")
    @Operation(summary = "Get role- and branch-filtered shared Home Feed")
    public ResponseEntity<FeedDtos.FeedPageResponse> getFeed(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestParam(required = false) PostType postType,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(feedService.getFeed(principal, postType, search, page, size));
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')")
    @Operation(summary = "Get post detail (enforces announcement targeting)")
    public ResponseEntity<FeedDtos.PostResponse> getPostById(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(feedService.getPostById(id, principal));
    }

    @PostMapping("/announcements")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Create an official Admin announcement with audience and branch targeting")
    public ResponseEntity<FeedDtos.PostResponse> createAnnouncement(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody FeedDtos.CreateAnnouncementRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(feedService.createAnnouncement(principal.appUserId(), request));
    }

    @PostMapping("/alumni")
    @PreAuthorize("hasRole('ALUMNI')")
    @Operation(summary = "Create an Alumni feed post (Students cannot create feed posts)")
    public ResponseEntity<FeedDtos.PostResponse> createAlumniPost(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody FeedDtos.CreateFeedPostRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(feedService.createAlumniPost(principal.appUserId(), request));
    }

    @PostMapping("/community")
    @PreAuthorize("hasRole('COMMUNITY')")
    @Operation(summary = "Create a Community update post")
    public ResponseEntity<FeedDtos.PostResponse> createCommunityPost(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody FeedDtos.CreateFeedPostRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(feedService.createCommunityPost(principal.appUserId(), request));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('ALUMNI', 'COMMUNITY', 'ADMIN')")
    @Operation(summary = "Update own post (Admin can only edit official announcements)")
    public ResponseEntity<FeedDtos.PostResponse> updatePost(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody FeedDtos.UpdatePostRequest request
    ) {
        return ResponseEntity.ok(feedService.updatePost(id, principal, request));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('ALUMNI', 'COMMUNITY', 'ADMIN')")
    @Operation(summary = "Delete own post or moderate post as Admin")
    public ResponseEntity<Void> deletePost(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        feedService.deletePost(id, principal);
        return ResponseEntity.noContent().build();
    }

    @PatchMapping("/{id}/pin")
    @PreAuthorize("hasAnyRole('ALUMNI', 'COMMUNITY', 'ADMIN')")
    @Operation(summary = "Toggle pin on own post or any post as Admin while preserving original author")
    public ResponseEntity<FeedDtos.PostResponse> togglePin(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(feedService.togglePin(id, principal));
    }

    @PostMapping("/{id}/like")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY')")
    @Operation(summary = "Toggle like on an Alumni or Community post")
    public ResponseEntity<Map<String, Object>> toggleLike(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(feedService.toggleLike(id, principal));
    }

    @PostMapping("/{id}/comments")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')")
    @Operation(summary = "Add comment to an Alumni or Community post")
    public ResponseEntity<FeedDtos.CommentDto> addComment(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody FeedDtos.CreateCommentRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(feedService.addComment(id, principal, request));
    }

    @DeleteMapping("/{id}/comments/{commentId}")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')")
    @Operation(summary = "Delete comment (permitted for Admin, comment author, or post author)")
    public ResponseEntity<Void> deleteComment(
            @PathVariable UUID id,
            @PathVariable UUID commentId,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        feedService.deleteComment(id, commentId, principal);
        return ResponseEntity.noContent().build();
    }
}
