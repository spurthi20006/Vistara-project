package com.vistara.question;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface QuestionUpvoteRepository extends JpaRepository<QuestionUpvote, QuestionUpvote.QuestionUpvoteId> {
    long countByIdQuestionId(UUID questionId);

    boolean existsByIdQuestionIdAndIdUserId(UUID questionId, UUID userId);
}
