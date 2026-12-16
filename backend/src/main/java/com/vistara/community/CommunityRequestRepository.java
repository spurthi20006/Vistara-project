package com.vistara.community;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CommunityRequestRepository extends JpaRepository<CommunityRequest, UUID>, JpaSpecificationExecutor<CommunityRequest> {

    @EntityGraph(attributePaths = {"requesterUser", "branch"})
    List<CommunityRequest> findAllByRequesterUserIdOrderBySubmittedAtDesc(UUID requesterUserId);

    @EntityGraph(attributePaths = {"requesterUser", "branch"})
    Optional<CommunityRequest> findWithDetailsById(UUID id);

    @Query("SELECT COUNT(r) > 0 FROM CommunityRequest r WHERE LOWER(r.communityEmail) = LOWER(:email) AND r.status <> com.vistara.community.CommunityRequestStatus.REJECTED")
    boolean existsActiveByCommunityEmailIgnoreCase(@Param("email") String email);

    long countByStatus(CommunityRequestStatus status);
}
