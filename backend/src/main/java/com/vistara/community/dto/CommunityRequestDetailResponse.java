package com.vistara.community.dto;

import com.vistara.community.CommunityRequest;
import com.vistara.community.CommunityRequestStatus;

import java.time.Instant;
import java.util.UUID;

public record CommunityRequestDetailResponse(
        UUID id,
        UUID requesterUserId,
        String requesterName,
        String requesterEmail,
        String requesterUsn,
        String requesterBranchCode,
        String communityName,
        String category,
        String branchCode,
        String description,
        String purpose,
        String proposedActivities,
        String logoUrl,
        String location,
        String meetingSchedule,
        String communityEmail,
        CommunityRequestStatus status,
        Instant submittedAt,
        Instant reviewedAt,
        UUID reviewedBy,
        String rejectionReason,
        UUID approvedCommunityId
) {
    public static CommunityRequestDetailResponse from(
            CommunityRequest entity,
            String requesterUsn,
            String requesterBranchCode
    ) {
        return new CommunityRequestDetailResponse(
                entity.getId(),
                entity.getRequesterUser().getId(),
                entity.getRequesterUser().getFullName(),
                entity.getRequesterUser().getEmail(),
                requesterUsn,
                requesterBranchCode,
                entity.getCommunityName(),
                entity.getCategory(),
                entity.getBranch() != null ? entity.getBranch().getCode() : null,
                entity.getDescription(),
                entity.getPurpose(),
                entity.getProposedActivities(),
                entity.getLogoUrl(),
                entity.getLocation(),
                entity.getMeetingSchedule(),
                entity.getCommunityEmail(),
                entity.getStatus(),
                entity.getSubmittedAt(),
                entity.getReviewedAt(),
                entity.getReviewedBy(),
                entity.getRejectionReason(),
                entity.getApprovedCommunityId()
        );
    }
}
