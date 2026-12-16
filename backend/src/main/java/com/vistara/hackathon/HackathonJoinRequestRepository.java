package com.vistara.hackathon;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface HackathonJoinRequestRepository extends JpaRepository<HackathonJoinRequest, UUID> {

    boolean existsByTeamPostIdAndApplicantIdAndStatus(
            UUID teamPostId,
            UUID applicantId,
            HackathonJoinRequestStatus status
    );

    long countByTeamPostIdAndStatus(UUID teamPostId, HackathonJoinRequestStatus status);

    List<HackathonJoinRequest> findAllByTeamPostIdAndStatusOrderByCreatedAtAsc(
            UUID teamPostId,
            HackathonJoinRequestStatus status
    );

    @EntityGraph(attributePaths = {"applicant"})
    List<HackathonJoinRequest> findAllByTeamPostIdOrderByCreatedAtAsc(UUID teamPostId);

    @EntityGraph(attributePaths = {"applicant", "teamPost", "teamPost.creator"})
    Page<HackathonJoinRequest> findAllByApplicantIdOrderByCreatedAtDesc(UUID applicantId, Pageable pageable);

    @Query("select request.teamPost.id from HackathonJoinRequest request where request.id = :id")
    Optional<UUID> findTeamPostIdById(@Param("id") UUID id);

    @Query("""
            select request
            from HackathonJoinRequest request
            join fetch request.applicant
            where request.teamPost.id in :teamPostIds
              and request.status = :status
            """)
    List<HackathonJoinRequest> findAllByTeamPostIdInAndStatus(
            @Param("teamPostIds") Collection<UUID> teamPostIds,
            @Param("status") HackathonJoinRequestStatus status
    );
}
