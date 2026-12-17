package com.vistara.community.dto;

import com.vistara.community.*;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Request and response DTOs for the 10-section Community Dashboard.
 */
public final class CommunityDashboardDtos {

    private CommunityDashboardDtos() {
    }

    public record DashboardStatsDto(
            long totalMembers,
            long activeMembers,
            long pendingJoinRequests,
            long upcomingEvents,
            long pendingTasks,
            long openDiscussions
    ) {
    }

    public record DashboardResponse(
            CommunitySummaryResponse community,
            DashboardStatsDto stats,
            List<CommunityMembershipDto> members,
            List<CommunityMembershipDto> joinRequests,
            List<AnnouncementDto> announcements,
            List<EventDto> events,
            List<TaskDto> tasks,
            List<DiscussionDto> discussions,
            List<ResourceDto> resources,
            List<MeetingDto> meetings,
            List<ActivityLogDto> activityLog
    ) {
    }

    public record UpdateCommunityProfileRequest(
            @NotBlank @Size(min = 2, max = 150) String name,
            @NotBlank @Size(max = 80) String category,
            String branchCode,
            @Size(max = 150) String location,
            @Size(max = 150) String meetingSchedule,
            @NotBlank @Size(min = 20, max = 2000) String description,
            @Size(max = 2000) String purpose,
            @Size(max = 2000) String proposedActivities,
            String logoUrl,
            String logoStoragePath,
            String bannerUrl,
            String bannerStoragePath,
            List<String> tags
    ) {
    }

    public record ApproveMembershipRequest(
            @Size(max = 80) String memberRole
    ) {
    }

    public record AddMemberRequest(
            @NotBlank @Size(max = 150) String name,
            @NotBlank @Email String email,
            @Size(max = 120) String department,
            @Size(max = 50) String academicYear,
            @Size(max = 80) String memberRole,
            @Size(max = 255) String responsibility,
            MemberStatus memberStatus
    ) {
    }

    public record UpdateMemberRequest(
            @Size(max = 80) String memberRole,
            @Size(max = 255) String responsibility,
            MemberStatus memberStatus
    ) {
    }

    public record AnnouncementDto(
            UUID id, String title, String content, String audience,
            CommunityInternalAnnouncement.Status status, Instant scheduledFor,
            boolean pinned, int viewsCount, Instant createdAt, Instant updatedAt
    ) {
        public static AnnouncementDto from(CommunityInternalAnnouncement a) {
            return new AnnouncementDto(
                    a.getId(), a.getTitle(), a.getContent(), a.getAudience(),
                    a.getStatus(), a.getScheduledFor(), a.isPinned(), a.getViewsCount(),
                    a.getCreatedAt(), a.getUpdatedAt()
            );
        }
    }

    public record SaveAnnouncementRequest(
            @NotBlank @Size(max = 180) String title,
            @NotBlank @Size(max = 4000) String content,
            @Size(max = 80) String audience,
            CommunityInternalAnnouncement.Status status,
            Instant scheduledFor,
            boolean pinned
    ) {
    }

    public record EventRegistrationDto(
            UUID id, UUID studentUserId, String memberName, String memberEmail,
            CommunityEventRegistration.AttendanceStatus attendanceStatus, Instant createdAt
    ) {
        public static EventRegistrationDto from(CommunityEventRegistration r) {
            return new EventRegistrationDto(
                    r.getId(), r.getStudentUserId(), r.getMemberName(),
                    r.getMemberEmail(), r.getAttendanceStatus(), r.getCreatedAt()
            );
        }
    }

    public record EventDto(
            UUID id, String title, LocalDate eventDate, String eventTime,
            String venue, int capacity, String description,
            CommunityEvent.Status status, long registeredCount,
            List<EventRegistrationDto> registrations, Instant createdAt
    ) {
        public static EventDto from(CommunityEvent e, List<EventRegistrationDto> regs) {
            return new EventDto(
                    e.getId(), e.getTitle(), e.getEventDate(), e.getEventTime(),
                    e.getVenue(), e.getCapacity(), e.getDescription(), e.getStatus(),
                    regs.size(), regs, e.getCreatedAt()
            );
        }
    }

    public record SaveEventRequest(
            @NotBlank @Size(max = 180) String title,
            @NotNull LocalDate eventDate,
            @Size(max = 20) String eventTime,
            @NotBlank @Size(max = 150) String venue,
            @Min(1) int capacity,
            @Size(max = 2000) String description,
            CommunityEvent.Status status
    ) {
    }

    public record AddEventRegistrationRequest(
            @NotBlank @Size(max = 150) String memberName,
            @NotBlank @Email String memberEmail
    ) {
    }

    public record UpdateRegistrationStatusRequest(
            @NotNull CommunityEventRegistration.AttendanceStatus attendanceStatus
    ) {
    }

    public record TaskDto(
            UUID id, String title, String assigneeName, UUID assigneeUserId,
            CommunityTask.Priority priority, LocalDate deadline,
            CommunityTask.Status status, String notes, Instant createdAt
    ) {
        public static TaskDto from(CommunityTask t) {
            return new TaskDto(
                    t.getId(), t.getTitle(), t.getAssigneeName(), t.getAssigneeUserId(),
                    t.getPriority(), t.getDeadline(), t.getStatus(), t.getNotes(), t.getCreatedAt()
            );
        }
    }

    public record SaveTaskRequest(
            @NotBlank @Size(max = 180) String title,
            @NotBlank @Size(max = 150) String assigneeName,
            UUID assigneeUserId,
            CommunityTask.Priority priority,
            LocalDate deadline,
            CommunityTask.Status status,
            @Size(max = 2000) String notes
    ) {
    }

    public record UpdateTaskStatusRequest(
            @NotNull CommunityTask.Status status
    ) {
    }

    public record DiscussionDto(
            UUID id, UUID authorUserId, String authorName, String authorRoleLabel,
            CommunityDiscussion.Type discussionType, String subject, String message,
            CommunityDiscussion.Status status, String reply, Instant createdAt
    ) {
        public static DiscussionDto from(CommunityDiscussion d) {
            return new DiscussionDto(
                    d.getId(), d.getAuthorUserId(), d.getAuthorName(), d.getAuthorRoleLabel(),
                    d.getDiscussionType(), d.getSubject(), d.getMessage(), d.getStatus(),
                    d.getReply(), d.getCreatedAt()
            );
        }
    }

    public record CreateDiscussionRequest(
            CommunityDiscussion.Type discussionType,
            @NotBlank @Size(max = 180) String subject,
            @NotBlank @Size(max = 3000) String message
    ) {
    }

    public record UpdateDiscussionRequest(
            CommunityDiscussion.Status status,
            @Size(max = 3000) String reply
    ) {
    }

    public record ResourceDto(
            UUID id, String title, String category, String fileName,
            String fileSizeLabel, Long sizeBytes, String storagePath,
            String externalUrl, String uploadedByName, String description, Instant uploadedAt
    ) {
        public static ResourceDto from(CommunityResource r) {
            return new ResourceDto(
                    r.getId(), r.getTitle(), r.getCategory(), r.getFileName(),
                    r.getFileSizeLabel(), r.getSizeBytes(), r.getStoragePath(),
                    r.getExternalUrl(), r.getUploadedByName(), r.getDescription(), r.getUploadedAt()
            );
        }
    }

    public record CreateResourceRequest(
            @NotBlank @Size(max = 180) String title,
            @NotBlank @Size(max = 80) String category,
            @Size(max = 255) String fileName,
            @Size(max = 40) String fileSizeLabel,
            Long sizeBytes,
            String storagePath,
            String externalUrl,
            @Size(max = 1000) String description
    ) {
    }

    public record MeetingDto(
            UUID id, String title, LocalDate meetingDate, String meetingTime,
            String location, CommunityMeeting.Status status, int attendeesCount,
            List<String> agenda, String minutes, List<String> decisions, Instant createdAt
    ) {
        public static MeetingDto from(CommunityMeeting m) {
            return new MeetingDto(
                    m.getId(), m.getTitle(), m.getMeetingDate(), m.getMeetingTime(),
                    m.getLocation(), m.getStatus(), m.getAttendeesCount(),
                    m.getAgenda(), m.getMinutes(), m.getDecisions(), m.getCreatedAt()
            );
        }
    }

    public record SaveMeetingRequest(
            @NotBlank @Size(max = 180) String title,
            @NotNull LocalDate meetingDate,
            @Size(max = 20) String meetingTime,
            @NotBlank @Size(max = 150) String location,
            CommunityMeeting.Status status,
            @Min(0) int attendeesCount,
            List<String> agenda,
            @Size(max = 4000) String minutes,
            List<String> decisions
    ) {
    }

    public record ActivityLogDto(
            UUID id, String category, String action, String detail,
            String actorName, UUID actorUserId, Instant createdAt
    ) {
        public static ActivityLogDto from(CommunityActivityLog l) {
            return new ActivityLogDto(
                    l.getId(), l.getCategory(), l.getAction(), l.getDetail(),
                    l.getActorName(), l.getActorUserId(), l.getCreatedAt()
            );
        }
    }
}
