package com.vistara.community.dto;

import java.util.List;

public record CommunityDetailResponse(
        CommunitySummaryResponse community,
        String purpose,
        String proposedActivities,
        List<CommunityDashboardDtos.EventDto> upcomingEvents,
        List<CommunityDashboardDtos.AnnouncementDto> announcements,
        List<CommunityDashboardDtos.DiscussionDto> discussions
) {
}
