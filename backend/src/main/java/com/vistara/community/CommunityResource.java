package com.vistara.community;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "community_resources")
@Getter
@Setter
@NoArgsConstructor
public class CommunityResource {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "community_id", nullable = false)
    private Community community;

    @Column(nullable = false, length = 180)
    private String title;

    @Column(nullable = false, length = 80)
    private String category;

    @Column(name = "file_name", length = 255)
    private String fileName;

    @Column(name = "file_size_label", length = 40)
    private String fileSizeLabel;

    @Column(name = "size_bytes")
    private Long sizeBytes;

    @Column(name = "storage_path")
    private String storagePath;

    @Column(name = "external_url")
    private String externalUrl;

    @Column(name = "uploaded_by_name", nullable = false, length = 150)
    private String uploadedByName;

    private String description;

    @Column(name = "uploaded_at", nullable = false, updatable = false)
    private Instant uploadedAt;

    @PrePersist
    void onCreate() {
        this.uploadedAt = Instant.now();
    }
}
