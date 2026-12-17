package com.vistara.notification;

import com.vistara.common.exception.BadRequestException;
import com.vistara.user.UserRole;

import java.util.Locale;

/**
 * Canonical notification types stored in {@code notifications.notification_type}.
 * All persisted and API-exposed types use {@code UPPER_SNAKE_CASE}.
 */
public enum NotificationType {
    COMMUNITY_REQUEST_APPROVED,
    COMMUNITY_REQUEST_REJECTED,
    COMMUNITY_MEMBERSHIP_REQUEST,
    COMMUNITY_MEMBERSHIP_APPROVED,
    COMMUNITY_MEMBERSHIP_REJECTED,
    OFFICIAL_ANNOUNCEMENT,
    CONNECTION_REQUEST,
    CONNECTION_ACCEPTED,
    ENGAGEMENT,
    PROJECT_INTERACTION,
    HACKATHON_JOIN_REQUEST,
    HACKATHON_JOIN_ACCEPTED,
    HACKATHON_JOIN_REJECTED,
    HACKATHON_TEAM_FULL,
    HACKATHON_TEAM_CLOSED,
    FEED_POST,
    COMMUNITY_POST,
    POST_PINNED;

    public static NotificationType fromValue(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new BadRequestException("INVALID_NOTIFICATION_TYPE", "Notification type is required.");
        }
        String normalized = raw.trim().toUpperCase(Locale.ROOT);
        try {
            return NotificationType.valueOf(normalized);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("INVALID_NOTIFICATION_TYPE", "Unsupported notification type: " + raw);
        }
    }

    public static String normalizeForRead(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        return raw.trim().toUpperCase(Locale.ROOT);
    }

    public boolean isRecipientRoleAllowed(UserRole role) {
        if (role == null || role == UserRole.ADMIN) {
            return false;
        }
        return switch (this) {
            case COMMUNITY_MEMBERSHIP_REQUEST -> role == UserRole.COMMUNITY;
            case HACKATHON_JOIN_REQUEST,
                 HACKATHON_JOIN_ACCEPTED,
                 HACKATHON_JOIN_REJECTED,
                 HACKATHON_TEAM_FULL,
                 HACKATHON_TEAM_CLOSED,
                 COMMUNITY_POST -> role == UserRole.STUDENT;
            case CONNECTION_REQUEST,
                 CONNECTION_ACCEPTED -> role == UserRole.STUDENT || role == UserRole.ALUMNI;
            case COMMUNITY_REQUEST_APPROVED,
                 COMMUNITY_REQUEST_REJECTED,
                 COMMUNITY_MEMBERSHIP_APPROVED,
                 COMMUNITY_MEMBERSHIP_REJECTED,
                 OFFICIAL_ANNOUNCEMENT,
                 ENGAGEMENT,
                 PROJECT_INTERACTION,
                 FEED_POST,
                 POST_PINNED -> true;
        };
    }

    public boolean isHomeFeedType() {
        return this == FEED_POST
                || this == COMMUNITY_POST
                || this == OFFICIAL_ANNOUNCEMENT
                || this == POST_PINNED;
    }
}
