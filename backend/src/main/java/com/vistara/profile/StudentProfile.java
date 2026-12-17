package com.vistara.profile;

import com.vistara.meta.Branch;
import com.vistara.user.AppUser;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.MapsId;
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
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "student_profiles")
@Getter
@Setter
@NoArgsConstructor
public class StudentProfile {

    @Id
    @Column(name = "user_id")
    private UUID userId;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @MapsId
    @JoinColumn(name = "user_id")
    private AppUser user;

    @Column(length = 20)
    private String usn;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "branch_code", nullable = false)
    private Branch branch;

    @Column(name = "academic_year", length = 50)
    private String academicYear;

    @Column(name = "graduation_year")
    private Integer graduationYear;

    private String bio;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(columnDefinition = "text[]", nullable = false)
    private List<String> skills = new ArrayList<>();

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(columnDefinition = "text[]", nullable = false)
    private List<String> interests = new ArrayList<>();

    @Column(name = "linkedin_url")
    private String linkedinUrl;

    @Column(name = "github_url")
    private String githubUrl;

    @Column(name = "portfolio_url")
    private String portfolioUrl;

    @Column(name = "resume_storage_path")
    private String resumeStoragePath;

    @Column(name = "resume_url")
    private String resumeUrl;

    @Column(name = "resume_file_name")
    private String resumeFileName;

    @Column(name = "resume_size_bytes")
    private Long resumeSizeBytes;

    @Column(name = "allow_alumni_resume_access", nullable = false)
    private boolean allowAlumniResumeAccess = false;

    @Column(name = "looking_for_team", nullable = false)
    private boolean lookingForTeam = false;

    @Column(name = "preferred_track", length = 120)
    private String preferredTrack;

    @Column(name = "teammate_deadline")
    private LocalDate teammateDeadline;

    @Column(name = "teammate_note")
    private String teammateNote;

    @Enumerated(EnumType.STRING)
    @Column(name = "teammate_visibility", nullable = false, length = 20)
    private TeammateVisibility teammateVisibility = TeammateVisibility.PUBLIC;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "teammate_branches", columnDefinition = "text[]", nullable = false)
    private List<String> teammateBranches = new ArrayList<>();

    @Enumerated(EnumType.STRING)
    @Column(name = "verification_status", nullable = false, length = 20)
    private StudentVerificationStatus verificationStatus = StudentVerificationStatus.UNVERIFIED;

    @Column(name = "verified_at")
    private Instant verifiedAt;

    @Column(name = "verified_by")
    private UUID verifiedBy;

    @Column(name = "verification_reason")
    private String verificationReason;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    @PreUpdate
    void touch() {
        this.updatedAt = Instant.now();
    }
}
