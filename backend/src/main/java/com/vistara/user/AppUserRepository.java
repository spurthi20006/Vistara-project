package com.vistara.user;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.Optional;
import java.util.UUID;

public interface AppUserRepository extends JpaRepository<AppUser, UUID>, JpaSpecificationExecutor<AppUser> {

    Optional<AppUser> findBySupabaseUserId(UUID supabaseUserId);

    Optional<AppUser> findByEmailIgnoreCase(String email);

    boolean existsBySupabaseUserId(UUID supabaseUserId);

    boolean existsByEmailIgnoreCase(String email);

    long countByRoleAndAccountStatusAndDeletedAtIsNull(UserRole role, AccountStatus accountStatus);

    long countByDeletedAtIsNull();

    long countByDeletedAtIsNotNull();

    long countByRoleAndDeletedAtIsNull(UserRole role);

    long countByAccountStatusAndDeletedAtIsNull(AccountStatus accountStatus);
}
