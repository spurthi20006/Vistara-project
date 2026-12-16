package com.vistara.admin;

import com.vistara.supabase.SupabaseAdminClient;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.Map;
import java.util.UUID;

/**
 * Idempotently provisions the initial Admin account when explicitly enabled via environment variables.
 * Never logs credentials or service role secrets.
 */
@Slf4j
@Component
@Profile("!phase12-test")
@RequiredArgsConstructor
public class AdminBootstrapRunner implements ApplicationRunner {

    private final AdminBootstrapProperties properties;
    private final AppUserRepository appUserRepository;
    private final SupabaseAdminClient supabaseAdminClient;
    private final AuditLogService auditLogService;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (!properties.isEnabled()) {
            return;
        }

        long activeAdmins = appUserRepository.countByRoleAndAccountStatusAndDeletedAtIsNull(
                UserRole.ADMIN,
                AccountStatus.ACTIVE
        );
        if (activeAdmins > 0) {
            log.info("Admin bootstrap skipped: {} active admin account(s) already exist.", activeAdmins);
            return;
        }

        if (!StringUtils.hasText(properties.getEmail()) || !StringUtils.hasText(properties.getPassword())) {
            throw new IllegalStateException(
                    "VISTARA_ADMIN_BOOTSTRAP_EMAIL and VISTARA_ADMIN_BOOTSTRAP_PASSWORD must be set when admin bootstrap is enabled."
            );
        }

        String normalizedEmail = properties.getEmail().trim().toLowerCase();
        if (appUserRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new IllegalStateException("Admin bootstrap email is already registered under a non-admin or inactive account.");
        }

        String fullName = StringUtils.hasText(properties.getFullName())
                ? properties.getFullName().trim()
                : "Vistara Administrator";

        UUID supabaseUserId = supabaseAdminClient.createUser(normalizedEmail, properties.getPassword(), fullName, true);

        AppUser admin = new AppUser();
        admin.setSupabaseUserId(supabaseUserId);
        admin.setEmail(normalizedEmail);
        admin.setFullName(fullName);
        admin.setRole(UserRole.ADMIN);
        admin.setAccountStatus(AccountStatus.ACTIVE);
        AppUser saved = appUserRepository.save(admin);

        auditLogService.record(
                saved.getId(),
                "ADMIN_BOOTSTRAPPED",
                "APP_USER",
                saved.getId(),
                saved.getEmail(),
                saved.getRole().name(),
                "Initial administrator provisioned via controlled bootstrap",
                Map.of("supabaseUserId", supabaseUserId.toString())
        );

        log.info("Initial Vistara admin account provisioned successfully for {}.", normalizedEmail);
    }
}
