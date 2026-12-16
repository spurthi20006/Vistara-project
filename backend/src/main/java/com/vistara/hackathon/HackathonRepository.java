package com.vistara.hackathon;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface HackathonRepository extends JpaRepository<Hackathon, UUID> {

    List<Hackathon> findAllByStatusOrderByCreatedAtDesc(HackathonStatus status);

    Optional<Hackathon> findByIdAndStatus(UUID id, HackathonStatus status);
}
