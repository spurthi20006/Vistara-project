package com.vistara.question.dto;

import com.vistara.question.QuestionTag;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

public final class QuestionDtos {
    private QuestionDtos() {
    }

    public record CreateQuestionRequest(
            @NotBlank(message = "Question title is required.")
            @Size(min = 10, max = 200, message = "Enter a question title between 10 and 200 characters.")
            String title,
            @NotBlank(message = "Question details are required.")
            @Size(min = 20, max = 10000, message = "Provide at least 20 characters of question context.")
            String body,
            @NotNull(message = "Question topic is required.")
            QuestionTag tag
    ) {
    }

    public record UpdateQuestionRequest(
            @NotBlank(message = "Question title is required.")
            @Size(min = 10, max = 200, message = "Enter a question title between 10 and 200 characters.")
            String title,
            @NotBlank(message = "Question details are required.")
            @Size(min = 20, max = 10000, message = "Provide at least 20 characters of question context.")
            String body,
            @NotNull(message = "Question topic is required.")
            QuestionTag tag
    ) {
    }

    public record CreateAnswerRequest(
            @NotBlank(message = "Answer body is required.")
            @Size(min = 10, max = 5000, message = "Write an answer between 10 and 5000 characters.")
            String body
    ) {
    }

    public record AnswerDto(
            UUID id,
            UUID authorUserId,
            String authorName,
            String authorRoleLabel,
            String authorAvatarUrl,
            String body,
            Instant createdAt,
            Instant updatedAt,
            boolean canDelete
    ) {
    }

    public record QuestionResponse(
            UUID id,
            UUID authorUserId,
            String authorName,
            String authorRoleLabel,
            String authorAvatarUrl,
            String title,
            String body,
            QuestionTag tag,
            long upvotesCount,
            boolean upvotedByViewer,
            java.util.List<AnswerDto> answers,
            boolean canEdit,
            boolean canDelete,
            Instant createdAt,
            Instant updatedAt,
            boolean edited
    ) {
    }

    public record QuestionPageResponse(
            java.util.List<QuestionResponse> content,
            int page,
            int size,
            long totalElements,
            int totalPages
    ) {
    }

    public record UpvoteResponse(
            UUID questionId,
            boolean upvoted,
            long upvotesCount
    ) {
    }
}
