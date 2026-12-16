package com.vistara.user;

import com.vistara.profile.AlumniVerificationStatus;
import com.vistara.profile.StudentVerificationStatus;
import com.vistara.profile.dto.AlumniProfileDto;
import com.vistara.profile.dto.StudentProfileDto;
import com.vistara.security.VistaraUserPrincipal;
import com.vistara.user.dto.AlumniSummaryResponse;
import com.vistara.user.dto.CurrentUserResponse;
import com.vistara.user.dto.StudentSummaryResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * Current session user and Student/Alumni directory endpoints.
 */
@RestController
@RequestMapping("/api/v1/users")
@RequiredArgsConstructor
@Tag(name = "Users & Directories", description = "Session identity and Student/Alumni directory endpoints")
public class UserController {

    private final UserQueryService userQueryService;

    @GetMapping("/me")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')")
    @Operation(summary = "Get current authenticated user", description = "Returns the authoritative Vistara user record and profile summary.")
    public ResponseEntity<CurrentUserResponse> getMe(@AuthenticationPrincipal VistaraUserPrincipal principal) {
        return ResponseEntity.ok(userQueryService.getCurrentUser(principal.appUserId()));
    }

    @GetMapping("/students")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI')")
    @Operation(summary = "Search Student directory")
    public ResponseEntity<Page<StudentSummaryResponse>> listStudents(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String branchCode,
            @RequestParam(required = false) String academicYear,
            @RequestParam(required = false) StudentVerificationStatus verificationStatus,
            @RequestParam(required = false) Boolean lookingForTeam,
            @RequestParam(required = false) String skill,
            @RequestParam(defaultValue = "true") boolean excludeSelf,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        UUID excludeUserId = (excludeSelf && principal != null) ? principal.appUserId() : null;
        return ResponseEntity.ok(userQueryService.searchStudents(
                search, branchCode, academicYear, verificationStatus, lookingForTeam, skill, excludeUserId, page, size
        ));
    }

    @GetMapping("/students/{id}")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY')")
    @Operation(summary = "Get Student profile detail")
    public ResponseEntity<StudentProfileDto> getStudentDetail(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(userQueryService.getStudentDetail(id, principal));
    }

    @GetMapping("/alumni")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI')")
    @Operation(summary = "Search Alumni directory")
    public ResponseEntity<Page<AlumniSummaryResponse>> listAlumni(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String branchCode,
            @RequestParam(required = false) Integer graduationYear,
            @RequestParam(required = false) AlumniVerificationStatus verificationStatus,
            @RequestParam(required = false) String skill,
            @RequestParam(defaultValue = "true") boolean excludeSelf,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        UUID excludeUserId = (excludeSelf && principal != null) ? principal.appUserId() : null;
        return ResponseEntity.ok(userQueryService.searchAlumni(
                search, branchCode, graduationYear, verificationStatus, skill, excludeUserId, page, size
        ));
    }

    @GetMapping("/alumni/{id}")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY')")
    @Operation(summary = "Get Alumni profile detail")
    public ResponseEntity<AlumniProfileDto> getAlumniDetail(@PathVariable UUID id) {
        return ResponseEntity.ok(userQueryService.getAlumniDetail(id));
    }
}
