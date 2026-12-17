package com.vistara.connection;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface UserConnectionRepository extends JpaRepository<UserConnection, UUID> {

    @Query("""
            SELECT uc FROM UserConnection uc
            JOIN FETCH uc.requesterUser
            JOIN FETCH uc.recipientUser
            WHERE uc.id = :id
            """)
    Optional<UserConnection> findByIdWithUsers(@Param("id") UUID id);

    @Query("""
            SELECT uc FROM UserConnection uc
            JOIN FETCH uc.requesterUser
            JOIN FETCH uc.recipientUser
            WHERE (uc.requesterUser.id = :userA AND uc.recipientUser.id = :userB)
               OR (uc.requesterUser.id = :userB AND uc.recipientUser.id = :userA)
            """)
    Optional<UserConnection> findBetweenUsers(@Param("userA") UUID userA, @Param("userB") UUID userB);

    @Query("""
            SELECT uc FROM UserConnection uc
            JOIN FETCH uc.requesterUser req
            JOIN FETCH uc.recipientUser rec
            WHERE (req.id = :userId OR rec.id = :userId)
              AND req.deletedAt IS NULL
              AND req.accountStatus = com.vistara.user.AccountStatus.ACTIVE
              AND rec.deletedAt IS NULL
              AND rec.accountStatus = com.vistara.user.AccountStatus.ACTIVE
            ORDER BY uc.updatedAt DESC
            """)
    List<UserConnection> findAllActiveForUser(@Param("userId") UUID userId);

    @Query("""
            SELECT CASE WHEN COUNT(uc) > 0 THEN true ELSE false END
            FROM UserConnection uc
            WHERE uc.status = com.vistara.connection.ConnectionStatus.CONNECTED
              AND ((uc.requesterUser.id = :userA AND uc.recipientUser.id = :userB)
                OR (uc.requesterUser.id = :userB AND uc.recipientUser.id = :userA))
            """)
    boolean areUsersConnected(@Param("userA") UUID userA, @Param("userB") UUID userB);

    @Query("""
            SELECT CASE
                     WHEN uc.requesterUser.id = :userId THEN uc.recipientUser.id
                     ELSE uc.requesterUser.id
                   END
            FROM UserConnection uc
            WHERE uc.status = com.vistara.connection.ConnectionStatus.CONNECTED
              AND (uc.requesterUser.id = :userId OR uc.recipientUser.id = :userId)
              AND uc.requesterUser.deletedAt IS NULL
              AND uc.requesterUser.accountStatus = com.vistara.user.AccountStatus.ACTIVE
              AND uc.recipientUser.deletedAt IS NULL
              AND uc.recipientUser.accountStatus = com.vistara.user.AccountStatus.ACTIVE
            """)
    List<UUID> findConnectedPeerIds(@Param("userId") UUID userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            SELECT uc FROM UserConnection uc
            JOIN FETCH uc.requesterUser
            JOIN FETCH uc.recipientUser
            WHERE uc.status = com.vistara.connection.ConnectionStatus.CONNECTED
              AND ((uc.requesterUser.id = :userA AND uc.recipientUser.id = :userB)
                OR (uc.requesterUser.id = :userB AND uc.recipientUser.id = :userA))
            """)
    Optional<UserConnection> findConnectedBetweenUsersForUpdate(
            @Param("userA") UUID userA,
            @Param("userB") UUID userB
    );

    long countByStatus(ConnectionStatus status);
}
