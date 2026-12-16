package com.vistara.community.dto;

import com.vistara.community.CommunityRequest;
import com.vistara.community.CommunityRequestStatus;

import java.time.Instant;
import java.util.UUID;

public record CommunityRequestResponse(
        UUID id,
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
        String rejectionReason,
        UUID approvedCommunityId
) {
    public static CommunityRequestResponse from(CommunityRequest entity) {
        return new CommunityRequestResponse(
                entity.getId(),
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
                entity.getRejectionReason(),
                entity.getApprovedCommunityId()
        );
    }
}
