package com.vistara.profile.dto;

import com.vistara.profile.StudentExperience;

import java.time.Instant;
import java.util.UUID;

public record StudentExperienceDto(
        UUID id,
        String roleTitle,
        String company,
        String durationLabel,
        String description,
        Instant createdAt
) {
    public static StudentExperienceDto from(StudentExperience entity) {
        return new StudentExperienceDto(
                entity.getId(),
                entity.getRoleTitle(),
                entity.getCompany(),
                entity.getDurationLabel(),
                entity.getDescription(),
                entity.getCreatedAt()
        );
    }
}
