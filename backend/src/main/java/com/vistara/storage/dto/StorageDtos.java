package com.vistara.storage.dto;

import com.vistara.storage.StorageAssetCategory;

public final class StorageDtos {

    private StorageDtos() {
    }

    public record UploadResponse(
            StorageAssetCategory category,
            String bucket,
            String storagePath,
            String url,
            boolean isPublic,
            String originalFileName,
            String mimeType,
            long sizeBytes
    ) {
    }

    public record SignedUrlResponse(
            String storagePath,
            String signedUrl,
            int expiresInSeconds
    ) {
    }
}
