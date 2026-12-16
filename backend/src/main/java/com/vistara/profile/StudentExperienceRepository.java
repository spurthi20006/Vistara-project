package com.vistara.profile;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface StudentExperienceRepository extends JpaRepository<StudentExperience, UUID> {

    List<StudentExperience> findAllByStudentProfileUserIdOrderByCreatedAtDesc(UUID studentUserId);

    Optional<StudentExperience> findByIdAndStudentProfileUserId(UUID id, UUID studentUserId);
}
