package com.vistara.notification;

import com.vistara.common.exception.BadRequestException;
import com.vistara.common.exception.ResourceNotFoundException;
import com.vistara.community.CommunityMembership;
import com.vistara.community.CommunityMembershipRepository;
import com.vistara.community.CommunityRepository;
import com.vistara.community.MemberStatus;
import com.vistara.community.MembershipApplicationStatus;
import com.vistara.connection.UserConnectionRepository;
import com.vistara.notification.dto.NotificationDto;
import com.vistara.notification.dto.NotificationListResponse;
import com.vistara.notification.dto.UnreadCountResponse;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.net.URI;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationService {

    static final int MAX_TITLE_LENGTH = 180;
    static final int MAX_TARGET_URL_LENGTH = 255;
    static final int BATCH_CHUNK_SIZE = 500;

    private static final List<Pattern> INTERNAL_TARGET_PATTERNS = List.of(
            Pattern.compile("^/$"),
            Pattern.compile("^/home/?$"),
            Pattern.compile("^/alumni/?$"),
            Pattern.compile("^/alumni/[^/]+$"),
            Pattern.compile("^/students/?$"),
            Pattern.compile("^/students/[^/]+$"),
            Pattern.compile("^/communities/?$"),
            Pattern.compile("^/communities/[^/]+$"),
            Pattern.compile("^/communities/[^/]+/manage$"),
            Pattern.compile("^/community/dashboard/?$"),
            Pattern.compile("^/projects/?$"),
            Pattern.compile("^/projects/[^/]+$"),
            Pattern.compile("^/questions/?$"),
            Pattern.compile("^/hackathons/?$"),
            Pattern.compile("^/hackathons/[^/]+$"),
            Pattern.compile("^/messages/?$"),
            Pattern.compile("^/notifications/?$"),
            Pattern.compile("^/profile/?$")
    );

    private final NotificationRepository notificationRepository;
    private final AppUserRepository appUserRepository;
    private final CommunityRepository communityRepository;
    private final UserConnectionRepository userConnectionRepository;
    private final CommunityMembershipRepository communityMembershipRepository;

    @Transactional
    public NotificationDto notifyUser(
            UUID recipientUserId,
            String notificationType,
            String title,
            String description,
            UUID actorUserId,
            UUID communityId,
            String targetUrl
    ) {
        ValidatedPayload payload = validatePayload(
                notificationType, title, description, actorUserId, communityId, targetUrl
        );

        if (recipientUserId == null) {
            log.warn("Skipping notification {}: recipientUserId is null", payload.type());
            return null;
        }
        if (actorUserId != null && actorUserId.equals(recipientUserId)) {
            log.debug("Skipping self-notification {} for user {}", payload.type(), recipientUserId);
            return null;
        }

        Optional<AppUser> recipientOpt = appUserRepository.findById(recipientUserId);
        if (recipientOpt.isEmpty()) {
            log.warn("Skipping notification {}: recipient {} not found", payload.type(), recipientUserId);
            return null;
        }

        Notification notification = buildEligibleNotification(recipientOpt.get(), payload);
        if (notification == null) {
            return null;
        }
        return NotificationDto.from(notificationRepository.save(notification));
    }

    @Transactional
    public int notifyUsersBatch(
            Collection<UUID> recipientUserIds,
            String notificationType,
            String title,
            String description,
            UUID actorUserId,
            UUID communityId,
            String targetUrl
    ) {
        ValidatedPayload payload = validatePayload(
                notificationType, title, description, actorUserId, communityId, targetUrl
        );
        if (recipientUserIds == null || recipientUserIds.isEmpty()) {
            return 0;
        }

        Set<UUID> uniqueIds = new LinkedHashSet<>();
        for (UUID recipientId : recipientUserIds) {
            if (recipientId == null) {
                continue;
            }
            if (actorUserId != null && actorUserId.equals(recipientId)) {
                continue;
            }
            uniqueIds.add(recipientId);
        }
        if (uniqueIds.isEmpty()) {
            return 0;
        }

        List<UUID> orderedIds = new ArrayList<>(uniqueIds);
        int totalSaved = 0;
        for (int start = 0; start < orderedIds.size(); start += BATCH_CHUNK_SIZE) {
            List<UUID> chunk = orderedIds.subList(start, Math.min(start + BATCH_CHUNK_SIZE, orderedIds.size()));
            Map<UUID, AppUser> usersById = appUserRepository.findAllById(chunk).stream()
                    .collect(Collectors.toMap(AppUser::getId, Function.identity(), (a, b) -> a));

            List<Notification> toSave = new ArrayList<>(chunk.size());
            for (UUID recipientId : chunk) {
                AppUser recipient = usersById.get(recipientId);
                if (recipient == null) {
                    log.warn("Skipping notification {}: recipient {} not found", payload.type(), recipientId);
                    continue;
                }
                Notification notification = buildEligibleNotification(recipient, payload);
                if (notification != null) {
                    toSave.add(notification);
                }
            }
            if (!toSave.isEmpty()) {
                totalSaved += notificationRepository.saveAll(toSave).size();
            }
        }
        return totalSaved;
    }

    @Transactional(readOnly = true)
    public boolean existsForRecipientAndActorAndTarget(
            UUID recipientUserId,
            Collection<String> notificationTypes,
            UUID actorUserId,
            String targetUrl
    ) {
        if (recipientUserId == null || notificationTypes == null || notificationTypes.isEmpty()) {
            return false;
        }
        return notificationRepository.existsByRecipientUserIdAndNotificationTypeInAndActorUserIdAndTargetUrl(
                recipientUserId,
                notificationTypes,
                actorUserId,
                targetUrl
        );
    }

    @Transactional(readOnly = true)
    public boolean existsByTypeAndTargetUrl(String notificationType, String targetUrl) {
        if (!StringUtils.hasText(notificationType) || !StringUtils.hasText(targetUrl)) {
            return false;
        }
        return notificationRepository.existsByNotificationTypeAndTargetUrl(
                NotificationType.fromValue(notificationType).name(),
                targetUrl
        );
    }

    @Transactional(readOnly = true)
    public List<UUID> findConnectedPeerIds(UUID userId) {
        if (userId == null) {
            return List.of();
        }
        return userConnectionRepository.findConnectedPeerIds(userId);
    }

    @Transactional(readOnly = true)
    public List<UUID> findActiveApprovedStudentMemberIds(UUID communityId) {
        if (communityId == null) {
            return List.of();
        }
        return communityMembershipRepository.findActiveApprovedStudentUserIdsByCommunityId(communityId);
    }

    @Transactional(readOnly = true)
    public NotificationListResponse listForUser(UUID recipientUserId, int page, int size) {
        return listForUser(recipientUserId, page, size, false, null);
    }

    @Transactional(readOnly = true)
    public NotificationListResponse listForUser(
            UUID recipientUserId,
            int page,
            int size,
            boolean unreadOnly,
            String type
    ) {
        Pageable pageable = PageRequest.of(Math.max(page, 0), size <= 0 ? 20 : Math.min(size, 100));
        boolean filterByType = StringUtils.hasText(type);
        Collection<String> notificationTypes = List.of("__NONE__");
        if (filterByType) {
            NotificationType parsed = NotificationType.fromValue(type);
            notificationTypes = List.of(parsed.name(), parsed.name().toLowerCase(Locale.ROOT));
        }

        Page<Notification> result = notificationRepository.findFilteredForRecipient(
                recipientUserId,
                unreadOnly,
                filterByType,
                notificationTypes,
                pageable
        );
        long unreadCount = notificationRepository.countByRecipientUserIdAndReadFalse(recipientUserId);

        return new NotificationListResponse(
                result.getContent().stream().map(NotificationDto::from).toList(),
                result.getNumber(),
                result.getSize(),
                result.getTotalElements(),
                result.getTotalPages(),
                unreadCount
        );
    }

    @Transactional(readOnly = true)
    public UnreadCountResponse getUnreadCount(UUID recipientUserId) {
        return new UnreadCountResponse(notificationRepository.countByRecipientUserIdAndReadFalse(recipientUserId));
    }

    @Transactional
    public NotificationDto markRead(UUID recipientUserId, UUID notificationId) {
        Notification notification = notificationRepository.findByIdAndRecipientUserId(notificationId, recipientUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Notification not found."));
        if (!notification.isRead()) {
            notification.setRead(true);
            notification.setReadAt(Instant.now());
            notification = notificationRepository.save(notification);
        }
        return NotificationDto.from(notification);
    }

    @Transactional
    public int markAllRead(UUID recipientUserId) {
        return notificationRepository.markAllReadForRecipient(recipientUserId, Instant.now());
    }

    @Transactional
    public void delete(UUID recipientUserId, UUID notificationId) {
        Notification notification = notificationRepository.findByIdAndRecipientUserId(notificationId, recipientUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Notification not found."));
        notificationRepository.delete(notification);
    }

    private ValidatedPayload validatePayload(
            String notificationType,
            String title,
            String description,
            UUID actorUserId,
            UUID communityId,
            String targetUrl
    ) {
        NotificationType type = NotificationType.fromValue(notificationType);
        String validatedTitle = validateTitle(title);
        String validatedDescription = validateDescription(description);
        String validatedTargetUrl = validateTargetUrl(targetUrl);
        validateOptionalReferences(actorUserId, communityId);
        return new ValidatedPayload(type, validatedTitle, validatedDescription, actorUserId, communityId, validatedTargetUrl);
    }

    private Notification buildEligibleNotification(AppUser recipient, ValidatedPayload payload) {
        if (!recipient.isActiveAndNotDeleted()) {
            log.debug("Skipping notification {}: recipient {} is inactive or deleted", payload.type(), recipient.getId());
            return null;
        }
        if (!payload.type().isRecipientRoleAllowed(recipient.getRole())) {
            log.debug("Skipping notification {}: recipient {} has ineligible role {}",
                    payload.type(), recipient.getId(), recipient.getRole());
            return null;
        }
        if (payload.type().isHomeFeedType()
                && !isHomeFeedRecipientEligible(payload.type(), recipient, payload.actorUserId(), payload.communityId())) {
            log.debug("Skipping Home Feed notification {} for recipient {}", payload.type(), recipient.getId());
            return null;
        }

        Notification notification = new Notification();
        notification.setRecipientUser(recipient);
        notification.setNotificationType(payload.type().name());
        notification.setTitle(payload.title());
        notification.setDescription(payload.description());
        notification.setActorUserId(payload.actorUserId());
        notification.setCommunityId(payload.communityId());
        notification.setTargetUrl(payload.targetUrl());
        notification.setRead(false);
        return notification;
    }

    private record ValidatedPayload(
            NotificationType type,
            String title,
            String description,
            UUID actorUserId,
            UUID communityId,
            String targetUrl
    ) {
    }

    private boolean isHomeFeedRecipientEligible(
            NotificationType type,
            AppUser recipient,
            UUID actorUserId,
            UUID communityId
    ) {
        return switch (type) {
            case OFFICIAL_ANNOUNCEMENT, POST_PINNED -> true;
            case FEED_POST -> actorUserId != null
                    && userConnectionRepository.areUsersConnected(actorUserId, recipient.getId());
            case COMMUNITY_POST -> {
                if (communityId == null || recipient.getRole() != UserRole.STUDENT) {
                    yield false;
                }
                Optional<CommunityMembership> membership =
                        communityMembershipRepository.findByCommunityIdAndStudentUserId(communityId, recipient.getId());
                yield membership.isPresent()
                        && membership.get().getApplicationStatus() == MembershipApplicationStatus.APPROVED
                        && membership.get().getMemberStatus() == MemberStatus.ACTIVE;
            }
            default -> true;
        };
    }

    private static String validateTitle(String title) {
        if (!StringUtils.hasText(title)) {
            throw new BadRequestException("INVALID_NOTIFICATION_TITLE", "Notification title is required.");
        }
        String trimmed = title.trim();
        if (trimmed.length() > MAX_TITLE_LENGTH) {
            throw new BadRequestException(
                    "INVALID_NOTIFICATION_TITLE",
                    "Notification title must not exceed " + MAX_TITLE_LENGTH + " characters."
            );
        }
        return trimmed;
    }

    private static String validateDescription(String description) {
        if (!StringUtils.hasText(description)) {
            throw new BadRequestException("INVALID_NOTIFICATION_DESCRIPTION", "Notification description is required.");
        }
        return description.trim();
    }

    private static String validateTargetUrl(String targetUrl) {
        if (!StringUtils.hasText(targetUrl)) {
            return null;
        }
        String trimmed = targetUrl.trim();
        if (trimmed.length() > MAX_TARGET_URL_LENGTH
                || !trimmed.startsWith("/")
                || trimmed.startsWith("//")
                || trimmed.contains("\\")
                || hasControlCharacters(trimmed)) {
            throw new BadRequestException("INVALID_NOTIFICATION_TARGET_URL", "Notification target URL must be a valid internal route.");
        }
        URI parsed;
        try {
            parsed = URI.create("https://vistara.invalid" + trimmed);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("INVALID_NOTIFICATION_TARGET_URL", "Notification target URL is malformed.");
        }
        String pathname = parsed.getPath();
        if (pathname == null || INTERNAL_TARGET_PATTERNS.stream().noneMatch(p -> p.matcher(pathname).matches())) {
            throw new BadRequestException("INVALID_NOTIFICATION_TARGET_URL", "Notification target URL is not an allowed internal route.");
        }
        return trimmed;
    }

    private static boolean hasControlCharacters(String value) {
        for (int i = 0; i < value.length(); i++) {
            if (value.charAt(i) < 0x20 || value.charAt(i) == 0x7F) {
                return true;
            }
        }
        return false;
    }

    private void validateOptionalReferences(UUID actorUserId, UUID communityId) {
        if (actorUserId != null && appUserRepository.findById(actorUserId).isEmpty()) {
            throw new BadRequestException("INVALID_NOTIFICATION_ACTOR", "Referenced notification actor does not exist.");
        }
        if (communityId != null && !communityRepository.existsById(communityId)) {
            throw new BadRequestException("INVALID_NOTIFICATION_COMMUNITY", "Referenced notification community does not exist.");
        }
    }
}
