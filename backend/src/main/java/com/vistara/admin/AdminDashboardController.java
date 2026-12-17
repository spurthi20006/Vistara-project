package com.vistara.admin;

import com.vistara.admin.dto.AdminDashboardOverviewResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/dashboard")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
@Tag(name = "Admin Dashboard", description = "Database-backed overview statistics for Vistara Administrators")
public class AdminDashboardController {

    private final AdminDashboardService adminDashboardService;

    @GetMapping("/overview")
    @Operation(summary = "Get consolidated Admin Dashboard overview statistics")
    public ResponseEntity<AdminDashboardOverviewResponse> getOverview() {
        return ResponseEntity.ok(adminDashboardService.getOverview());
    }
}
