package com.vistara.community;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CommunityMembershipRepository extends JpaRepository<CommunityMembership, UUID> {

    Optional<CommunityMembership> findByCommunityIdAndStudentUserId(UUID communityId, UUID studentUserId);

    Optional<CommunityMembership> findByIdAndCommunityId(UUID id, UUID communityId);

    boolean existsByCommunityIdAndMemberEmailIgnoreCase(UUID communityId, String memberEmail);

    List<CommunityMembership> findAllByCommunityIdAndApplicationStatusOrderByRequestedAtDesc(
            UUID communityId,
            MembershipApplicationStatus applicationStatus
    );

    List<CommunityMembership> findAllByCommunityIdAndApplicationStatusOrderByJoinedAtDesc(
            UUID communityId,
            MembershipApplicationStatus applicationStatus
    );

    long countByCommunityIdAndApplicationStatus(UUID communityId, MembershipApplicationStatus applicationStatus);

    long countByCommunityIdAndApplicationStatusAndMemberStatus(
            UUID communityId,
            MembershipApplicationStatus applicationStatus,
            MemberStatus memberStatus
    );
}
