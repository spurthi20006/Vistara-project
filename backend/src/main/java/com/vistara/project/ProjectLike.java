package com.vistara.project;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.io.Serializable;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "project_likes")
@Getter
@Setter
@NoArgsConstructor
public class ProjectLike {

    @EmbeddedId
    private ProjectLikeId id;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public ProjectLike(UUID projectId, UUID userId) {
        this.id = new ProjectLikeId(projectId, userId);
    }

    @PrePersist
    void onCreate() {
        this.createdAt = Instant.now();
    }

    @Embeddable
    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @EqualsAndHashCode
    public static class ProjectLikeId implements Serializable {
        @Column(name = "project_id")
        private UUID projectId;

        @Column(name = "user_id")
        private UUID userId;
    }
}
