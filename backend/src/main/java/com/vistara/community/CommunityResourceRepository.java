package com.vistara.community;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CommunityResourceRepository extends JpaRepository<CommunityResource, UUID> {

    List<CommunityResource> findAllByCommunityIdOrderByUploadedAtDesc(UUID communityId);

    Optional<CommunityResource> findByIdAndCommunityId(UUID id, UUID communityId);
}
