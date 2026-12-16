package com.vistara.common.health;

import com.vistara.common.response.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Public operational health endpoint for Phase 1 foundation verification.
 */
@RestController
@RequestMapping("/api/v1/health")
@Tag(name = "Health", description = "Service liveness and foundation verification")
public class HealthController {

    private final String applicationName;
    private final String activeProfile;

    public HealthController(
            @Value("${spring.application.name:vistara-backend}") String applicationName,
            @Value("${spring.profiles.active:dev}") String activeProfile
    ) {
        this.applicationName = applicationName;
        this.activeProfile = activeProfile;
    }

    @GetMapping
    @Operation(summary = "Check API health", description = "Returns service status without requiring authentication.")
    public ResponseEntity<ApiResponse<HealthStatus>> health() {
        HealthStatus status = new HealthStatus("UP", applicationName, activeProfile);
        return ResponseEntity.ok(ApiResponse.ok("Vistara backend is running.", status));
    }

    public record HealthStatus(String status, String service, String profile) {
    }
}
