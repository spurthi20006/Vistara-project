package com.vistara.community;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CommunityDiscussionRepository extends JpaRepository<CommunityDiscussion, UUID> {

    List<CommunityDiscussion> findAllByCommunityIdOrderByCreatedAtDesc(UUID communityId);

    Optional<CommunityDiscussion> findByIdAndCommunityId(UUID id, UUID communityId);

    long countByCommunityIdAndStatus(UUID communityId, CommunityDiscussion.Status status);
}
