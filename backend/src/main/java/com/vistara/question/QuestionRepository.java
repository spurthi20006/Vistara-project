package com.vistara.question;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface QuestionRepository extends JpaRepository<Question, UUID>, JpaSpecificationExecutor<Question> {
    @Query("""
            SELECT q FROM Question q
            JOIN FETCH q.authorUser
            WHERE q.id = :id
              AND q.status = com.vistara.question.QuestionStatus.PUBLISHED
            """)
    Optional<Question> findPublishedWithAuthorById(UUID id);

    @Query("""
            SELECT DISTINCT q.tag FROM Question q
            WHERE q.status = com.vistara.question.QuestionStatus.PUBLISHED
            ORDER BY q.tag ASC
            """)
    List<QuestionTag> findPublishedTags();

    long countByStatus(QuestionStatus status);
}
