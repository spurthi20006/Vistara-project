package com.vistara.profile;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface StudentProfileRepository extends JpaRepository<StudentProfile, UUID>, JpaSpecificationExecutor<StudentProfile> {

    @EntityGraph(attributePaths = {"user", "branch"})
    Optional<StudentProfile> findWithUserAndBranchByUserId(UUID userId);

    @EntityGraph(attributePaths = {"branch"})
    List<StudentProfile> findWithBranchByUserIdIn(Collection<UUID> userIds);

    boolean existsByUsnIgnoreCase(String usn);

    boolean existsByUsnIgnoreCaseAndUserIdNot(String usn, UUID userId);

    long countByUserDeletedAtIsNull();

    long countByVerificationStatusAndUserDeletedAtIsNull(StudentVerificationStatus status);
}
