package com.vistara.profile.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateExperienceRequest(
        @NotBlank(message = "Role title is required.")
        @Size(max = 150)
        String roleTitle,

        @NotBlank(message = "Company is required.")
        @Size(max = 150)
        String company,

        @Size(max = 100)
        String durationLabel,

        @Size(max = 2000)
        String description
) {
}
