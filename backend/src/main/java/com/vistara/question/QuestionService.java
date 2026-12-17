package com.vistara.question;

import com.vistara.common.exception.ForbiddenException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.notification.NotificationService;
import com.vistara.notification.NotificationType;
import com.vistara.question.dto.QuestionDtos;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class QuestionService {
    private final QuestionRepository questionRepository;
    private final QuestionAnswerRepository answerRepository;
    private final QuestionUpvoteRepository upvoteRepository;
    private final AppUserRepository appUserRepository;
    private final NotificationService notificationService;
    private final Clock questionClock;

    static final Duration AUTHOR_EDIT_WINDOW = Duration.ofMinutes(5);

    @Transactional(readOnly = true)
    public QuestionDtos.QuestionPageResponse listQuestions(
            UUID viewerUserId,
            QuestionTag tag,
            String search,
            int page,
            int size
    ) {
        Pageable pageable = PageRequest.of(
                Math.max(page, 0),
                size <= 0 ? 20 : Math.min(size, 100),
                Sort.by(Sort.Direction.DESC, "createdAt")
        );

        Specification<Question> spec = (root, query, cb) -> {
            if (query != null && query.getResultType() != Long.class && query.getResultType() != long.class) {
                root.fetch("authorUser");
            }
            List<Predicate> predicates = new ArrayList<>();
            predicates.add(cb.equal(root.get("status"), QuestionStatus.PUBLISHED));
            if (tag != null) {
                predicates.add(cb.equal(root.get("tag"), tag));
            }
            if (StringUtils.hasText(search)) {
                String pattern = "%" + search.trim().toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("title")), pattern),
                        cb.like(cb.lower(root.get("body")), pattern)
                ));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Page<Question> questionPage = questionRepository.findAll(spec, pageable);
        List<QuestionDtos.QuestionResponse> content = questionPage.getContent().stream()
                .map(q -> toResponse(q, viewerUserId))
                .toList();
        return new QuestionDtos.QuestionPageResponse(
                content,
                questionPage.getNumber(),
                questionPage.getSize(),
                questionPage.getTotalElements(),
                questionPage.getTotalPages()
        );
    }

    @Transactional(readOnly = true)
    public QuestionDtos.QuestionResponse getQuestion(UUID id, UUID viewerUserId) {
        Question question = questionRepository.findPublishedWithAuthorById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Question not found."));
        return toResponse(question, viewerUserId);
    }

    @Transactional(readOnly = true)
    public List<QuestionTag> listTags() {
        return questionRepository.findPublishedTags();
    }

    @Transactional
    public QuestionDtos.QuestionResponse createQuestion(UUID actorUserId, QuestionDtos.CreateQuestionRequest req) {
        AppUser actor = requireEligibleActor(actorUserId);
        if (actor.getRole() != UserRole.STUDENT) {
            throw new ForbiddenException("Only Student accounts can create questions.");
        }

        Question question = new Question();
        question.setAuthorUser(actor);
        question.setTitle(req.title().trim());
        question.setBody(req.body().trim());
        question.setTag(req.tag());
        question.setStatus(QuestionStatus.PUBLISHED);
        Question saved = questionRepository.save(question);
        return toResponse(saved, actorUserId);
    }

    @Transactional
    public QuestionDtos.QuestionResponse updateQuestion(
            UUID questionId,
            UUID actorUserId,
            QuestionDtos.UpdateQuestionRequest req
    ) {
        AppUser actor = requireEligibleActor(actorUserId);
        Question question = requirePublishedQuestion(questionId);
        if (!canModerate(actor, question.getAuthorUser().getId())) {
            throw new ForbiddenException("Only the question author or an Admin can edit this question.");
        }
        if (actor.getRole() != UserRole.ADMIN && !isWithinAuthorEditWindow(question)) {
            throw new ForbiddenException("Questions can only be edited by their author within five minutes of creation.");
        }

        question.setTitle(req.title().trim());
        question.setBody(req.body().trim());
        question.setTag(req.tag());
        Instant editedAtFloor = question.getCreatedAt().plusMillis(1);
        Instant editedAt = questionClock.instant();
        question.setUpdatedAt(editedAt.isAfter(editedAtFloor) ? editedAt : editedAtFloor);
        return toResponse(questionRepository.save(question), actorUserId);
    }

    @Transactional
    public void deleteQuestion(UUID questionId, UUID actorUserId) {
        AppUser actor = requireEligibleActor(actorUserId);
        Question question = requirePublishedQuestion(questionId);
        if (!canModerate(actor, question.getAuthorUser().getId())) {
            throw new ForbiddenException("Only the question author or an Admin can delete this question.");
        }
        question.setStatus(QuestionStatus.REMOVED);
        questionRepository.save(question);
    }

    @Transactional
    public QuestionDtos.AnswerDto addAnswer(
            UUID questionId,
            UUID actorUserId,
            QuestionDtos.CreateAnswerRequest req
    ) {
        AppUser actor = requireEligibleActor(actorUserId);
        requirePublishedQuestion(questionId);

        Question question = questionRepository.findPublishedWithAuthorById(questionId)
                .orElseThrow(() -> new ResourceNotFoundException("Question not found."));
        QuestionAnswer answer = new QuestionAnswer();
        answer.setQuestion(question);
        answer.setAuthorUser(actor);
        answer.setBody(req.body().trim());
        answer.setStatus(QuestionStatus.PUBLISHED);
        QuestionAnswer saved = answerRepository.save(answer);
        UUID authorId = question.getAuthorUser().getId();
        if (!authorId.equals(actorUserId)) {
            notificationService.notifyUser(
                    authorId,
                    NotificationType.ENGAGEMENT.name(),
                    truncateTitle("New answer on \"" + question.getTitle() + "\""),
                    actor.getFullName() + " answered your question.",
                    actorUserId,
                    null,
                    "/questions?questionId=" + question.getId()
            );
        }
        return toAnswerDto(saved, actorUserId);
    }

    @Transactional
    public void deleteAnswer(UUID questionId, UUID answerId, UUID actorUserId) {
        AppUser actor = requireEligibleActor(actorUserId);
        requirePublishedQuestion(questionId);
        QuestionAnswer answer = answerRepository.findByIdAndStatus(answerId, QuestionStatus.PUBLISHED)
                .orElseThrow(() -> new ResourceNotFoundException("Answer not found."));
        if (!answer.getQuestion().getId().equals(questionId)) {
            throw new ResourceNotFoundException("Answer not found.");
        }
        if (!canModerate(actor, answer.getAuthorUser().getId())) {
            throw new ForbiddenException("Only the answer author or an Admin can delete this answer.");
        }
        answer.setStatus(QuestionStatus.REMOVED);
        answerRepository.save(answer);
    }

    @Transactional
    public QuestionDtos.UpvoteResponse toggleUpvote(UUID questionId, UUID actorUserId) {
        AppUser actor = requireEligibleActor(actorUserId);
        Question question = requirePublishedQuestion(questionId);
        QuestionUpvote.QuestionUpvoteId id =
                new QuestionUpvote.QuestionUpvoteId(questionId, actorUserId);

        boolean upvoted;
        if (upvoteRepository.existsById(id)) {
            upvoteRepository.deleteById(id);
            upvoted = false;
        } else {
            upvoteRepository.save(new QuestionUpvote(question, actor));
            upvoted = true;
            UUID authorId = question.getAuthorUser().getId();
            String targetUrl = "/questions?questionId=" + question.getId();
            if (!authorId.equals(actorUserId)
                    && !notificationService.existsForRecipientAndActorAndTarget(
                            authorId, List.of(NotificationType.ENGAGEMENT.name()), actorUserId, targetUrl)) {
                notificationService.notifyUser(
                        authorId,
                        NotificationType.ENGAGEMENT.name(),
                        truncateTitle("New upvote on \"" + question.getTitle() + "\""),
                        actor.getFullName() + " upvoted your question.",
                        actorUserId,
                        null,
                        targetUrl
                );
            }
        }
        long count = upvoteRepository.countByIdQuestionId(questionId);
        return new QuestionDtos.UpvoteResponse(questionId, upvoted, count);
    }

    private static String truncateTitle(String value) {
        if (value == null || value.length() <= 180) {
            return value;
        }
        return value.substring(0, 177) + "...";
    }

    private QuestionDtos.QuestionResponse toResponse(Question question, UUID viewerUserId) {
        List<QuestionDtos.AnswerDto> answers = answerRepository.findPublishedByQuestionId(question.getId()).stream()
                .map(answer -> toAnswerDto(answer, viewerUserId))
                .toList();
        long upvotes = upvoteRepository.countByIdQuestionId(question.getId());
        boolean upvoted = viewerUserId != null
                && upvoteRepository.existsByIdQuestionIdAndIdUserId(question.getId(), viewerUserId);
        AppUser author = question.getAuthorUser();
        AppUser viewer = viewerUserId == null ? null : appUserRepository.findById(viewerUserId).orElse(null);
        boolean canModerate = viewer != null && canModerate(viewer, author.getId());
        boolean canEdit = viewer != null && (
                viewer.getRole() == UserRole.ADMIN
                        || (canModerate && isWithinAuthorEditWindow(question))
        );
        boolean edited = question.getUpdatedAt() != null
                && question.getCreatedAt() != null
                && question.getUpdatedAt().isAfter(question.getCreatedAt());

        return new QuestionDtos.QuestionResponse(
                question.getId(),
                author.getId(),
                author.getFullName(),
                roleLabel(author.getRole()),
                author.getAvatarUrl(),
                question.getTitle(),
                question.getBody(),
                question.getTag(),
                upvotes,
                upvoted,
                answers,
                canEdit,
                canModerate,
                question.getCreatedAt(),
                question.getUpdatedAt(),
                edited
        );
    }

    private QuestionDtos.AnswerDto toAnswerDto(QuestionAnswer answer, UUID viewerUserId) {
        AppUser author = answer.getAuthorUser();
        AppUser viewer = viewerUserId == null ? null : appUserRepository.findById(viewerUserId).orElse(null);
        boolean canDelete = viewer != null && canModerate(viewer, author.getId());
        return new QuestionDtos.AnswerDto(
                answer.getId(),
                author.getId(),
                author.getFullName(),
                roleLabel(author.getRole()),
                author.getAvatarUrl(),
                answer.getBody(),
                answer.getCreatedAt(),
                answer.getUpdatedAt(),
                canDelete
        );
    }

    private AppUser requireEligibleActor(UUID userId) {
        AppUser user = appUserRepository.findById(userId)
                .filter(AppUser::isActiveAndNotDeleted)
                .orElseThrow(() -> new ResourceNotFoundException("User account not found."));
        if (!List.of(UserRole.STUDENT, UserRole.ALUMNI, UserRole.COMMUNITY, UserRole.ADMIN)
                .contains(user.getRole())) {
            throw new ForbiddenException("Your account cannot access questions.");
        }
        return user;
    }

    private Question requirePublishedQuestion(UUID questionId) {
        return questionRepository.findPublishedWithAuthorById(questionId)
                .orElseThrow(() -> new ResourceNotFoundException("Question not found."));
    }

    private boolean canModerate(AppUser actor, UUID authorId) {
        return actor.getRole() == UserRole.ADMIN || actor.getId().equals(authorId);
    }

    private boolean isWithinAuthorEditWindow(Question question) {
        Instant createdAt = question.getCreatedAt();
        return createdAt != null && questionClock.instant().isBefore(createdAt.plus(AUTHOR_EDIT_WINDOW));
    }

    private static String roleLabel(UserRole role) {
        return role == UserRole.ADMIN ? "Official Administration" : role.name();
    }
}
