package com.vistara.project;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ProjectScreenshotRepository extends JpaRepository<ProjectScreenshot, UUID> {

    List<ProjectScreenshot> findAllByProjectIdOrderByDisplayOrderAscCreatedAtAsc(UUID projectId);

    List<ProjectScreenshot> findAllByProjectIdInOrderByDisplayOrderAscCreatedAtAsc(List<UUID> projectIds);

    void deleteAllByProjectId(UUID projectId);
}
