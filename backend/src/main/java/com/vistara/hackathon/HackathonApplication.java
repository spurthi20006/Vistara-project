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
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "hackathon_applications")
@Getter
@Setter
@NoArgsConstructor
public class HackathonApplication {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hackathon_id")
    private Hackathon hackathon;

    @Column(name = "hackathon_title", nullable = false, length = 200)
    private String hackathonTitle;

    @Column(name = "hackathon_url", length = 2000)
    private String hackathonUrl;

    @Column(name = "team_finder_deadline", nullable = false)
    private LocalDate teamFinderDeadline;

    @Column(name = "other_info", columnDefinition = "text")
    private String otherInfo;

    @Column(name = "team_name", nullable = false, length = 150)
    private String teamName;

    @Column(name = "lead_name", nullable = false, length = 150)
    private String leadName;

    @Column(name = "lead_email", nullable = false, length = 255)
    private String leadEmail;

    @Column(nullable = false, length = 120)
    private String domain;

    @Column(name = "project_type", nullable = false, length = 80)
    private String projectType;

    @Column(name = "member_count", nullable = false)
    private short memberCount;

    @Column(nullable = false, columnDefinition = "text")
    private String pitch;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private HackathonApplicationStatus status = HackathonApplicationStatus.PENDING;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private HackathonVisibility visibility = HackathonVisibility.PUBLIC;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "target_departments", columnDefinition = "text[]", nullable = false)
    private List<String> targetDepartments = new ArrayList<>();

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "submitted_by_user_id", nullable = false)
    private AppUser submittedByUser;

    @Column(name = "submitted_at", nullable = false, updatable = false)
    private Instant submittedAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        this.submittedAt = now;
        this.updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }
}
