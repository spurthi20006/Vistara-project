package com.vistara.hackathon.dto;

import com.vistara.hackathon.HackathonJoinRequest;
import com.vistara.hackathon.HackathonJoinRequestStatus;
import com.vistara.hackathon.HackathonTeamPost;
import com.vistara.hackathon.HackathonTeamPostStatus;
import com.vistara.hackathon.HackathonTeamVisibility;
import com.vistara.user.AppUser;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class HackathonTeamDtos {

    private HackathonTeamDtos() {
    }

    public record CreateTeamPostRequest(
            @NotBlank @Size(min = 2, max = 200) String hackathonName,
            @NotBlank @Size(min = 10, max = 5000) String description,
            @NotEmpty @Size(max = 20) List<@NotBlank @Size(max = 80) String> requiredSkills,
            @NotNull HackathonTeamVisibility visibility,
            @Min(1) @Max(30) int validityDays
    ) {
        public CreateTeamPostRequest {
            hackathonName = hackathonName == null ? null : hackathonName.strip();
            description = description == null ? null : description.strip();
        }
    }

    public record CreateJoinRequest(
            @Size(max = 1000) String joiningMessage
    ) {
    }

    public record UpdateJoinRequestStatus(
            @NotNull HackathonJoinRequestStatus status
    ) {
    }

    public record StudentSummary(
            UUID userId,
            String fullName,
            String avatarUrl
    ) {
        public static StudentSummary from(AppUser user) {
            return new StudentSummary(user.getId(), user.getFullName(), user.getAvatarUrl());
        }
    }

    public record TeamMemberResponse(
            UUID userId,
            String fullName,
            String avatarUrl,
            boolean creator
    ) {
        public static TeamMemberResponse from(AppUser user, boolean creator) {
            return new TeamMemberResponse(user.getId(), user.getFullName(), user.getAvatarUrl(), creator);
        }
    }

    public record TeamPostResponse(
            UUID id,
            String hackathonName,
            String description,
            List<String> requiredSkills,
            int capacity,
            HackathonTeamVisibility visibility,
            HackathonTeamPostStatus status,
            int validityDays,
            Instant expiresAt,
            Instant createdAt,
            Instant updatedAt,
            int currentMemberCount,
            int availableCapacity,
            StudentSummary creator,
            List<TeamMemberResponse> roster,
            UUID myJoinRequestId,
            HackathonJoinRequestStatus myJoinRequestStatus
    ) {
    }

    public record JoinRequestResponse(
            UUID id,
            UUID teamPostId,
            String hackathonName,
            StudentSummary applicant,
            String joiningMessage,
            HackathonJoinRequestStatus status,
            Instant createdAt,
            Instant reviewedAt,
            UUID reviewerId,
            HackathonTeamPostStatus teamStatus,
            Instant teamExpiresAt
    ) {
        public static JoinRequestResponse from(
                HackathonJoinRequest request,
                HackathonTeamPostStatus teamStatus
        ) {
            HackathonTeamPost post = request.getTeamPost();
            return new JoinRequestResponse(
                    request.getId(),
                    post.getId(),
                    post.getHackathonName(),
                    StudentSummary.from(request.getApplicant()),
                    request.getJoiningMessage(),
                    request.getStatus(),
                    request.getCreatedAt(),
                    request.getReviewedAt(),
                    request.getReviewer() == null ? null : request.getReviewer().getId(),
                    teamStatus,
                    post.getExpiresAt()
            );
        }
    }
}
