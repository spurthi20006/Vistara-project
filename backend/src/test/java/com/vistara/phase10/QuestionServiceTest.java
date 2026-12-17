package com.vistara.phase10;

import com.vistara.common.exception.ForbiddenException;
import com.vistara.notification.NotificationService;
import com.vistara.question.Question;
import com.vistara.question.QuestionAnswer;
import com.vistara.question.QuestionAnswerRepository;
import com.vistara.question.QuestionRepository;
import com.vistara.question.QuestionService;
import com.vistara.question.QuestionStatus;
import com.vistara.question.QuestionTag;
import com.vistara.question.QuestionUpvote;
import com.vistara.question.QuestionUpvoteRepository;
import com.vistara.question.dto.QuestionDtos;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.time.Clock;
import java.time.Duration;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class QuestionServiceTest {
    private static final Instant NOW = Instant.parse("2025-06-01T12:00:00Z");

    @Mock private QuestionRepository questionRepository;
    @Mock private QuestionAnswerRepository answerRepository;
    @Mock private QuestionUpvoteRepository upvoteRepository;
    @Mock private AppUserRepository appUserRepository;
    @Mock private NotificationService notificationService;

    private QuestionService service;

    @BeforeEach
    void setUp() {
        service = new QuestionService(
                questionRepository,
                answerRepository,
                upvoteRepository,
                appUserRepository,
                notificationService,
                Clock.fixed(NOW, ZoneOffset.UTC)
        );
    }

    @Test
    void studentCanCreateQuestionAndAlumniCannotCreate() {
        UUID studentId = UUID.randomUUID();
        AppUser student = user(studentId, "Kabir Sharma", UserRole.STUDENT);
        when(appUserRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(questionRepository.save(any(Question.class))).thenAnswer(invocation -> {
            Question q = invocation.getArgument(0);
            q.setId(UUID.randomUUID());
            Instant createdAt = Instant.now();
            q.setCreatedAt(createdAt);
            q.setUpdatedAt(createdAt);
            return q;
        });
        when(answerRepository.findPublishedByQuestionId(any())).thenReturn(List.of());
        when(upvoteRepository.countByIdQuestionId(any())).thenReturn(0L);

        QuestionDtos.QuestionResponse created = service.createQuestion(
                studentId,
                new QuestionDtos.CreateQuestionRequest(
                        "How should I structure a backend internship project?",
                        "I have built two CRUD applications and want practical guidance.",
                        QuestionTag.INTERNSHIPS
                )
        );

        assertThat(created.authorName()).isEqualTo("Kabir Sharma");
        assertThat(created.tag()).isEqualTo(QuestionTag.INTERNSHIPS);
        assertThat(created.edited()).isFalse();

        UUID alumniId = UUID.randomUUID();
        AppUser alumni = user(alumniId, "Aarav Mehta", UserRole.ALUMNI);
        when(appUserRepository.findById(alumniId)).thenReturn(Optional.of(alumni));
        assertThatThrownBy(() -> service.createQuestion(
                alumniId,
                new QuestionDtos.CreateQuestionRequest(
                        "How should I structure a backend internship project?",
                        "I have built two CRUD applications and want practical guidance.",
                        QuestionTag.INTERNSHIPS
                )
        )).isInstanceOf(ForbiddenException.class);
    }

    @Test
    void alumniCanAnswerAndAnswerDeleteRequiresAuthorOrAdmin() {
        UUID questionId = UUID.randomUUID();
        UUID alumniId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();

        AppUser alumni = user(alumniId, "Aarav Mehta", UserRole.ALUMNI);
        AppUser student = user(studentId, "Kabir Sharma", UserRole.STUDENT);
        Question question = question(questionId, student);

        when(appUserRepository.findById(alumniId)).thenReturn(Optional.of(alumni));
        when(questionRepository.findPublishedWithAuthorById(questionId)).thenReturn(Optional.of(question));
        when(answerRepository.save(any(QuestionAnswer.class))).thenAnswer(invocation -> {
            QuestionAnswer answer = invocation.getArgument(0);
            answer.setId(UUID.randomUUID());
            answer.setCreatedAt(Instant.now());
            answer.setUpdatedAt(Instant.now());
            return answer;
        });

        QuestionDtos.AnswerDto answer = service.addAnswer(
                questionId,
                alumniId,
                new QuestionDtos.CreateAnswerRequest(
                        "Add idempotency keys and a focused database index benchmark."
                )
        );

        assertThat(answer.authorName()).isEqualTo("Aarav Mehta");
        assertThat(answer.body()).contains("idempotency");

        QuestionAnswer saved = new QuestionAnswer();
        saved.setId(answer.id());
        saved.setQuestion(question);
        saved.setAuthorUser(alumni);
        saved.setBody(answer.body());
        saved.setStatus(QuestionStatus.PUBLISHED);
        saved.setCreatedAt(Instant.now());
        saved.setUpdatedAt(Instant.now());
        when(answerRepository.findByIdAndStatus(answer.id(), QuestionStatus.PUBLISHED))
                .thenReturn(Optional.of(saved));
        when(appUserRepository.findById(studentId)).thenReturn(Optional.of(student));

        assertThatThrownBy(() -> service.deleteAnswer(questionId, answer.id(), studentId))
                .isInstanceOf(ForbiddenException.class);
        verify(answerRepository, org.mockito.Mockito.never()).save(saved);
    }

    @Test
    void answerAuthorCanDeleteOwnAnswer() {
        UUID questionId = UUID.randomUUID();
        UUID authorId = UUID.randomUUID();
        AppUser author = user(authorId, "Aarav Mehta", UserRole.ALUMNI);
        Question question = question(questionId, user(UUID.randomUUID(), "Kabir Sharma", UserRole.STUDENT));
        QuestionAnswer answer = answer(question, author);
        when(appUserRepository.findById(authorId)).thenReturn(Optional.of(author));
        when(questionRepository.findPublishedWithAuthorById(questionId)).thenReturn(Optional.of(question));
        when(answerRepository.findByIdAndStatus(answer.getId(), QuestionStatus.PUBLISHED))
                .thenReturn(Optional.of(answer));

        service.deleteAnswer(questionId, answer.getId(), authorId);

        assertThat(answer.getStatus()).isEqualTo(QuestionStatus.REMOVED);
        verify(answerRepository).save(answer);
    }

    @Test
    void adminCanDeleteAnotherUsersAnswer() {
        UUID questionId = UUID.randomUUID();
        UUID adminId = UUID.randomUUID();
        AppUser admin = user(adminId, "Vistara Admin", UserRole.ADMIN);
        Question question = question(questionId, user(UUID.randomUUID(), "Kabir Sharma", UserRole.STUDENT));
        QuestionAnswer answer = answer(question, user(UUID.randomUUID(), "Aarav Mehta", UserRole.ALUMNI));
        when(appUserRepository.findById(adminId)).thenReturn(Optional.of(admin));
        when(questionRepository.findPublishedWithAuthorById(questionId)).thenReturn(Optional.of(question));
        when(answerRepository.findByIdAndStatus(answer.getId(), QuestionStatus.PUBLISHED))
                .thenReturn(Optional.of(answer));

        service.deleteAnswer(questionId, answer.getId(), adminId);

        assertThat(answer.getStatus()).isEqualTo(QuestionStatus.REMOVED);
        verify(answerRepository).save(answer);
    }

    @Test
    void notifiesQuestionAuthorOnAnswerAndUpvoteWithDeduplicationAndSelfExclusion() {
        UUID questionId = UUID.randomUUID();
        UUID authorId = UUID.randomUUID();
        UUID responderId = UUID.randomUUID();
        AppUser author = user(authorId, "Kabir Sharma", UserRole.STUDENT);
        AppUser responder = user(responderId, "Aarav Mehta", UserRole.ALUMNI);
        Question question = question(questionId, author);

        when(appUserRepository.findById(authorId)).thenReturn(Optional.of(author));
        when(appUserRepository.findById(responderId)).thenReturn(Optional.of(responder));
        when(questionRepository.findPublishedWithAuthorById(questionId)).thenReturn(Optional.of(question));
        when(answerRepository.save(any(QuestionAnswer.class))).thenAnswer(inv -> {
            QuestionAnswer saved = inv.getArgument(0);
            saved.setId(UUID.randomUUID());
            saved.setCreatedAt(NOW);
            return saved;
        });

        // Responder answers -> notifies author
        service.addAnswer(questionId, responderId, new QuestionDtos.CreateAnswerRequest("Great question, here is how."));
        verify(notificationService).notifyUser(
                eq(authorId),
                eq("ENGAGEMENT"),
                any(),
                any(),
                eq(responderId),
                eq(null),
                eq("/questions?questionId=" + questionId)
        );

        // Self-answer -> does not notify
        service.addAnswer(questionId, authorId, new QuestionDtos.CreateAnswerRequest("Following up on my question."));
        verify(notificationService, org.mockito.Mockito.never()).notifyUser(
                eq(authorId), eq("ENGAGEMENT"), any(), any(), eq(authorId), any(), any()
        );

        // First upvote -> notifies author; re-upvote -> deduplicated
        when(upvoteRepository.existsById(new QuestionUpvote.QuestionUpvoteId(questionId, responderId))).thenReturn(false);
        when(upvoteRepository.countByIdQuestionId(questionId)).thenReturn(1L);
        when(notificationService.existsForRecipientAndActorAndTarget(
                eq(authorId), any(), eq(responderId), eq("/questions?questionId=" + questionId)
        )).thenReturn(false, true);

        service.toggleUpvote(questionId, responderId);
        service.toggleUpvote(questionId, responderId);
        verify(notificationService, org.mockito.Mockito.times(2)).notifyUser(
                eq(authorId), eq("ENGAGEMENT"), any(), any(), eq(responderId), eq(null), eq("/questions?questionId=" + questionId)
        );
    }

    @Test
    void upvoteToggleIsIdempotentAndReturnsCount() {
        UUID questionId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        AppUser student = user(studentId, "Kabir Sharma", UserRole.STUDENT);
        Question question = question(questionId, student);

        when(appUserRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(questionRepository.findPublishedWithAuthorById(questionId)).thenReturn(Optional.of(question));
        when(upvoteRepository.existsById(any(QuestionUpvote.QuestionUpvoteId.class))).thenReturn(false);
        when(upvoteRepository.countByIdQuestionId(questionId)).thenReturn(1L);

        QuestionDtos.UpvoteResponse response = service.toggleUpvote(questionId, studentId);

        assertThat(response.upvoted()).isTrue();
        assertThat(response.upvotesCount()).isEqualTo(1);
        verify(upvoteRepository).save(any(QuestionUpvote.class));
    }

    @Test
    void authorCanEditBeforeFiveMinutesWithoutResettingCreationTime() {
        UUID authorId = UUID.randomUUID();
        UUID questionId = UUID.randomUUID();
        AppUser author = user(authorId, "Kabir Sharma", UserRole.STUDENT);
        Question question = question(questionId, author);
        Instant originalCreatedAt = NOW.minus(Duration.ofMinutes(5)).plusMillis(1);
        question.setCreatedAt(originalCreatedAt);
        question.setUpdatedAt(originalCreatedAt);
        when(appUserRepository.findById(authorId)).thenReturn(Optional.of(author));
        when(questionRepository.findPublishedWithAuthorById(questionId)).thenReturn(Optional.of(question));
        when(questionRepository.save(question)).thenReturn(question);
        when(answerRepository.findPublishedByQuestionId(questionId)).thenReturn(List.of());
        when(upvoteRepository.countByIdQuestionId(questionId)).thenReturn(0L);

        QuestionDtos.QuestionResponse updated = service.updateQuestion(
                questionId,
                authorId,
                updateRequest()
        );

        assertThat(question.getCreatedAt()).isEqualTo(originalCreatedAt);
        assertThat(question.getUpdatedAt()).isEqualTo(NOW);
        assertThat(updated.edited()).isTrue();
        assertThat(updated.canEdit()).isTrue();
    }

    @Test
    void editRemainsMarkedWhenCreationAndUpdateShareTheSameClockInstant() {
        UUID authorId = UUID.randomUUID();
        UUID questionId = UUID.randomUUID();
        AppUser author = user(authorId, "Kabir Sharma", UserRole.STUDENT);
        Question question = question(questionId, author);
        question.setCreatedAt(NOW);
        question.setUpdatedAt(NOW);
        when(appUserRepository.findById(authorId)).thenReturn(Optional.of(author));
        when(questionRepository.findPublishedWithAuthorById(questionId)).thenReturn(Optional.of(question));
        when(questionRepository.save(question)).thenReturn(question);
        when(answerRepository.findPublishedByQuestionId(questionId)).thenReturn(List.of());
        when(upvoteRepository.countByIdQuestionId(questionId)).thenReturn(0L);

        QuestionDtos.QuestionResponse updated = service.updateQuestion(
                questionId,
                authorId,
                updateRequest()
        );

        assertThat(question.getCreatedAt()).isEqualTo(NOW);
        assertThat(question.getUpdatedAt()).isEqualTo(NOW.plusMillis(1));
        assertThat(updated.edited()).isTrue();
    }

    @Test
    void authorCannotEditAtOrAfterFiveMinuteBoundary() {
        UUID authorId = UUID.randomUUID();
        UUID questionId = UUID.randomUUID();
        AppUser author = user(authorId, "Kabir Sharma", UserRole.STUDENT);
        Question question = question(questionId, author);
        question.setCreatedAt(NOW.minus(Duration.ofMinutes(5)));
        when(appUserRepository.findById(authorId)).thenReturn(Optional.of(author));
        when(questionRepository.findPublishedWithAuthorById(questionId)).thenReturn(Optional.of(question));

        assertThatThrownBy(() -> service.updateQuestion(questionId, authorId, updateRequest()))
                .isInstanceOf(ForbiddenException.class);

        question.setCreatedAt(NOW.minus(Duration.ofMinutes(5)).minusNanos(1));
        assertThatThrownBy(() -> service.updateQuestion(questionId, authorId, updateRequest()))
                .isInstanceOf(ForbiddenException.class);
        verify(questionRepository, org.mockito.Mockito.never()).save(question);
    }

    @Test
    void adminCanEditAfterAuthorWindowAndQuestionIsMarkedEdited() {
        UUID adminId = UUID.randomUUID();
        UUID authorId = UUID.randomUUID();
        UUID questionId = UUID.randomUUID();
        AppUser admin = user(adminId, "Vistara Admin", UserRole.ADMIN);
        Question question = question(questionId, user(authorId, "Kabir Sharma", UserRole.STUDENT));
        question.setCreatedAt(NOW.minus(Duration.ofHours(1)));
        question.setUpdatedAt(question.getCreatedAt());
        when(appUserRepository.findById(adminId)).thenReturn(Optional.of(admin));
        when(questionRepository.findPublishedWithAuthorById(questionId)).thenReturn(Optional.of(question));
        when(questionRepository.save(question)).thenReturn(question);
        when(answerRepository.findPublishedByQuestionId(questionId)).thenReturn(List.of());
        when(upvoteRepository.countByIdQuestionId(questionId)).thenReturn(0L);

        QuestionDtos.QuestionResponse updated = service.updateQuestion(
                questionId,
                adminId,
                updateRequest()
        );

        assertThat(updated.canEdit()).isTrue();
        assertThat(updated.canDelete()).isTrue();
        assertThat(updated.edited()).isTrue();
        assertThat(question.getCreatedAt()).isEqualTo(NOW.minus(Duration.ofHours(1)));

        service.deleteQuestion(questionId, adminId);
        assertThat(question.getStatus()).isEqualTo(QuestionStatus.REMOVED);
        verify(questionRepository, org.mockito.Mockito.times(2)).save(question);
    }

    @Test
    void anotherStudentCannotEditQuestion() {
        UUID otherStudentId = UUID.randomUUID();
        UUID authorId = UUID.randomUUID();
        UUID questionId = UUID.randomUUID();
        AppUser otherStudent = user(otherStudentId, "Aarav Mehta", UserRole.STUDENT);
        Question question = question(questionId, user(authorId, "Kabir Sharma", UserRole.STUDENT));
        when(appUserRepository.findById(otherStudentId)).thenReturn(Optional.of(otherStudent));
        when(questionRepository.findPublishedWithAuthorById(questionId)).thenReturn(Optional.of(question));

        assertThatThrownBy(() -> service.updateQuestion(questionId, otherStudentId, updateRequest()))
                .isInstanceOf(ForbiddenException.class);
        verify(questionRepository, org.mockito.Mockito.never()).save(question);
    }

    @Test
    void questionUpvoteCompositeIdUsesBothFieldsForEquality() {
        UUID questionId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        QuestionUpvote.QuestionUpvoteId first =
                new QuestionUpvote.QuestionUpvoteId(questionId, userId);
        QuestionUpvote.QuestionUpvoteId same =
                new QuestionUpvote.QuestionUpvoteId(questionId, userId);
        QuestionUpvote.QuestionUpvoteId differentUser =
                new QuestionUpvote.QuestionUpvoteId(questionId, UUID.randomUUID());

        assertThat(first).isEqualTo(same);
        assertThat(first.hashCode()).isEqualTo(same.hashCode());
        assertThat(first).isNotEqualTo(differentUser);
    }

    private static QuestionDtos.UpdateQuestionRequest updateRequest() {
        return new QuestionDtos.UpdateQuestionRequest(
                "How should I plan a backend internship project?",
                "I have built two CRUD applications and want practical guidance.",
                QuestionTag.RESEARCH
        );
    }

    private static AppUser user(UUID id, String name, UserRole role) {
        AppUser user = new AppUser();
        user.setId(id);
        user.setFullName(name);
        user.setRole(role);
        user.setAccountStatus(AccountStatus.ACTIVE);
        user.setDeletedAt(null);
        return user;
    }

    private static Question question(UUID id, AppUser author) {
        Question question = new Question();
        question.setId(id);
        question.setAuthorUser(author);
        question.setTitle("How should I structure a backend internship project?");
        question.setBody("I have built two CRUD applications and want practical guidance.");
        question.setTag(QuestionTag.INTERNSHIPS);
        question.setStatus(QuestionStatus.PUBLISHED);
        question.setCreatedAt(Instant.now());
        question.setUpdatedAt(Instant.now());
        return question;
    }

    private static QuestionAnswer answer(Question question, AppUser author) {
        QuestionAnswer answer = new QuestionAnswer();
        answer.setId(UUID.randomUUID());
        answer.setQuestion(question);
        answer.setAuthorUser(author);
        answer.setBody("A useful answer with enough detail to help.");
        answer.setStatus(QuestionStatus.PUBLISHED);
        answer.setCreatedAt(NOW);
        answer.setUpdatedAt(NOW);
        return answer;
    }
}
