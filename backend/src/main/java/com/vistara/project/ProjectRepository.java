package com.vistara.project;

import com.vistara.user.AccountStatus;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProjectRepository extends JpaRepository<Project, UUID>, JpaSpecificationExecutor<Project> {

    @EntityGraph(attributePaths = {"ownerUser"})
    Optional<Project> findWithOwnerById(UUID id);

    @Query("""
            SELECT DISTINCT p.domain FROM Project p
            JOIN p.ownerUser u
            WHERE u.deletedAt IS NULL
              AND u.accountStatus = com.vistara.user.AccountStatus.ACTIVE
            ORDER BY p.domain ASC
            """)
    List<String> findDistinctActiveDomains();

    long countByOwnerUserDeletedAtIsNullAndOwnerUserAccountStatus(AccountStatus accountStatus);
}
