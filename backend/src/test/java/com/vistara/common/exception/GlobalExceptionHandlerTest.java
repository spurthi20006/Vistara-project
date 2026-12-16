package com.vistara.common.exception;

import com.vistara.config.CorsConfig;
import com.vistara.config.CorsProperties;
import com.vistara.security.RestAccessDeniedHandler;
import com.vistara.security.RestAuthenticationEntryPoint;
import com.vistara.security.SecurityConfig;
import com.vistara.security.SupabaseJwtAuthenticationConverter;
import com.vistara.user.AppUserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = GlobalExceptionHandlerTest.DummyController.class)
@Import({
        SecurityConfig.class,
        CorsConfig.class,
        CorsProperties.class,
        GlobalExceptionHandler.class,
        SupabaseJwtAuthenticationConverter.class,
        RestAuthenticationEntryPoint.class,
        RestAccessDeniedHandler.class,
        GlobalExceptionHandlerTest.DummyController.class
})
class GlobalExceptionHandlerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private AppUserRepository appUserRepository;

    @Test
    @WithMockUser(roles = "STUDENT")
    void returnsStandardNotFoundEnvelope() throws Exception {
        mockMvc.perform(get("/api/v1/test/not-found"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.error").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("Sample resource missing"))
                .andExpect(jsonPath("$.path").value("/api/v1/test/not-found"));
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    void returnsValidationErrorEnvelopeWithFieldErrors() throws Exception {
        mockMvc.perform(post("/api/v1/test/validate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.fieldErrors.name").value("Name is required."));
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    void returnsInternalServerErrorWithoutStackTrace() throws Exception {
        mockMvc.perform(get("/api/v1/test/boom"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.status").value(500))
                .andExpect(jsonPath("$.error").value("INTERNAL_SERVER_ERROR"))
                .andExpect(jsonPath("$.message").value("An unexpected error occurred."));
    }

    @RestController
    @RequestMapping("/api/v1/test")
    static class DummyController {

        @GetMapping("/not-found")
        public void notFound() {
            throw new ResourceNotFoundException("Sample resource missing");
        }

        @PostMapping("/validate")
        public void validate(@Valid @RequestBody SamplePayload payload) {
        }

        @GetMapping("/boom")
        public void boom() {
            throw new IllegalStateException("Sensitive internal detail");
        }
    }

    record SamplePayload(@NotBlank(message = "Name is required.") String name) {
    }
}
