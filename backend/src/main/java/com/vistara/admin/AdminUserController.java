package com.vistara.admin;

import com.vistara.admin.dto.AdminCreateUserRequest;
import com.vistara.admin.dto.AdminUpdateUserRequest;
import com.vistara.admin.dto.AdminUserDetailResponse;
import com.vistara.admin.dto.AdminUsersListResponse;
import com.vistara.admin.dto.DeleteUserRequest;
import com.vistara.admin.dto.UpdateAccountStatusRequest;
import com.vistara.security.VistaraUserPrincipal;
import com.vistara.user.AccountStatus;
import com.vistara.user.UserRole;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/users")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
@Tag(name = "Admin — User Management", description = "Controlled 4-role user provisioning, editing, status changes, and soft deletion")
public class AdminUserController {

    private final AdminUserService adminUserService;

    @GetMapping
    @Operation(summary = "List users with filters and KPI stats")
    public ResponseEntity<AdminUsersListResponse> listUsers(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) UserRole role,
            @RequestParam(required = false) AccountStatus status,
            @RequestParam(defaultValue = "false") boolean includeDeleted,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(adminUserService.listUsers(search, role, status, includeDeleted, page, size));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get full user detail")
    public ResponseEntity<AdminUserDetailResponse> getUserDetail(@PathVariable UUID id) {
        return ResponseEntity.ok(adminUserService.getUserDetail(id));
    }

    @PostMapping
    @Operation(summary = "Create a user account across any of the 4 roles")
    public ResponseEntity<AdminUserDetailResponse> createUser(
            @AuthenticationPrincipal VistaraUserPrincipal actor,
            @Valid @RequestBody AdminCreateUserRequest request
    ) {
        AdminUserDetailResponse created = adminUserService.createUser(actor.appUserId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping("/{id}")
    @Operation(summary = "Update user details or migrate role")
    public ResponseEntity<AdminUserDetailResponse> updateUser(
            @AuthenticationPrincipal VistaraUserPrincipal actor,
            @PathVariable UUID id,
            @Valid @RequestBody AdminUpdateUserRequest request
    ) {
        return ResponseEntity.ok(adminUserService.updateUser(actor.appUserId(), id, request));
    }

    @PatchMapping("/{id}/status")
    @Operation(summary = "Suspend or reactivate a user account")
    public ResponseEntity<AdminUserDetailResponse> updateStatus(
            @AuthenticationPrincipal VistaraUserPrincipal actor,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateAccountStatusRequest request
    ) {
        return ResponseEntity.ok(adminUserService.updateAccountStatus(actor.appUserId(), id, request));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Soft-delete a user account")
    public ResponseEntity<Void> softDeleteUser(
            @AuthenticationPrincipal VistaraUserPrincipal actor,
            @PathVariable UUID id,
            @Valid @RequestBody(required = false) DeleteUserRequest request
    ) {
        adminUserService.softDeleteUser(actor.appUserId(), id, request);
        return ResponseEntity.noContent().build();
    }
}
