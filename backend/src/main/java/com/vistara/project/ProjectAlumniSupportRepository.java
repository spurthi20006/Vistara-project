package com.vistara.project;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProjectAlumniSupportRepository extends JpaRepository<ProjectAlumniSupport, UUID> {

    @Query("""
            SELECT pas FROM ProjectAlumniSupport pas
            LEFT JOIN FETCH pas.alumniUser
            WHERE pas.project.id IN :projectIds
            ORDER BY pas.joinedAt ASC
            """)
    List<ProjectAlumniSupport> findAllByProjectIdInOrderByJoinedAtAsc(@Param("projectIds") Collection<UUID> projectIds);

    @Query("""
            SELECT pas FROM ProjectAlumniSupport pas
            LEFT JOIN FETCH pas.alumniUser
            WHERE pas.project.id = :projectId
            ORDER BY pas.joinedAt ASC
            """)
    List<ProjectAlumniSupport> findAllByProjectIdOrderByJoinedAtAsc(@Param("projectId") UUID projectId);

    Optional<ProjectAlumniSupport> findByProjectIdAndAlumniUserId(UUID projectId, UUID alumniUserId);

    void deleteAllByProjectId(UUID projectId);
}
