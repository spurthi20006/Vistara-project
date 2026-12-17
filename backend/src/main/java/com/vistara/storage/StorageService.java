package com.vistara.storage;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ForbiddenException;
import com.vistara.security.VistaraUserPrincipal;
import com.vistara.storage.dto.StorageDtos;
import com.vistara.user.UserRole;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.util.UUID;

/**
 * Mediates all file uploads, private signed-URL downloads, and object deletions
 * with server-side role/ownership authorization and file validation.
 */
@Service
@RequiredArgsConstructor
public class StorageService {

    private final StorageProperties storageProperties;
    private final SupabaseStorageClient supabaseStorageClient;

    public StorageDtos.UploadResponse upload(
            VistaraUserPrincipal actor,
            StorageAssetCategory category,
            MultipartFile file
    ) {
        UUID actorUserId = requireAuthenticatedUserId(actor);
        ensureRoleAllowedForUpload(actor.role(), category);

        FileValidationUtil.ValidatedFile validated = FileValidationUtil.validateUpload(file, category);

        String bucket = category.isPrivateBucket()
                ? storageProperties.getPrivateBucket()
                : storageProperties.getPublicBucket();
        String storagePath = category.getFolder() + "/" + actorUserId + "/" + UUID.randomUUID() + "." + validated.extension();

        supabaseStorageClient.uploadObject(bucket, storagePath, validated.bytes(), validated.mimeType());

        String publicUrl = category.isPrivateBucket()
                ? null
                : supabaseStorageClient.buildPublicUrl(bucket, storagePath);

        return new StorageDtos.UploadResponse(
                category,
                bucket,
                storagePath,
                publicUrl,
                !category.isPrivateBucket(),
                validated.sanitizedOriginalName(),
                validated.mimeType(),
                validated.sizeBytes()
        );
    }

    public StorageDtos.SignedUrlResponse createPrivateDownloadUrl(
            VistaraUserPrincipal actor,
            String rawStoragePath
    ) {
        UUID actorUserId = requireAuthenticatedUserId(actor);
        String normalizedPath = FileValidationUtil.normalizeAndValidateStoragePath(rawStoragePath);
        ensurePrivateFolderPrefix(normalizedPath);

        UUID ownerUserId = FileValidationUtil.extractOwnerUserIdFromPath(normalizedPath);
        if (!ownerUserId.equals(actorUserId) && actor.role() != UserRole.ADMIN) {
            throw new ForbiddenException("You do not have permission to access this private file.");
        }

        int ttlSeconds = Math.max(30, Math.min(storageProperties.getSignedUrlTtlSeconds(), 300));
        String signedUrl = supabaseStorageClient.createSignedUrl(
                storageProperties.getPrivateBucket(),
                normalizedPath,
                ttlSeconds
        );
        return new StorageDtos.SignedUrlResponse(normalizedPath, signedUrl, ttlSeconds);
    }

    /**
     * Generates a short-lived signed URL for a private asset whose access policy
     * has already been authorized by the calling domain service (e.g., approved Alumni resume sharing).
     */
    public StorageDtos.SignedUrlResponse createAuthorizedPrivateDownloadUrl(String rawStoragePath) {
        String normalizedPath = FileValidationUtil.normalizeAndValidateStoragePath(rawStoragePath);
        ensurePrivateFolderPrefix(normalizedPath);
        int ttlSeconds = Math.max(30, Math.min(storageProperties.getSignedUrlTtlSeconds(), 300));
        String signedUrl = supabaseStorageClient.createSignedUrl(
                storageProperties.getPrivateBucket(),
                normalizedPath,
                ttlSeconds
        );
        return new StorageDtos.SignedUrlResponse(normalizedPath, signedUrl, ttlSeconds);
    }

    public void deleteObject(
            VistaraUserPrincipal actor,
            String bucket,
            String rawStoragePath
    ) {
        UUID actorUserId = requireAuthenticatedUserId(actor);
        String targetBucket = resolveValidBucket(bucket);
        String normalizedPath = FileValidationUtil.normalizeAndValidateStoragePath(rawStoragePath);

        UUID ownerUserId = FileValidationUtil.extractOwnerUserIdFromPath(normalizedPath);
        if (!ownerUserId.equals(actorUserId) && actor.role() != UserRole.ADMIN) {
            throw new ForbiddenException("You do not have permission to delete this file.");
        }

        supabaseStorageClient.deleteObject(targetBucket, normalizedPath);
    }

    public void deleteObjectQuietly(boolean privateBucket, String rawStoragePath) {
        if (rawStoragePath == null || rawStoragePath.isBlank()) {
            return;
        }
        try {
            String bucket = privateBucket ? storageProperties.getPrivateBucket() : storageProperties.getPublicBucket();
            String normalizedPath = FileValidationUtil.normalizeAndValidateStoragePath(rawStoragePath);
            supabaseStorageClient.deleteObject(bucket, normalizedPath);
        } catch (RuntimeException ignored) {
            // Best-effort cleanup after DB commit/update; never fail or roll back user state.
        }
    }

    public String buildPublicUrl(String rawStoragePath) {
        String normalizedPath = FileValidationUtil.normalizeAndValidateStoragePath(rawStoragePath);
        return supabaseStorageClient.buildPublicUrl(storageProperties.getPublicBucket(), normalizedPath);
    }

    /**
     * Validates that a client-supplied storage path (when persisting domain entities)
     * is structurally safe and belongs to the acting user (or Admin).
     */
    public static String validateOwnedStoragePath(String rawStoragePath, VistaraUserPrincipal actor) {
        UUID actorUserId = requireAuthenticatedUserId(actor);
        String normalized = FileValidationUtil.normalizeAndValidateStoragePath(rawStoragePath);
        UUID ownerId = FileValidationUtil.extractOwnerUserIdFromPath(normalized);
        if (!ownerId.equals(actorUserId) && actor.role() != UserRole.ADMIN) {
            throw new ForbiddenException("You cannot reference a storage path owned by another user.");
        }
        return normalized;
    }

    private static UUID requireAuthenticatedUserId(VistaraUserPrincipal actor) {
        if (actor == null || actor.appUserId() == null || actor.role() == null) {
            throw new ForbiddenException("An active Vistara account is required.");
        }
        return actor.appUserId();
    }

    private static void ensureRoleAllowedForUpload(UserRole role, StorageAssetCategory category) {
        boolean allowed = switch (category) {
            case AVATAR -> true;
            case RESUME, CERTIFICATE, PROJECT_THUMBNAIL, PROJECT_SCREENSHOT -> role == UserRole.STUDENT || role == UserRole.ADMIN;
            case COMMUNITY_LOGO -> role == UserRole.STUDENT || role == UserRole.COMMUNITY || role == UserRole.ADMIN;
            case COMMUNITY_BANNER -> role == UserRole.COMMUNITY || role == UserRole.ADMIN;
            case FEED_IMAGE -> role == UserRole.ALUMNI || role == UserRole.COMMUNITY || role == UserRole.ADMIN;
            case VIDEO, DOCUMENT -> role == UserRole.STUDENT || role == UserRole.ALUMNI || role == UserRole.COMMUNITY || role == UserRole.ADMIN;
        };
        if (!allowed) {
            throw new ForbiddenException("Your account role is not permitted to upload " + category.name() + " files.");
        }
    }

    private static void ensurePrivateFolderPrefix(String normalizedPath) {
        String folder = normalizedPath.substring(0, normalizedPath.indexOf('/'));
        boolean isPrivateFolder = false;
        for (StorageAssetCategory cat : StorageAssetCategory.values()) {
            if (cat.isPrivateBucket() && cat.getFolder().equals(folder)) {
                isPrivateFolder = true;
                break;
            }
        }
        if (!isPrivateFolder) {
            throw new BadRequestException("INVALID_STORAGE_PATH", "Requested path does not belong to a private asset folder.");
        }
    }

    private String resolveValidBucket(String bucket) {
        if (storageProperties.getPublicBucket().equals(bucket)) {
            return storageProperties.getPublicBucket();
        }
        if (storageProperties.getPrivateBucket().equals(bucket)) {
            return storageProperties.getPrivateBucket();
        }
        throw new BadRequestException("INVALID_BUCKET", "Unknown storage bucket.");
    }
}
