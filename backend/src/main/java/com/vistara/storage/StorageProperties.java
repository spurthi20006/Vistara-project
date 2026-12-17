package com.vistara.storage;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configuration properties for Supabase Storage buckets and signed download URLs.
 */
@Getter
@Setter
@ConfigurationProperties(prefix = "vistara.storage")
public class StorageProperties {

    private String publicBucket = "vistara-public";
    private String privateBucket = "vistara-private";
    private int signedUrlTtlSeconds = 120;
}
