package com.vistara.community;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CommunityInternalAnnouncementRepository extends JpaRepository<CommunityInternalAnnouncement, UUID> {

    List<CommunityInternalAnnouncement> findAllByCommunityIdOrderByPinnedDescCreatedAtDesc(UUID communityId);

    List<CommunityInternalAnnouncement> findAllByCommunityIdAndStatusOrderByPinnedDescCreatedAtDesc(
            UUID communityId,
            CommunityInternalAnnouncement.Status status
    );

    Optional<CommunityInternalAnnouncement> findByIdAndCommunityId(UUID id, UUID communityId);
}
