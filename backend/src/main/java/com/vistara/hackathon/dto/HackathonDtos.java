package com.vistara.hackathon.dto;

import com.vistara.hackathon.Hackathon;
import com.vistara.hackathon.HackathonApplication;
import com.vistara.hackathon.HackathonApplicationStatus;
import com.vistara.hackathon.HackathonVisibility;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class HackathonDtos {

    private HackathonDtos() {
    }

    public record HackathonResponse(
            UUID id,
            String title,
            String banner,
            String date,
            String mode,
            String location,
            String prizePool,
            List<String> tracks,
            String eligibility,
            String registrationDeadline,
            List<Map<String, Object>> schedule,
            List<Map<String, Object>> sponsors,
            String description
    ) {
        public static HackathonResponse from(Hackathon hackathon) {
            return new HackathonResponse(
                    hackathon.getId(),
                    hackathon.getTitle(),
                    hackathon.getBanner(),
                    hackathon.getDate(),
                    hackathon.getMode(),
                    hackathon.getLocation(),
                    hackathon.getPrizePool(),
                    hackathon.getTracks(),
                    hackathon.getEligibility(),
                    hackathon.getRegistrationDeadline(),
                    hackathon.getSchedule(),
                    hackathon.getSponsors(),
                    hackathon.getDescription()
            );
        }
    }

    public record CreateApplicationRequest(
            UUID hackathonId,
            @NotBlank(message = "Hackathon event name is required.")
            @Size(min = 2, max = 200, message = "Hackathon event name must be between 2 and 200 characters.")
            String hackathonTitle,
            @Size(max = 2000) String hackathonUrl,
            @NotNull(message = "Team-finding deadline is required.") LocalDate teamFinderDeadline,
            @Size(max = 10000) String otherInfo,
            @NotBlank(message = "Team name is required.")
            @Size(min = 2, max = 150, message = "Team name must be between 2 and 150 characters.")
            String teamName,
            @NotBlank(message = "Team lead name is required.")
            @Size(min = 2, max = 150, message = "Team lead name must be between 2 and 150 characters.")
            String leadName,
            @NotBlank(message = "Team lead email is required.")
            @Email(message = "Enter a valid team lead email.")
            @Size(max = 255) String leadEmail,
            @NotBlank(message = "Project domain is required.")
            @Size(min = 2, max = 120, message = "Project domain must be between 2 and 120 characters.")
            String domain,
            @NotBlank(message = "Project type is required.")
            @Size(min = 2, max = 80, message = "Project type must be between 2 and 80 characters.")
            String projectType,
            @Min(value = 2, message = "Teams must have at least 2 members.")
            @Max(value = 4, message = "Teams may have at most 4 members.")
            int memberCount,
            @NotBlank(message = "A project pitch is required.")
            @Size(min = 20, max = 10000, message = "Project pitch must be between 20 and 10000 characters.")
            String pitch,
            @NotNull(message = "Application visibility is required.") HackathonVisibility visibility,
            @Size(max = 20) List<String> targetDepartments
    ) {
    }

    public record UpdateApplicationStatusRequest(
            @NotNull(message = "Application status is required.") HackathonApplicationStatus status
    ) {
    }

    public record ApplicationResponse(
            UUID id,
            UUID hackathonId,
            String hackathonTitle,
            String hackathonUrl,
            LocalDate teamFinderDeadline,
            String otherInfo,
            String teamName,
            String leadName,
            String leadEmail,
            String domain,
            String track,
            String projectType,
            int memberCount,
            String pitch,
            HackathonApplicationStatus status,
            HackathonVisibility visibility,
            List<String> targetDepartments,
            UUID submittedById,
            Instant submittedAt
    ) {
        public static ApplicationResponse from(HackathonApplication application) {
            UUID hackathonId = application.getHackathon() != null
                    ? application.getHackathon().getId()
                    : null;
            String title = application.getHackathon() != null
                    ? application.getHackathon().getTitle()
                    : application.getHackathonTitle();
            return new ApplicationResponse(
                    application.getId(),
                    hackathonId,
                    title,
                    application.getHackathonUrl(),
                    application.getTeamFinderDeadline(),
                    application.getOtherInfo(),
                    application.getTeamName(),
                    application.getLeadName(),
                    application.getLeadEmail(),
                    application.getDomain(),
                    application.getDomain(),
                    application.getProjectType(),
                    application.getMemberCount(),
                    application.getPitch(),
                    application.getStatus(),
                    application.getVisibility(),
                    application.getTargetDepartments(),
                    application.getSubmittedByUser().getId(),
                    application.getSubmittedAt()
            );
        }
    }
}
