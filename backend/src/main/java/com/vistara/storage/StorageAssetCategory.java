package com.vistara.storage;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

import java.util.Set;

/**
 * Defines supported file upload categories, visibility (public vs private),
 * size caps, folder prefixes, and allowed MIME types.
 */
@Getter
@RequiredArgsConstructor
public enum StorageAssetCategory {

    AVATAR(
            false,
            "avatars",
            5L * 1024 * 1024,
            Set.of("image/jpeg", "image/png", "image/webp")
    ),
    COMMUNITY_LOGO(
            false,
            "community-logos",
            5L * 1024 * 1024,
            Set.of("image/jpeg", "image/png", "image/webp")
    ),
    COMMUNITY_BANNER(
            false,
            "community-banners",
            5L * 1024 * 1024,
            Set.of("image/jpeg", "image/png", "image/webp")
    ),
    PROJECT_THUMBNAIL(
            false,
            "project-thumbnails",
            5L * 1024 * 1024,
            Set.of("image/jpeg", "image/png", "image/webp")
    ),
    PROJECT_SCREENSHOT(
            false,
            "project-screenshots",
            10L * 1024 * 1024,
            Set.of("image/jpeg", "image/png", "image/webp")
    ),
    FEED_IMAGE(
            false,
            "feed-images",
            10L * 1024 * 1024,
            Set.of("image/jpeg", "image/png", "image/webp", "image/gif")
    ),
    VIDEO(
            false,
            "videos",
            10L * 1024 * 1024,
            Set.of("video/mp4", "video/webm", "video/quicktime")
    ),
    RESUME(
            true,
            "resumes",
            5L * 1024 * 1024,
            Set.of("application/pdf")
    ),
    CERTIFICATE(
            true,
            "certificates",
            10L * 1024 * 1024,
            Set.of("application/pdf", "image/jpeg", "image/png", "image/webp")
    ),
    DOCUMENT(
            true,
            "documents",
            15L * 1024 * 1024,
            Set.of(
                    "application/pdf",
                    "text/plain",
                    "application/zip",
                    "application/msword",
                    "application/vnd.ms-powerpoint",
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    "application/vnd.openxmlformats-officedocument.presentationml.presentation"
            )
    );

    private final boolean privateBucket;
    private final String folder;
    private final long maxSizeBytes;
    private final Set<String> allowedMimeTypes;
}
