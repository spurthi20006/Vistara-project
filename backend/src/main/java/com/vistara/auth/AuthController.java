package com.vistara.auth;

import com.vistara.auth.dto.AlumniRegisterRequest;
import com.vistara.auth.dto.StudentRegisterRequest;
import com.vistara.security.VistaraAuthenticationToken;
import com.vistara.user.dto.CurrentUserResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Public self-registration endpoints for Student and Alumni accounts.
 * Requires a valid Supabase Auth JWT proving identity ownership; Community and Admin registration are excluded.
 */
@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
@Tag(name = "Authentication & Onboarding", description = "Student and Alumni account provisioning")
public class AuthController {

    private final RegistrationService registrationService;

    @PostMapping("/register/student")
    @Operation(summary = "Register Student account", description = "Provisions a STUDENT app_user and UNVERIFIED student_profile for the authenticated Supabase user.")
    public ResponseEntity<CurrentUserResponse> registerStudent(
            VistaraAuthenticationToken authentication,
            @Valid @RequestBody StudentRegisterRequest request
    ) {
        CurrentUserResponse response = registrationService.registerStudent(authentication.getToken(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @PostMapping("/register/alumni")
    @Operation(summary = "Register Alumni account", description = "Provisions an ALUMNI app_user and PENDING alumni_profile for the authenticated Supabase user.")
    public ResponseEntity<CurrentUserResponse> registerAlumni(
            VistaraAuthenticationToken authentication,
            @Valid @RequestBody AlumniRegisterRequest request
    ) {
        CurrentUserResponse response = registrationService.registerAlumni(authentication.getToken(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }
}
