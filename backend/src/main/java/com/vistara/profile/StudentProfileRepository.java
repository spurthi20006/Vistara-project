package com.vistara.profile;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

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

    @Query("""
            SELECT sp.userId FROM StudentProfile sp
            WHERE sp.user.accountStatus = com.vistara.user.AccountStatus.ACTIVE
              AND sp.user.deletedAt IS NULL
            """)
    List<UUID> findActiveStudentUserIds();

    @Query("""
            SELECT sp.userId FROM StudentProfile sp
            WHERE sp.user.accountStatus = com.vistara.user.AccountStatus.ACTIVE
              AND sp.user.deletedAt IS NULL
              AND sp.branch.code IN :branchCodes
            """)
    List<UUID> findActiveStudentUserIdsByBranchCodes(@Param("branchCodes") Collection<String> branchCodes);
}
