package com.vistara.community;

import com.vistara.meta.Branch;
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
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/**
 * Student-submitted proposal to create a new Campus Community and dedicated Community Auth account.
 * Never persists plaintext or hashed passwords.
 */
@Entity
@Table(name = "community_requests")
@Getter
@Setter
@NoArgsConstructor
public class CommunityRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "requester_user_id", nullable = false)
    private AppUser requesterUser;

    @Column(name = "community_name", nullable = false, length = 150)
    private String communityName;

    @Column(nullable = false, length = 80)
    private String category;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "branch_code")
    private Branch branch;

    @Column(nullable = false)
    private String description;

    @Column(nullable = false)
    private String purpose;

    @Column(name = "proposed_activities", nullable = false)
    private String proposedActivities;

    @Column(name = "logo_url")
    private String logoUrl;

    @Column(length = 150)
    private String location;

    @Column(name = "meeting_schedule", length = 150)
    private String meetingSchedule;

    @Column(name = "community_email", nullable = false, length = 255)
    private String communityEmail;

    @Column(name = "pending_supabase_user_id")
    private UUID pendingSupabaseUserId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private CommunityRequestStatus status = CommunityRequestStatus.PENDING;

    @Column(name = "submitted_at", nullable = false, updatable = false)
    private Instant submittedAt;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    @Column(name = "reviewed_by")
    private UUID reviewedBy;

    @Column(name = "rejection_reason")
    private String rejectionReason;

    @Column(name = "approved_community_id")
    private UUID approvedCommunityId;

    @PrePersist
    void onCreate() {
        this.submittedAt = Instant.now();
    }
}
