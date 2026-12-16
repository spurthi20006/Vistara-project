package com.vistara.question;

import com.vistara.question.dto.QuestionDtos;
import com.vistara.security.VistaraUserPrincipal;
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
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/questions")
@RequiredArgsConstructor
@Tag(name = "Questions & Technical Discussions")
public class QuestionController {
    private final QuestionService questionService;

    @GetMapping
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')")
    public ResponseEntity<QuestionDtos.QuestionPageResponse> listQuestions(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @RequestParam(required = false) QuestionTag tag,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(questionService.listQuestions(
                principal.appUserId(), tag, search, page, size
        ));
    }

    @GetMapping("/tags")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')")
    public ResponseEntity<List<QuestionTag>> listTags() {
        return ResponseEntity.ok(questionService.listTags());
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')")
    public ResponseEntity<QuestionDtos.QuestionResponse> getQuestion(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(questionService.getQuestion(id, principal.appUserId()));
    }

    @PostMapping
    @PreAuthorize("hasRole('STUDENT')")
    @Operation(summary = "Create a question (Student accounts only)")
    public ResponseEntity<QuestionDtos.QuestionResponse> createQuestion(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody QuestionDtos.CreateQuestionRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(questionService.createQuestion(principal.appUserId(), request));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('STUDENT', 'ADMIN')")
    public ResponseEntity<QuestionDtos.QuestionResponse> updateQuestion(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody QuestionDtos.UpdateQuestionRequest request
    ) {
        return ResponseEntity.ok(questionService.updateQuestion(
                id, principal.appUserId(), request
        ));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('STUDENT', 'ADMIN')")
    public ResponseEntity<Void> deleteQuestion(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        questionService.deleteQuestion(id, principal.appUserId());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/answers")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')")
    public ResponseEntity<QuestionDtos.AnswerDto> addAnswer(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody QuestionDtos.CreateAnswerRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(questionService.addAnswer(id, principal.appUserId(), request));
    }

    @DeleteMapping("/{id}/answers/{answerId}")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')")
    public ResponseEntity<Void> deleteAnswer(
            @PathVariable UUID id,
            @PathVariable UUID answerId,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        questionService.deleteAnswer(id, answerId, principal.appUserId());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/upvote")
    @PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')")
    public ResponseEntity<QuestionDtos.UpvoteResponse> toggleUpvote(
            @PathVariable UUID id,
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(questionService.toggleUpvote(id, principal.appUserId()));
    }
}
