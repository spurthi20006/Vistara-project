package com.vistara.supabase;

import com.vistara.common.exception.BadRequestException;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.util.Map;
import java.util.UUID;

/**
 * Server-side client for Supabase Auth Admin APIs ({@code /auth/v1/admin/users}).
 * Used strictly for controlled admin/user/community provisioning without storing passwords in Vistara tables.
 */
@Service
public class SupabaseAdminClient {

    private final SupabaseAdminProperties properties;
    private final RestClient.Builder restClientBuilder;

    public SupabaseAdminClient(SupabaseAdminProperties properties, RestClient.Builder restClientBuilder) {
        this.properties = properties;
        this.restClientBuilder = restClientBuilder;
    }

    public boolean isConfigured() {
        return StringUtils.hasText(properties.getUrl()) && StringUtils.hasText(properties.getServiceRoleKey());
    }

    public UUID createUser(String email, String password, String fullName, boolean emailConfirmed) {
        return createUserInternal(email, password, fullName, emailConfirmed, null, null);
    }

    public UUID createPendingCommunityUser(String email, String password, String communityName) {
        return createUserInternal(email, password, communityName, true, "876000h", "COMMUNITY");
    }

    private UUID createUserInternal(
            String email,
            String password,
            String fullName,
            boolean emailConfirmed,
            String banDuration,
            String accountType
    ) {
        RestClient client = requireClient();
        Map<String, Object> metadata = accountType != null
                ? Map.of("full_name", fullName.trim(), "account_type", accountType)
                : Map.of("full_name", fullName.trim());

        java.util.Map<String, Object> payload = new java.util.LinkedHashMap<>();
        payload.put("email", email.trim().toLowerCase());
        payload.put("password", password);
        payload.put("email_confirm", emailConfirmed);
        payload.put("user_metadata", metadata);
        if (banDuration != null) {
            payload.put("ban_duration", banDuration);
        }

        try {
            SupabaseAdminUserResponse response = client.post()
                    .uri("/auth/v1/admin/users")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(SupabaseAdminUserResponse.class);

            if (response == null || response.id() == null) {
                throw new BadRequestException("SUPABASE_PROVISION_FAILED", "Supabase Admin API did not return a user ID.");
            }
            return response.id();
        } catch (RestClientResponseException ex) {
            throw new BadRequestException(
                    "SUPABASE_PROVISION_FAILED",
                    "Failed to provision Supabase Auth identity (HTTP " + ex.getStatusCode().value() + ")."
            );
        }
    }

    public void updateUserBanDuration(UUID supabaseUserId, String banDuration) {
        RestClient client = requireClient();
        try {
            client.put()
                    .uri("/auth/v1/admin/users/{id}", supabaseUserId)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("ban_duration", banDuration))
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException ex) {
            throw new BadRequestException(
                    "SUPABASE_ADMIN_UPDATE_FAILED",
                    "Failed to update Supabase Auth user state (HTTP " + ex.getStatusCode().value() + ")."
            );
        }
    }

    public void deleteUser(UUID supabaseUserId) {
        RestClient client = requireClient();
        try {
            client.delete()
                    .uri("/auth/v1/admin/users/{id}", supabaseUserId)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException ex) {
            throw new BadRequestException(
                    "SUPABASE_ADMIN_DELETE_FAILED",
                    "Failed to delete Supabase Auth user (HTTP " + ex.getStatusCode().value() + ")."
            );
        }
    }

    private RestClient requireClient() {
        if (!isConfigured()) {
            throw new BadRequestException(
                    "SUPABASE_ADMIN_UNCONFIGURED",
                    "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured for backend user provisioning."
            );
        }
        String baseUrl = properties.getUrl().endsWith("/")
                ? properties.getUrl().substring(0, properties.getUrl().length() - 1)
                : properties.getUrl();

        return restClientBuilder
                .baseUrl(baseUrl)
                .defaultHeader("apikey", properties.getServiceRoleKey())
                .defaultHeader("Authorization", "Bearer " + properties.getServiceRoleKey())
                .build();
    }

    public record SupabaseAdminUserResponse(UUID id, String email) {
    }
}
