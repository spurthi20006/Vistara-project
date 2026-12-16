package com.vistara.community;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CommunityEventRegistrationRepository extends JpaRepository<CommunityEventRegistration, UUID> {

    List<CommunityEventRegistration> findAllByEventIdOrderByCreatedAtAsc(UUID eventId);

    Optional<CommunityEventRegistration> findByIdAndEventId(UUID id, UUID eventId);

    boolean existsByEventIdAndMemberEmailIgnoreCase(UUID eventId, String memberEmail);

    long countByEventId(UUID eventId);
}
