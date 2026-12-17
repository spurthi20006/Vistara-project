package com.vistara.community;

import com.vistara.user.AccountStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.Optional;
import java.util.UUID;

public interface CommunityRepository extends JpaRepository<Community, UUID>, JpaSpecificationExecutor<Community> {

    Optional<Community> findByAccountUserId(UUID accountUserId);

    long countByAccountUserDeletedAtIsNull();

    long countByAccountUserDeletedAtIsNullAndAccountUserAccountStatus(AccountStatus accountStatus);

    boolean existsByLogoStoragePathAndIdNot(String logoStoragePath, UUID id);

    boolean existsByBannerStoragePathAndIdNot(String bannerStoragePath, UUID id);
}
