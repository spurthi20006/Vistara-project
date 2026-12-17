package com.vistara.profile.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

public record CreateCertificateRequest(
        @NotBlank(message = "Certificate title is required.")
        @Size(max = 180)
        String title,

        @NotBlank(message = "Issuer is required.")
        @Size(max = 150)
        String issuer,

        String credentialUrl,
        String storagePath,
        @Size(max = 255) String fileName,
        @Size(max = 120) String mimeType,
        Long sizeBytes,
        LocalDate issueDate
) {
    public CreateCertificateRequest(String title, String issuer, String credentialUrl, LocalDate issueDate) {
        this(title, issuer, credentialUrl, null, null, null, null, issueDate);
    }
}
