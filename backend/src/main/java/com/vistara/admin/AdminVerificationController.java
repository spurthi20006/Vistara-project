package com.vistara.admin;

import com.vistara.admin.dto.AlumniVerificationItemResponse;
import com.vistara.admin.dto.AlumniVerificationListResponse;
import com.vistara.admin.dto.BulkStudentVerificationRequest;
import com.vistara.admin.dto.BulkVerificationResultResponse;
import com.vistara.admin.dto.StudentVerificationItemResponse;
import com.vistara.admin.dto.StudentVerificationListResponse;
import com.vistara.admin.dto.UpdateAlumniVerificationRequest;
import com.vistara.admin.dto.UpdateStudentVerificationRequest;
import com.vistara.profile.AlumniVerificationStatus;
import com.vistara.profile.StudentVerificationStatus;
import com.vistara.security.VistaraUserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
@Tag(name = "Admin — Verifications", description = "Student and Alumni verification queues")
public class AdminVerificationController {

    private final AdminVerificationService adminVerificationService;

    @GetMapping("/student-verifications")
    @Operation(summary = "List Student verification queue and KPI stats")
    public ResponseEntity<StudentVerificationListResponse> listStudentVerifications(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String branchCode,
            @RequestParam(required = false) StudentVerificationStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(
                adminVerificationService.listStudentVerifications(search, branchCode, status, page, size)
        );
    }

    @PatchMapping("/student-verifications/{userId}")
    @Operation(summary = "Verify or unverify a Student")
    public ResponseEntity<StudentVerificationItemResponse> updateStudentVerification(
            @AuthenticationPrincipal VistaraUserPrincipal actor,
            @PathVariable UUID userId,
            @Valid @RequestBody UpdateStudentVerificationRequest request
    ) {
        return ResponseEntity.ok(
                adminVerificationService.updateStudentVerification(actor.appUserId(), userId, request)
        );
    }

    @PostMapping("/student-verifications/bulk")
    @Operation(summary = "Bulk verify or unverify Students")
    public ResponseEntity<BulkVerificationResultResponse> bulkUpdateStudentVerifications(
            @AuthenticationPrincipal VistaraUserPrincipal actor,
            @Valid @RequestBody BulkStudentVerificationRequest request
    ) {
        return ResponseEntity.ok(
                adminVerificationService.bulkUpdateStudentVerifications(actor.appUserId(), request)
        );
    }

    @GetMapping("/alumni-verifications")
    @Operation(summary = "List Alumni verification queue and KPI stats")
    public ResponseEntity<AlumniVerificationListResponse> listAlumniVerifications(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String branchCode,
            @RequestParam(required = false) AlumniVerificationStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(
                adminVerificationService.listAlumniVerifications(search, branchCode, status, page, size)
        );
    }

    @PatchMapping("/alumni-verifications/{userId}")
    @Operation(summary = "Approve or reject an Alumni profile")
    public ResponseEntity<AlumniVerificationItemResponse> updateAlumniVerification(
            @AuthenticationPrincipal VistaraUserPrincipal actor,
            @PathVariable UUID userId,
            @Valid @RequestBody UpdateAlumniVerificationRequest request
    ) {
        return ResponseEntity.ok(
                adminVerificationService.updateAlumniVerification(actor.appUserId(), userId, request)
        );
    }
}
