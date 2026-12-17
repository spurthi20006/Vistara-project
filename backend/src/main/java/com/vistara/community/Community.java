package com.vistara.community;

import com.vistara.meta.Branch;
import com.vistara.user.AppUser;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToOne;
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

/**
 * Approved Campus Community entity owned by a dedicated {@code COMMUNITY} {@link AppUser}.
 */
@Entity
@Table(name = "communities")
@Getter
@Setter
@NoArgsConstructor
public class Community {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "account_user_id", nullable = false, unique = true)
    private AppUser accountUser;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "request_id", unique = true)
    private CommunityRequest request;

    @Column(nullable = false, length = 150)
    private String name;

    @Column(nullable = false, length = 80)
    private String category;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "branch_code")
    private Branch branch;

    @Column(name = "logo_url")
    private String logoUrl;

    @Column(name = "logo_storage_path")
    private String logoStoragePath;

    @Column(name = "banner_url")
    private String bannerUrl;

    @Column(name = "banner_storage_path")
    private String bannerStoragePath;

    @Column(nullable = false)
    private String description;

    private String purpose;

    @Column(name = "proposed_activities")
    private String proposedActivities;

    @Column(name = "lead_name", length = 150)
    private String leadName;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "head_student_user_id")
    private AppUser headStudentUser;

    @Column(length = 150)
    private String location;

    @Column(name = "meeting_schedule", length = 150)
    private String meetingSchedule;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(columnDefinition = "text[]", nullable = false)
    private List<String> tags = new ArrayList<>();

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        this.createdAt = now;
        this.updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }
}
