package com.vistara.feed.dto;

import com.vistara.feed.AttachmentType;
import com.vistara.feed.PostAttachment;
import com.vistara.feed.PostComment;
import com.vistara.feed.PostType;
import com.vistara.feed.TargetAudience;
import com.vistara.user.UserRole;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class FeedDtos {

    private FeedDtos() {
    }

    public record AttachmentInput(
            @NotNull AttachmentType attachmentType,
            @Size(max = 255) String fileName,
            @Size(max = 120) String mimeType,
            Long sizeBytes,
            String storagePath,
            @NotBlank String url
    ) {
    }

    public record AttachmentDto(
            UUID id,
            AttachmentType attachmentType,
            String fileName,
            String mimeType,
            Long sizeBytes,
            String storagePath,
            String url
    ) {
        public static AttachmentDto from(PostAttachment a) {
            return new AttachmentDto(
                    a.getId(), a.getAttachmentType(), a.getFileName(),
                    a.getMimeType(), a.getSizeBytes(), a.getStoragePath(), a.getUrl()
            );
        }
    }

    public record CommentDto(
            UUID id,
            UUID authorUserId,
            String authorName,
            String authorRoleLabel,
            String authorAvatarUrl,
            String body,
            Instant createdAt
    ) {
        public static CommentDto from(PostComment c) {
            String roleLabel = c.getAuthorUser().getRole() == UserRole.ADMIN
                    ? "Official Administration"
                    : c.getAuthorUser().getRole().name();
            String authorName = c.getAuthorUser().getRole() == UserRole.ADMIN
                    ? "Vistara Administration"
                    : c.getAuthorUser().getFullName();
            return new CommentDto(
                    c.getId(),
                    c.getAuthorUser().getId(),
                    authorName,
                    roleLabel,
                    c.getAuthorUser().getAvatarUrl(),
                    c.getBody(),
                    c.getCreatedAt()
            );
        }
    }

    public record CreateAnnouncementRequest(
            @NotBlank @Size(max = 200) String title,
            @NotBlank @Size(max = 5000) String content,
            @Size(max = 80) String category,
            List<String> tags,
            @Size(max = 180) String scheduleLabel,
            String linkUrl,
            @NotNull TargetAudience targetAudience,
            boolean allBranches,
            List<String> targetBranches,
            @Valid List<AttachmentInput> attachments,
            boolean pinned
    ) {
    }

    public record CreateFeedPostRequest(
            @NotBlank @Size(max = 200) String title,
            @NotBlank @Size(max = 5000) String content,
            @Size(max = 80) String category,
            List<String> tags,
            @Size(max = 180) String scheduleLabel,
            String linkUrl,
            @Valid List<AttachmentInput> attachments,
            boolean pinned
    ) {
    }

    public record UpdatePostRequest(
            @NotBlank @Size(max = 200) String title,
            @NotBlank @Size(max = 5000) String content,
            @Size(max = 80) String category,
            List<String> tags,
            @Size(max = 180) String scheduleLabel,
            String linkUrl,
            TargetAudience targetAudience,
            Boolean allBranches,
            List<String> targetBranches,
            @Valid List<AttachmentInput> attachments
    ) {
    }

    public record CreateCommentRequest(
            @NotBlank @Size(min = 1, max = 1500) String body
    ) {
    }

    public record PostResponse(
            UUID id,
            PostType postType,
            UUID authorUserId,
            String authorName,
            String authorRoleLabel,
            String authorAvatarUrl,
            UUID communityId,
            String communityName,
            String title,
            String content,
            String category,
            List<String> tags,
            String scheduleLabel,
            String linkUrl,
            TargetAudience targetAudience,
            boolean allBranches,
            List<String> targetBranches,
            List<AttachmentDto> attachments,
            boolean pinned,
            UUID pinnedByUserId,
            String pinnedByName,
            Instant pinnedAt,
            boolean pinnedByAdmin,
            long likesCount,
            boolean likedByMe,
            int commentsCount,
            List<CommentDto> comments,
            boolean canEdit,
            boolean canDelete,
            boolean canPin,
            Instant createdAt,
            Instant updatedAt
    ) {
    }

    public record FeedPageResponse(
            List<PostResponse> content,
            int page,
            int size,
            long totalElements,
            int totalPages
    ) {
    }
}
