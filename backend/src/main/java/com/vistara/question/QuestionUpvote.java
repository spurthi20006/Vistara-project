package com.vistara.question;

import com.vistara.user.AppUser;
import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.MapsId;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "question_upvotes")
@Getter
@Setter
@NoArgsConstructor
public class QuestionUpvote {
    @EmbeddedId
    private QuestionUpvoteId id = new QuestionUpvoteId();

    @ManyToOne(fetch = FetchType.LAZY)
    @MapsId("questionId")
    @JoinColumn(name = "question_id", nullable = false)
    private Question question;

    @ManyToOne(fetch = FetchType.LAZY)
    @MapsId("userId")
    @JoinColumn(name = "user_id", nullable = false)
    private AppUser user;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
    }

    public QuestionUpvote(Question question, AppUser user) {
        this.question = question;
        this.user = user;
        this.id = new QuestionUpvoteId(question.getId(), user.getId());
    }

    @Embeddable
    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    public static class QuestionUpvoteId implements Serializable {
        @Column(name = "question_id")
        private UUID questionId;

        @Column(name = "user_id")
        private UUID userId;

        @Override
        public boolean equals(Object other) {
            if (this == other) return true;
            if (!(other instanceof QuestionUpvoteId that)) return false;
            return Objects.equals(questionId, that.questionId)
                    && Objects.equals(userId, that.userId);
        }

        @Override
        public int hashCode() {
            return Objects.hash(questionId, userId);
        }
    }
}
