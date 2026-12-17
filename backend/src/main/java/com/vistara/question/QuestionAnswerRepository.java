package com.vistara.question;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface QuestionAnswerRepository extends JpaRepository<QuestionAnswer, UUID> {
    @Query("""
            SELECT a FROM QuestionAnswer a
            JOIN FETCH a.authorUser
            WHERE a.question.id = :questionId
              AND a.status = com.vistara.question.QuestionStatus.PUBLISHED
            ORDER BY a.createdAt ASC
            """)
    List<QuestionAnswer> findPublishedByQuestionId(UUID questionId);

    Optional<QuestionAnswer> findByIdAndStatus(UUID id, QuestionStatus status);

    long countByStatus(QuestionStatus status);
}
