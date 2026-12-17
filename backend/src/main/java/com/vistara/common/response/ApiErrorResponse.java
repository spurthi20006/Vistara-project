package com.vistara.common.response;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.util.Map;

/**
 * Standard error response envelope returned by {@link com.vistara.common.exception.GlobalExceptionHandler}.
 */
@JsonInclude(JsonInclude.Include.NON_EMPTY)
public record ApiErrorResponse(
        Instant timestamp,
        int status,
        String error,
        String message,
        String path,
        Map<String, String> fieldErrors,
        String reason
) {
    public static ApiErrorResponse of(int status, String error, String message, String path) {
        return new ApiErrorResponse(Instant.now(), status, error, message, path, null, null);
    }

    public static ApiErrorResponse withReason(int status, String error, String message, String path, String reason) {
        return new ApiErrorResponse(Instant.now(), status, error, message, path, null, reason);
    }

    public static ApiErrorResponse validation(String message, String path, Map<String, String> fieldErrors) {
        return new ApiErrorResponse(Instant.now(), 400, "VALIDATION_ERROR", message, path, fieldErrors, null);
    }
}
