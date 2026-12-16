package com.vistara.community.dto;

import com.vistara.community.CommunityMembership;
import com.vistara.community.MemberStatus;
import com.vistara.community.MembershipApplicationStatus;

import java.time.Instant;
import java.util.UUID;

public record CommunityMembershipDto(
        UUID id,
        UUID communityId,
        UUID studentUserId,
        String memberName,
        String memberEmail,
        String department,
        String academicYear,
        String memberRole,
        String responsibility,
        MemberStatus memberStatus,
        MembershipApplicationStatus applicationStatus,
        String applicationMessage,
        int engagementScore,
        Instant requestedAt,
        Instant reviewedAt,
        Instant joinedAt
) {
    public static CommunityMembershipDto from(CommunityMembership m) {
        return new CommunityMembershipDto(
                m.getId(),
                m.getCommunity().getId(),
                m.getStudentUser() != null ? m.getStudentUser().getId() : null,
                m.getMemberName(),
                m.getMemberEmail(),
                m.getDepartment(),
                m.getAcademicYear(),
                m.getMemberRole(),
                m.getResponsibility(),
                m.getMemberStatus(),
                m.getApplicationStatus(),
                m.getApplicationMessage(),
                m.getEngagementScore(),
                m.getRequestedAt(),
                m.getReviewedAt(),
                m.getJoinedAt()
        );
    }
}
