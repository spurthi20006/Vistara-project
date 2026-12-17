package com.vistara.storage;

import com.vistara.security.VistaraUserPrincipal;
import com.vistara.storage.dto.StorageDtos;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/storage")
@PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')")
@RequiredArgsConstructor
@Tag(name = "Storage", description = "Backend-mediated file uploads and authorized private downloads")
public class StorageController {

    private final StorageService storageService;

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Validate and upload a file to Supabase Storage")
    public ResponseEntity<StorageDtos.UploadResponse> upload(
            @AuthenticationPrincipal VistaraUserPrincipal actor,
            @RequestParam StorageAssetCategory category,
            @RequestPart("file") MultipartFile file
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(storageService.upload(actor, category, file));
    }

    @GetMapping("/signed-url")
    @Operation(summary = "Generate a short-lived signed download URL for an authorized private object")
    public ResponseEntity<StorageDtos.SignedUrlResponse> getSignedDownloadUrl(
            @AuthenticationPrincipal VistaraUserPrincipal actor,
            @RequestParam String path
    ) {
        return ResponseEntity.ok(storageService.createPrivateDownloadUrl(actor, path));
    }

    @DeleteMapping("/object")
    @Operation(summary = "Delete an owned storage object")
    public ResponseEntity<Void> deleteObject(
            @AuthenticationPrincipal VistaraUserPrincipal actor,
            @RequestParam String bucket,
            @RequestParam String path
    ) {
        storageService.deleteObject(actor, bucket, path);
        return ResponseEntity.noContent().build();
    }
}
