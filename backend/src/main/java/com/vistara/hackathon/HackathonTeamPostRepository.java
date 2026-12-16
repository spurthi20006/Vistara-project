package com.vistara.hackathon;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface HackathonTeamPostRepository extends JpaRepository<HackathonTeamPost, UUID> {

    @Query(value = """
            SELECT p.*
            FROM hackathon_team_posts p
            JOIN app_users creator ON creator.id = p.creator_user_id
            WHERE p.status = 'OPEN'
              AND p.expires_at > :now
              AND creator.account_status = 'ACTIVE'
              AND creator.deleted_at IS NULL
              AND (
                    p.visibility = 'PUBLIC'
                    OR p.creator_user_id = :viewerId
                    OR (
                        p.visibility = 'CONNECTIONS_ONLY'
                        AND EXISTS (
                            SELECT 1
                            FROM user_connections uc
                            JOIN app_users requester ON requester.id = uc.requester_user_id
                            JOIN app_users recipient ON recipient.id = uc.recipient_user_id
                            WHERE uc.status = 'CONNECTED'
                              AND requester.account_status = 'ACTIVE'
                              AND requester.deleted_at IS NULL
                              AND recipient.account_status = 'ACTIVE'
                              AND recipient.deleted_at IS NULL
                              AND (
                                    (uc.requester_user_id = :viewerId AND uc.recipient_user_id = p.creator_user_id)
                                    OR (uc.recipient_user_id = :viewerId AND uc.requester_user_id = p.creator_user_id)
                              )
                        )
                    )
              )
              AND (
                    :search IS NULL
                    OR LOWER(p.hackathon_name) LIKE CONCAT('%', LOWER(:search), '%')
                    OR LOWER(p.description) LIKE CONCAT('%', LOWER(:search), '%')
                    OR LOWER(array_to_string(p.required_skills, ' ')) LIKE CONCAT('%', LOWER(:search), '%')
              )
              AND (
                    :skill IS NULL
                    OR EXISTS (
                        SELECT 1 FROM unnest(p.required_skills) AS required_skill
                        WHERE LOWER(required_skill) = LOWER(:skill)
                    )
              )
            ORDER BY p.created_at DESC
            """,
            countQuery = """
            SELECT COUNT(*)
            FROM hackathon_team_posts p
            JOIN app_users creator ON creator.id = p.creator_user_id
            WHERE p.status = 'OPEN'
              AND p.expires_at > :now
              AND creator.account_status = 'ACTIVE'
              AND creator.deleted_at IS NULL
              AND (
                    p.visibility = 'PUBLIC'
                    OR p.creator_user_id = :viewerId
                    OR (
                        p.visibility = 'CONNECTIONS_ONLY'
                        AND EXISTS (
                            SELECT 1
                            FROM user_connections uc
                            JOIN app_users requester ON requester.id = uc.requester_user_id
                            JOIN app_users recipient ON recipient.id = uc.recipient_user_id
                            WHERE uc.status = 'CONNECTED'
                              AND requester.account_status = 'ACTIVE'
                              AND requester.deleted_at IS NULL
                              AND recipient.account_status = 'ACTIVE'
                              AND recipient.deleted_at IS NULL
                              AND (
                                    (uc.requester_user_id = :viewerId AND uc.recipient_user_id = p.creator_user_id)
                                    OR (uc.recipient_user_id = :viewerId AND uc.requester_user_id = p.creator_user_id)
                              )
                        )
                    )
              )
              AND (
                    :search IS NULL
                    OR LOWER(p.hackathon_name) LIKE CONCAT('%', LOWER(:search), '%')
                    OR LOWER(p.description) LIKE CONCAT('%', LOWER(:search), '%')
                    OR LOWER(array_to_string(p.required_skills, ' ')) LIKE CONCAT('%', LOWER(:search), '%')
              )
              AND (
                    :skill IS NULL
                    OR EXISTS (
                        SELECT 1 FROM unnest(p.required_skills) AS required_skill
                        WHERE LOWER(required_skill) = LOWER(:skill)
                    )
              )
            """,
            nativeQuery = true)
    Page<HackathonTeamPost> findDiscoverable(
            @Param("viewerId") UUID viewerId,
            @Param("now") Instant now,
            @Param("search") String search,
            @Param("skill") String skill,
            Pageable pageable
    );

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select post from HackathonTeamPost post where post.id = :id")
    Optional<HackathonTeamPost> findByIdForUpdate(@Param("id") UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    List<HackathonTeamPost> findAllByStatusAndExpiresAtLessThanEqualOrderByExpiresAtAsc(
            HackathonTeamPostStatus status,
            Instant now
    );

    Page<HackathonTeamPost> findAllByCreatorIdOrderByCreatedAtDesc(UUID creatorId, Pageable pageable);

    Optional<HackathonTeamPost> findByIdAndCreatorId(UUID id, UUID creatorId);
}
