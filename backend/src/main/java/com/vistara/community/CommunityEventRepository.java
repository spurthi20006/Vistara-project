package com.vistara.community;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CommunityEventRepository extends JpaRepository<CommunityEvent, UUID> {

    List<CommunityEvent> findAllByCommunityIdOrderByEventDateAsc(UUID communityId);

    List<CommunityEvent> findAllByCommunityIdAndStatusOrderByEventDateAsc(UUID communityId, CommunityEvent.Status status);

    Optional<CommunityEvent> findByIdAndCommunityId(UUID id, UUID communityId);

    long countByCommunityIdAndStatus(UUID communityId, CommunityEvent.Status status);
}
