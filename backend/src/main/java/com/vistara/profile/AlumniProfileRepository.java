package com.vistara.profile;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AlumniProfileRepository extends JpaRepository<AlumniProfile, UUID>, JpaSpecificationExecutor<AlumniProfile> {

    @EntityGraph(attributePaths = {"user", "branch"})
    Optional<AlumniProfile> findWithUserAndBranchByUserId(UUID userId);

    @EntityGraph(attributePaths = {"branch"})
    List<AlumniProfile> findWithBranchByUserIdIn(Collection<UUID> userIds);

    long countByUserDeletedAtIsNull();

    long countByVerificationStatusAndUserDeletedAtIsNull(AlumniVerificationStatus status);
}
