package com.vistara.project.dto;

import com.vistara.project.AlumniSupportRole;
import com.vistara.project.ProjectAlumniSupport;
import com.vistara.project.ProjectScreenshot;
import com.vistara.user.UserRole;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class ProjectDtos {

    private ProjectDtos() {
    }

    public record AlumniSupportCreditRequest(
            UUID alumniUserId,
            @Size(max = 150) String alumniName,
            @NotNull(message = "Support role is required.") AlumniSupportRole supportRole
    ) {
    }

    public record ScreenshotInput(
            String storagePath,
            @Size(max = 2000) String url,
            @Size(max = 255) String fileName,
            @Size(max = 120) String mimeType,
            Long sizeBytes
    ) {
    }

    public record ScreenshotDto(
            UUID id,
            String url,
            String fileName,
            String mimeType,
            Long sizeBytes,
            int displayOrder
    ) {
        public static ScreenshotDto from(ProjectScreenshot s) {
            return new ScreenshotDto(
                    s.getId(),
                    s.getUrl(),
                    s.getFileName(),
                    s.getMimeType(),
                    s.getSizeBytes(),
                    s.getDisplayOrder()
            );
        }
    }

    public record CreateProjectRequest(
            @NotBlank(message = "Project title is required.")
            @Size(min = 3, max = 200, message = "Enter a project title between 3 and 200 characters.")
            String title,

            @NotBlank(message = "Project domain is required.")
            @Size(min = 2, max = 100, message = "Enter a project domain between 2 and 100 characters.")
            String domain,

            @NotBlank(message = "Project summary is required.")
            @Size(min = 12, max = 400, message = "Provide a summary between 12 and 400 characters.")
            String summary,

            @NotBlank(message = "Detailed description is required.")
            @Size(min = 20, max = 10000, message = "Describe your project in at least 20 characters.")
            String description,

            @NotEmpty(message = "List at least one technology.")
            List<String> techStack,

            List<String> teamMembers,

            @NotBlank(message = "GitHub repository URL is required.")
            @Size(max = 1000)
            String githubUrl,

            @NotBlank(message = "Deployment URL is required.")
            @Size(max = 1000)
            String deploymentUrl,

            @Size(max = 2000)
            String thumbnailUrl,

            @Size(max = 500)
            String thumbnailStoragePath,

            @Size(max = 2000)
            String videoUrl,

            @Size(max = 500)
            String videoStoragePath,

            @Valid
            List<ScreenshotInput> screenshots,

            @Valid
            List<AlumniSupportCreditRequest> alumniSupports
    ) {
        public CreateProjectRequest(
                String title, String domain, String summary, String description,
                List<String> techStack, List<String> teamMembers,
                String githubUrl, String deploymentUrl,
                String thumbnailUrl, String videoUrl,
                List<AlumniSupportCreditRequest> alumniSupports
        ) {
            this(title, domain, summary, description, techStack, teamMembers,
                    githubUrl, deploymentUrl, thumbnailUrl, null, videoUrl, null, List.of(), alumniSupports);
        }
    }

    public record UpdateProjectRequest(
            @NotBlank(message = "Project title is required.")
            @Size(min = 3, max = 200, message = "Enter a project title between 3 and 200 characters.")
            String title,

            @NotBlank(message = "Project domain is required.")
            @Size(min = 2, max = 100, message = "Enter a project domain between 2 and 100 characters.")
            String domain,

            @NotBlank(message = "Project summary is required.")
            @Size(min = 12, max = 400, message = "Provide a summary between 12 and 400 characters.")
            String summary,

            @NotBlank(message = "Detailed description is required.")
            @Size(min = 20, max = 10000, message = "Describe your project in at least 20 characters.")
            String description,

            @NotEmpty(message = "List at least one technology.")
            List<String> techStack,

            List<String> teamMembers,

            @NotBlank(message = "GitHub repository URL is required.")
            @Size(max = 1000)
            String githubUrl,

            @NotBlank(message = "Deployment URL is required.")
            @Size(max = 1000)
            String deploymentUrl,

            @Size(max = 2000)
            String thumbnailUrl,

            @Size(max = 500)
            String thumbnailStoragePath,

            @Size(max = 2000)
            String videoUrl,

            @Size(max = 500)
            String videoStoragePath,

            @Valid
            List<ScreenshotInput> screenshots,

            @Valid
            List<AlumniSupportCreditRequest> alumniSupports
    ) {
        public UpdateProjectRequest(
                String title, String domain, String summary, String description,
                List<String> techStack, List<String> teamMembers,
                String githubUrl, String deploymentUrl,
                String thumbnailUrl, String videoUrl,
                List<AlumniSupportCreditRequest> alumniSupports
        ) {
            this(title, domain, summary, description, techStack, teamMembers,
                    githubUrl, deploymentUrl, thumbnailUrl, null, videoUrl, null, null, alumniSupports);
        }
    }

    public record AlumniSupportUpsertRequest(
            @NotNull(message = "Support role is required.")
            AlumniSupportRole supportRole
    ) {
    }

    public record AlumniSupportDto(
            UUID id,
            UUID alumniUserId,
            String name,
            AlumniSupportRole supportRole,
            String roleLabel,
            String company,
            String jobRole,
            Instant joinedAt
    ) {
        public static AlumniSupportDto from(ProjectAlumniSupport support) {
            return new AlumniSupportDto(
                    support.getId(),
                    support.getAlumniUser() != null ? support.getAlumniUser().getId() : null,
                    support.getAlumniName(),
                    support.getSupportRole(),
                    support.getSupportRole().getLabel(),
                    support.getCompany(),
                    support.getJobRole(),
                    support.getJoinedAt()
            );
        }
    }

    public record ProjectLikeResponse(
            UUID projectId,
            boolean liked,
            long likesCount
    ) {
    }

    public record ProjectResponse(
            UUID id,
            UUID ownerId,
            String ownerName,
            UserRole ownerRole,
            String ownerAvatarUrl,
            String title,
            String domain,
            String thumbnailUrl,
            String videoUrl,
            List<ScreenshotDto> screenshots,
            String summary,
            String description,
            List<String> techStack,
            List<String> teamMembers,
            String githubUrl,
            String deploymentUrl,
            long likesCount,
            boolean likedByViewer,
            boolean owner,
            List<AlumniSupportDto> alumniSupports,
            Instant createdAt,
            Instant updatedAt
    ) {
        public ProjectResponse(
                UUID id, UUID ownerId, String ownerName, UserRole ownerRole, String ownerAvatarUrl,
                String title, String domain, String thumbnailUrl, String videoUrl,
                String summary, String description, List<String> techStack, List<String> teamMembers,
                String githubUrl, String deploymentUrl, long likesCount, boolean likedByViewer,
                boolean owner, List<AlumniSupportDto> alumniSupports, Instant createdAt, Instant updatedAt
        ) {
            this(id, ownerId, ownerName, ownerRole, ownerAvatarUrl, title, domain,
                    thumbnailUrl, videoUrl, List.of(), summary, description, techStack, teamMembers,
                    githubUrl, deploymentUrl, likesCount, likedByViewer, owner, alumniSupports, createdAt, updatedAt);
        }
    }
}
