package com.vistara.community.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateCommunityRequestDto(
        @NotBlank(message = "Community name is required.")
        @Size(min = 2, max = 150)
        String communityName,

        @NotBlank(message = "Category is required.")
        @Size(max = 80)
        String category,

        String branchCode,

        @NotBlank(message = "Description is required.")
        @Size(min = 20, max = 2000, message = "Description must be between 20 and 2000 characters.")
        String description,

        @NotBlank(message = "Purpose is required.")
        @Size(min = 10, max = 2000)
        String purpose,

        @NotBlank(message = "Proposed activities are required.")
        @Size(min = 10, max = 2000)
        String proposedActivities,

        String logoUrl,
        @Size(max = 150) String location,
        @Size(max = 150) String meetingSchedule,

        @NotBlank(message = "Community email is required.")
        @Email(message = "Enter a valid Community email address.")
        String communityEmail,

        @NotBlank(message = "Community password is required.")
        @Size(min = 8, max = 128, message = "Community password must be between 8 and 128 characters.")
        String communityPassword
) {
}
