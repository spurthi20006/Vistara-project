package com.vistara.profile;

import com.vistara.profile.dto.AlumniProfileDto;
import com.vistara.profile.dto.CreateCertificateRequest;
import com.vistara.profile.dto.CreateExperienceRequest;
import com.vistara.profile.dto.ResumeSharingResponse;
import com.vistara.profile.dto.StudentCertificateDto;
import com.vistara.profile.dto.StudentExperienceDto;
import com.vistara.profile.dto.StudentProfileDto;
import com.vistara.profile.dto.UpdateAlumniProfileRequest;
import com.vistara.profile.dto.UpdateResumeSharingRequest;
import com.vistara.profile.dto.UpdateStudentProfileRequest;
import com.vistara.security.VistaraUserPrincipal;
import com.vistara.storage.dto.StorageDtos;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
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
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/profiles")
@RequiredArgsConstructor
@Tag(name = "Profiles", description = "Self-service Student and Alumni profile endpoints")
public class ProfileController {

    private final ProfileService profileService;

    @PostMapping(value = "/me/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')")
    @Operation(summary = "Upload or replace current user's profile avatar")
    public ResponseEntity<Map<String, String>> uploadMyAvatar(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestPart("file") MultipartFile file
    ) {
        return ResponseEntity.ok(profileService.uploadAvatar(principal, file));
    }

    @PutMapping("/student/me")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Update own Student profile")
    public ResponseEntity<StudentProfileDto> updateMyStudentProfile(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody UpdateStudentProfileRequest request
    ) {
        return ResponseEntity.ok(profileService.updateStudentProfile(principal.appUserId(), request));
    }

    @PostMapping(value = "/student/me/resume", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Upload or replace Student resume PDF")
    public ResponseEntity<StudentProfileDto> uploadMyResume(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestPart("file") MultipartFile file
    ) {
        return ResponseEntity.ok(profileService.uploadStudentResume(principal, file));
    }

    @GetMapping("/student/{userId}/resume/download")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')")
    @Operation(summary = "Get short-lived signed download URL for Student resume (owner or Admin only)")
    public ResponseEntity<StorageDtos.SignedUrlResponse> downloadStudentResume(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID userId
    ) {
        return ResponseEntity.ok(profileService.getStudentResumeDownloadUrl(principal, userId));
    }

    @DeleteMapping("/student/me/resume")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Delete Student resume PDF")
    public ResponseEntity<StudentProfileDto> deleteMyResume(
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(profileService.deleteStudentResume(principal.appUserId()));
    }

    @PatchMapping("/student/me/resume-sharing")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Update Student preference to share resume with verified Alumni")
    public ResponseEntity<ResumeSharingResponse> updateMyResumeSharing(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody UpdateResumeSharingRequest request
    ) {
        return ResponseEntity.ok(
                profileService.updateResumeSharing(principal.appUserId(), Boolean.TRUE.equals(request.allowAlumniAccess()))
        );
    }

    @PostMapping("/student/me/certificates")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Add Student certificate")
    public ResponseEntity<StudentCertificateDto> addCertificate(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody CreateCertificateRequest request
    ) {
        StudentCertificateDto created = profileService.addCertificate(principal, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping("/student/{userId}/certificates/{certId}/download")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')")
    @Operation(summary = "Get short-lived signed download URL for Student certificate file (owner or Admin only)")
    public ResponseEntity<StorageDtos.SignedUrlResponse> downloadCertificate(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID userId,
            @PathVariable UUID certId
    ) {
        return ResponseEntity.ok(profileService.getCertificateDownloadUrl(principal, userId, certId));
    }

    @DeleteMapping("/student/me/certificates/{certId}")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Delete Student certificate")
    public ResponseEntity<Void> deleteCertificate(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID certId
    ) {
        profileService.deleteCertificate(principal.appUserId(), certId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/student/me/experiences")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Add Student experience")
    public ResponseEntity<StudentExperienceDto> addExperience(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody CreateExperienceRequest request
    ) {
        StudentExperienceDto created = profileService.addExperience(principal.appUserId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @DeleteMapping("/student/me/experiences/{expId}")
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Delete Student experience")
    public ResponseEntity<Void> deleteExperience(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID expId
    ) {
        profileService.deleteExperience(principal.appUserId(), expId);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/alumni/me")
    @PreAuthorize("hasRole('ALUMNI')")
    @Operation(summary = "Update own Alumni profile")
    public ResponseEntity<AlumniProfileDto> updateMyAlumniProfile(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody UpdateAlumniProfileRequest request
    ) {
        return ResponseEntity.ok(profileService.updateAlumniProfile(principal.appUserId(), request));
    }
}
