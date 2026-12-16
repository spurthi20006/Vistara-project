package com.vistara.community;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CommunityTaskRepository extends JpaRepository<CommunityTask, UUID> {

    List<CommunityTask> findAllByCommunityIdOrderByDeadlineAscCreatedAtDesc(UUID communityId);

    Optional<CommunityTask> findByIdAndCommunityId(UUID id, UUID communityId);

    long countByCommunityIdAndStatus(UUID communityId, CommunityTask.Status status);
}
