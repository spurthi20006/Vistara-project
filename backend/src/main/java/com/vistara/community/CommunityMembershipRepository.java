package com.vistara.community;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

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

    @Query("""
            SELECT m.studentUser.id FROM CommunityMembership m
            WHERE m.community.id = :communityId
              AND m.applicationStatus = com.vistara.community.MembershipApplicationStatus.APPROVED
              AND m.memberStatus = com.vistara.community.MemberStatus.ACTIVE
              AND m.studentUser IS NOT NULL
              AND m.studentUser.role = com.vistara.user.UserRole.STUDENT
              AND m.studentUser.accountStatus = com.vistara.user.AccountStatus.ACTIVE
              AND m.studentUser.deletedAt IS NULL
            """)
    List<UUID> findActiveApprovedStudentUserIdsByCommunityId(@Param("communityId") UUID communityId);
}
