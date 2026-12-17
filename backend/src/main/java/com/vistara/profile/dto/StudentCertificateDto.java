package com.vistara.profile.dto;

import com.vistara.profile.StudentCertificate;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record StudentCertificateDto(
        UUID id,
        String title,
        String issuer,
        String credentialUrl,
        boolean hasFile,
        String fileName,
        String mimeType,
        Long sizeBytes,
        LocalDate issueDate,
        Instant createdAt
) {
    public static StudentCertificateDto from(StudentCertificate entity) {
        return new StudentCertificateDto(
                entity.getId(),
                entity.getTitle(),
                entity.getIssuer(),
                entity.getCredentialUrl(),
                entity.getStoragePath() != null && !entity.getStoragePath().isBlank(),
                entity.getFileName(),
                entity.getMimeType(),
                entity.getSizeBytes(),
                entity.getIssueDate(),
                entity.getCreatedAt()
        );
    }
}
