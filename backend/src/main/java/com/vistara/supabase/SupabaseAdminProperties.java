package com.vistara.supabase;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Backend-only configuration for Supabase Auth Admin API calls.
 * Never exposed to the frontend and never used for JWT signature verification.
 */
@Getter
@Setter
@ConfigurationProperties(prefix = "vistara.supabase")
public class SupabaseAdminProperties {

    private String url;
    private String serviceRoleKey;
}
