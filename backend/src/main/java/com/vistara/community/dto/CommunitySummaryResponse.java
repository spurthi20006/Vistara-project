package com.vistara.community.dto;

import com.vistara.community.Community;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record CommunitySummaryResponse(
        UUID id,
        String name,
        String category,
        String branchCode,
        String logoUrl,
        String logoStoragePath,
        String bannerUrl,
        String bannerStoragePath,
        String description,
        String leadName,
        String location,
        String meetingSchedule,
        List<String> tags,
        long membersCount,
        String myMembershipStatus,
        Instant createdAt
) {
    public CommunitySummaryResponse(
            UUID id,
            String name,
            String category,
            String branchCode,
            String logoUrl,
            String bannerUrl,
            String description,
            String leadName,
            String location,
            String meetingSchedule,
            List<String> tags,
            long membersCount,
            String myMembershipStatus,
            Instant createdAt
    ) {
        this(id, name, category, branchCode, logoUrl, null, bannerUrl, null, description, leadName, location, meetingSchedule, tags, membersCount, myMembershipStatus, createdAt);
    }

    public static CommunitySummaryResponse from(Community c, long membersCount, String myMembershipStatus) {
        return new CommunitySummaryResponse(
                c.getId(),
                c.getName(),
                c.getCategory(),
                c.getBranch() != null ? c.getBranch().getCode() : null,
                c.getLogoUrl(),
                c.getLogoStoragePath(),
                c.getBannerUrl(),
                c.getBannerStoragePath(),
                c.getDescription(),
                c.getLeadName(),
                c.getLocation(),
                c.getMeetingSchedule(),
                c.getTags(),
                membersCount,
                myMembershipStatus,
                c.getCreatedAt()
        );
    }
}
