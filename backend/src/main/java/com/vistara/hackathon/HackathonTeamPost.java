package com.vistara.hackathon;

import com.vistara.user.AppUser;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "hackathon_team_posts")
@Getter
@Setter
@NoArgsConstructor
public class HackathonTeamPost {

    public static final short TEAM_CAPACITY = 4;

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "creator_user_id", nullable = false, updatable = false)
    private AppUser creator;

    @Column(name = "hackathon_name", nullable = false, length = 200)
    private String hackathonName;

    @Column(nullable = false, columnDefinition = "text")
    private String description;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "required_skills", columnDefinition = "text[]", nullable = false)
    private List<String> requiredSkills = new ArrayList<>();

    @Column(nullable = false, updatable = false)
    private short capacity = TEAM_CAPACITY;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private HackathonTeamVisibility visibility;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private HackathonTeamPostStatus status = HackathonTeamPostStatus.OPEN;

    @Column(name = "validity_days", nullable = false, updatable = false)
    private short validityDays;

    @Column(name = "expires_at", nullable = false, updatable = false)
    private Instant expiresAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        Instant now = createdAt == null ? Instant.now() : createdAt;
        createdAt = now;
        if (updatedAt == null) {
            updatedAt = now;
        }
        capacity = TEAM_CAPACITY;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }
}
