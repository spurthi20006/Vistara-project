package com.vistara.hackathon;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface HackathonApplicationRepository extends JpaRepository<HackathonApplication, UUID> {

    @EntityGraph(attributePaths = {"submittedByUser", "hackathon"})
    List<HackathonApplication> findAllByOrderBySubmittedAtDesc();
}
