package com.vistara.storage;

import com.vistara.common.exception.BadRequestException;
import com.vistara.supabase.SupabaseAdminProperties;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import java.util.Map;

/**
 * Server-side client for Supabase Storage REST APIs ({@code /storage/v1/...}).
 * Uses the configured service-role credential exclusively on the backend.
 */
@Service
public class SupabaseStorageClient {

    private final SupabaseAdminProperties properties;
    private final RestClient.Builder restClientBuilder;

    public SupabaseStorageClient(SupabaseAdminProperties properties, RestClient.Builder restClientBuilder) {
        this.properties = properties;
        this.restClientBuilder = restClientBuilder;
    }

    public boolean isConfigured() {
        return StringUtils.hasText(properties.getUrl()) && StringUtils.hasText(properties.getServiceRoleKey());
    }

    public void uploadObject(String bucket, String objectPath, byte[] bytes, String contentType) {
        RestClient client = requireClient();
        try {
            client.post()
                    .uri("/storage/v1/object/{bucket}/{path}", bucket, objectPath)
                    .header("x-upsert", "false")
                    .contentType(MediaType.parseMediaType(contentType))
                    .body(bytes)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException ex) {
            throw new BadRequestException(
                    "STORAGE_UPLOAD_FAILED",
                    "Unable to store file in cloud storage (HTTP " + ex.getStatusCode().value() + ")."
            );
        } catch (RestClientException ex) {
            throw new BadRequestException("STORAGE_UPLOAD_FAILED", "Cloud storage service is currently unreachable.");
        }
    }

    public String createSignedUrl(String bucket, String objectPath, int expiresInSeconds) {
        RestClient client = requireClient();
        try {
            SignedUrlApiResponse response = client.post()
                    .uri("/storage/v1/object/sign/{bucket}/{path}", bucket, objectPath)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("expiresIn", expiresInSeconds))
                    .retrieve()
                    .body(SignedUrlApiResponse.class);

            if (response == null || !StringUtils.hasText(response.signedURL())) {
                throw new BadRequestException("STORAGE_SIGN_FAILED", "Cloud storage did not return a signed download URL.");
            }
            String signedPath = response.signedURL().trim();
            if (signedPath.startsWith("http://") || signedPath.startsWith("https://")) {
                return signedPath;
            }
            String baseUrl = normalizedBaseUrl();
            return signedPath.startsWith("/")
                    ? baseUrl + "/storage/v1" + signedPath
                    : baseUrl + "/storage/v1/" + signedPath;
        } catch (RestClientResponseException ex) {
            throw new BadRequestException(
                    "STORAGE_SIGN_FAILED",
                    "Unable to generate download URL (HTTP " + ex.getStatusCode().value() + ")."
            );
        } catch (RestClientException ex) {
            throw new BadRequestException("STORAGE_SIGN_FAILED", "Cloud storage service is currently unreachable.");
        }
    }

    public void deleteObject(String bucket, String objectPath) {
        RestClient client = requireClient();
        try {
            client.delete()
                    .uri("/storage/v1/object/{bucket}/{path}", bucket, objectPath)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 404) {
                return;
            }
            throw new BadRequestException(
                    "STORAGE_DELETE_FAILED",
                    "Unable to delete file from cloud storage (HTTP " + ex.getStatusCode().value() + ")."
            );
        } catch (RestClientException ex) {
            throw new BadRequestException("STORAGE_DELETE_FAILED", "Cloud storage service is currently unreachable.");
        }
    }

    public String buildPublicUrl(String bucket, String objectPath) {
        return normalizedBaseUrl() + "/storage/v1/object/public/" + bucket + "/" + objectPath;
    }

    private RestClient requireClient() {
        if (!isConfigured()) {
            throw new BadRequestException(
                    "STORAGE_NOT_CONFIGURED",
                    "Supabase Storage credentials are not configured on the backend."
            );
        }
        String key = properties.getServiceRoleKey().trim();
        return restClientBuilder
                .baseUrl(normalizedBaseUrl())
                .defaultHeader("apikey", key)
                .defaultHeader("Authorization", "Bearer " + key)
                .build();
    }

    private String normalizedBaseUrl() {
        return properties.getUrl().trim().replaceAll("/+$", "");
    }

    private record SignedUrlApiResponse(String signedURL) {
    }
}
