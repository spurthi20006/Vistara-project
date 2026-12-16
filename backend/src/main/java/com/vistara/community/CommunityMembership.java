package com.vistara.community;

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

@Entity
@Table(name = "community_memberships")
@Getter
@Setter
@NoArgsConstructor
public class CommunityMembership {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "community_id", nullable = false)
    private Community community;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "student_user_id")
    private AppUser studentUser;

    @Column(name = "member_name", nullable = false, length = 150)
    private String memberName;

    @Column(name = "member_email", nullable = false, length = 255)
    private String memberEmail;

    @Column(length = 120)
    private String department;

    @Column(name = "academic_year", length = 50)
    private String academicYear;

    @Column(name = "member_role", nullable = false, length = 80)
    private String memberRole = "Member";

    @Column(nullable = false, length = 255)
    private String responsibility = "General community participation";

    @Enumerated(EnumType.STRING)
    @Column(name = "member_status", nullable = false, length = 20)
    private MemberStatus memberStatus = MemberStatus.ACTIVE;

    @Enumerated(EnumType.STRING)
    @Column(name = "application_status", nullable = false, length = 20)
    private MembershipApplicationStatus applicationStatus = MembershipApplicationStatus.PENDING;

    @Column(name = "application_message")
    private String applicationMessage;

    @Column(name = "engagement_score", nullable = false)
    private int engagementScore = 0;

    @Column(name = "requested_at", nullable = false, updatable = false)
    private Instant requestedAt;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    @Column(name = "reviewed_by_user_id")
    private UUID reviewedByUserId;

    @Column(name = "joined_at")
    private Instant joinedAt;

    @PrePersist
    void onCreate() {
        this.requestedAt = Instant.now();
    }
}
