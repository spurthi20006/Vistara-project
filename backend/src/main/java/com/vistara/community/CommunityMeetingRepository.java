package com.vistara.community;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CommunityMeetingRepository extends JpaRepository<CommunityMeeting, UUID> {

    List<CommunityMeeting> findAllByCommunityIdOrderByMeetingDateDesc(UUID communityId);

    Optional<CommunityMeeting> findByIdAndCommunityId(UUID id, UUID communityId);
}
