package com.vistara.community;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface CommunityActivityLogRepository extends JpaRepository<CommunityActivityLog, UUID> {

    List<CommunityActivityLog> findTop50ByCommunityIdOrderByCreatedAtDesc(UUID communityId);
}
