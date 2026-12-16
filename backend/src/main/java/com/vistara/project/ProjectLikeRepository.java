package com.vistara.project;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface ProjectLikeRepository extends JpaRepository<ProjectLike, ProjectLike.ProjectLikeId> {

    List<ProjectLike> findAllByIdProjectIdIn(Collection<UUID> projectIds);

    long countByIdProjectId(UUID projectId);

    boolean existsByIdProjectIdAndIdUserId(UUID projectId, UUID userId);
}
