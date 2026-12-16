package com.vistara.phase11;

import com.vistara.hackathon.HackathonJoinRequestRepository;
import com.vistara.hackathon.HackathonJoinRequestStatus;
import com.vistara.hackathon.HackathonTeamPostStatus;
import com.vistara.hackathon.HackathonTeamService;
import com.vistara.hackathon.HackathonTeamVisibility;
import com.vistara.hackathon.dto.HackathonTeamDtos;
import com.vistara.notification.Notification;
import com.vistara.notification.NotificationRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@ActiveProfiles("dev")
@Transactional(propagation = Propagation.NOT_SUPPORTED)
@Import({
        HackathonTeamService.class,
        com.vistara.notification.NotificationService.class,
        com.vistara.hackathon.HackathonTimeConfiguration.class
})
@EnabledIfEnvironmentVariable(
        named = "VISTARA_PHASE11_TEST_DATABASE_URL",
        matches = "jdbc:postgresql://(localhost|127\\.0\\.0\\.1|\\[::1\\])(:[0-9]+)?/[^?]+"
)
class HackathonTeamPostPostgresConcurrencyTest {

    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private HackathonTeamService teamService;
    @Autowired private HackathonJoinRequestRepository joinRequestRepository;
    @MockitoSpyBean private NotificationRepository notificationRepository;

    private final List<UUID> createdUserIds = new ArrayList<>();
    private final List<UUID> createdPostIds = new ArrayList<>();

    @DynamicPropertySource
    static void useDedicatedLocalPostgres(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> requiredEnvironment("VISTARA_PHASE11_TEST_DATABASE_URL"));
        registry.add("spring.datasource.username", () -> requiredEnvironment("VISTARA_PHASE11_TEST_DATABASE_USERNAME"));
        registry.add("spring.datasource.password", () -> requiredEnvironment("VISTARA_PHASE11_TEST_DATABASE_PASSWORD"));
    }

    @BeforeEach
    void verifyDatabaseIsLocal() {
        String url = requiredEnvironment("VISTARA_PHASE11_TEST_DATABASE_URL");
        if (!url.matches("jdbc:postgresql://(localhost|127\\.0\\.0\\.1|\\[::1\\])(:[0-9]+)?/[^?]+")) {
            throw new IllegalStateException("Phase 11 PostgreSQL tests require a dedicated loopback database.");
        }
    }

    @AfterEach
    void cleanUpTestRecords() {
        if (createdPostIds.isEmpty() && createdUserIds.isEmpty()) return;

        if (!createdPostIds.isEmpty()) {
            String postParams = placeholders(createdPostIds.size());
            jdbcTemplate.update(
                    "DELETE FROM hackathon_join_requests WHERE team_post_id IN (" + postParams + ")",
                    createdPostIds.toArray()
            );
            jdbcTemplate.update(
                    "DELETE FROM hackathon_team_posts WHERE id IN (" + postParams + ")",
                    createdPostIds.toArray()
            );
        }
        if (!createdUserIds.isEmpty()) {
            String userParams = placeholders(createdUserIds.size());
            Object[] userIds = createdUserIds.toArray();
            jdbcTemplate.update(
                    "DELETE FROM notifications WHERE recipient_user_id IN (" + userParams
                            + ") OR actor_user_id IN (" + userParams + ")",
                    concat(userIds, userIds)
            );
            jdbcTemplate.update(
                    "DELETE FROM app_users WHERE id IN (" + userParams + ")",
                    userIds
            );
        }
    }

    @Test
    void simultaneousAcceptancesCannotExceedFourAndFullTeamRejectsPendingRequests() throws Exception {
        UUID creatorId = createStudent("creator");
        UUID firstId = createStudent("first");
        UUID secondId = createStudent("second");
        UUID thirdId = createStudent("third");
        UUID fourthId = createStudent("fourth");

        HackathonTeamDtos.TeamPostResponse created = teamService.createTeamPost(
                creatorId,
                new HackathonTeamDtos.CreateTeamPostRequest(
                        "Phase 11 concurrency",
                        "A dedicated local PostgreSQL capacity test.",
                        List.of("Java", "PostgreSQL"),
                        HackathonTeamVisibility.PUBLIC,
                        7
                )
        );
        createdPostIds.add(created.id());

        UUID firstRequest = submit(created.id(), firstId);
        UUID secondRequest = submit(created.id(), secondId);
        UUID thirdRequest = submit(created.id(), thirdId);
        UUID fourthRequest = submit(created.id(), fourthId);
        teamService.reviewJoinRequest(firstRequest, creatorId, HackathonJoinRequestStatus.ACCEPTED);
        teamService.reviewJoinRequest(secondRequest, creatorId, HackathonJoinRequestStatus.ACCEPTED);

        CountDownLatch start = new CountDownLatch(1);
        ExecutorService workers = Executors.newFixedThreadPool(2);
        try {
            Future<Boolean> firstApproval = workers.submit(() -> tryAccept(thirdRequest, creatorId, start));
            Future<Boolean> secondApproval = workers.submit(() -> tryAccept(fourthRequest, creatorId, start));
            start.countDown();

            boolean acceptedOne = firstApproval.get(10, TimeUnit.SECONDS);
            boolean acceptedTwo = secondApproval.get(10, TimeUnit.SECONDS);
            assertThat(acceptedOne ^ acceptedTwo).isTrue();
        } finally {
            workers.shutdownNow();
        }

        HackathonTeamDtos.TeamPostResponse finalPost = teamService.getTeamPost(created.id(), creatorId);
        assertThat(finalPost.status()).isEqualTo(HackathonTeamPostStatus.FULL);
        assertThat(finalPost.currentMemberCount()).isEqualTo(4);
        assertThat(finalPost.currentMemberCount()).isLessThanOrEqualTo(finalPost.capacity());

        List<com.vistara.hackathon.HackathonJoinRequest> requests =
                joinRequestRepository.findAllByTeamPostIdOrderByCreatedAtAsc(created.id());
        assertThat(requests).filteredOn(request -> request.getStatus() == HackathonJoinRequestStatus.ACCEPTED)
                .hasSize(3);
        assertThat(requests).filteredOn(request -> request.getStatus() == HackathonJoinRequestStatus.REJECTED)
                .hasSize(1);
        String recipientParams = placeholders(createdUserIds.size());
        Integer notificationCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE recipient_user_id IN (" + recipientParams + ")",
                Integer.class,
                createdUserIds.toArray()
        );
        Integer fullNotifications = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE notification_type = 'HACKATHON_TEAM_FULL' AND recipient_user_id IN ("
                        + recipientParams + ")",
                Integer.class,
                createdUserIds.toArray()
        );
        assertThat(notificationCount).isGreaterThanOrEqualTo(8);
        assertThat(fullNotifications).isEqualTo(1);
    }

    @Test
    void discoveryAndDirectAccessExcludeSuspendedAndDeletedCreators() {
        UUID viewerId = createStudent("viewer");
        UUID activeCreatorId = createStudent("active-creator");
        UUID suspendedCreatorId = createStudent("suspended-creator");
        UUID deletedCreatorId = createStudent("deleted-creator");
        HackathonTeamDtos.TeamPostResponse activePost = createPublicPost(activeCreatorId, "Active creator");
        HackathonTeamDtos.TeamPostResponse suspendedPost = createPublicPost(
                suspendedCreatorId, "Suspended creator"
        );
        HackathonTeamDtos.TeamPostResponse deletedPost = createPublicPost(deletedCreatorId, "Deleted creator");

        jdbcTemplate.update(
                "UPDATE app_users SET account_status = 'SUSPENDED' WHERE id = ?",
                suspendedCreatorId
        );
        jdbcTemplate.update(
                "UPDATE app_users SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?",
                deletedCreatorId
        );

        var discoverable = teamService.listDiscoverable(viewerId, 0, 20, null, null);

        assertThat(discoverable.getContent())
                .extracting(HackathonTeamDtos.TeamPostResponse::id)
                .containsExactly(activePost.id());
        assertThat(teamService.getTeamPost(activePost.id(), viewerId).id()).isEqualTo(activePost.id());
        assertThrows(
                com.vistara.common.exception.ResourceNotFoundException.class,
                () -> teamService.getTeamPost(suspendedPost.id(), viewerId)
        );
        assertThrows(
                com.vistara.common.exception.ResourceNotFoundException.class,
                () -> teamService.getTeamPost(deletedPost.id(), viewerId)
        );
    }

    @Test
    void notificationPersistenceFailureRollsBackJoinRequest() {
        UUID creatorId = createStudent("rollback-creator");
        UUID applicantId = createStudent("rollback-applicant");
        HackathonTeamDtos.TeamPostResponse post = createPublicPost(creatorId, "Rollback test");
        doThrow(new DataIntegrityViolationException("Simulated notification persistence failure"))
                .when(notificationRepository).save(any(Notification.class));

        assertThrows(
                DataIntegrityViolationException.class,
                () -> submit(post.id(), applicantId)
        );

        assertThat(joinRequestRepository.findAllByTeamPostIdOrderByCreatedAtAsc(post.id())).isEmpty();
        Integer notificationCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE recipient_user_id = ?",
                Integer.class,
                creatorId
        );
        assertThat(notificationCount).isZero();
    }

    private HackathonTeamDtos.TeamPostResponse createPublicPost(UUID creatorId, String label) {
        HackathonTeamDtos.TeamPostResponse post = teamService.createTeamPost(
                creatorId,
                new HackathonTeamDtos.CreateTeamPostRequest(
                        label + " hackathon",
                        "A dedicated PostgreSQL regression test description.",
                        List.of("Java"),
                        HackathonTeamVisibility.PUBLIC,
                        7
                )
        );
        createdPostIds.add(post.id());
        return post;
    }

    private boolean tryAccept(UUID requestId, UUID creatorId, CountDownLatch start) throws Exception {
        if (!start.await(5, TimeUnit.SECONDS)) {
            throw new IllegalStateException("Concurrent approval barrier timed out.");
        }
        try {
            teamService.reviewJoinRequest(requestId, creatorId, HackathonJoinRequestStatus.ACCEPTED);
            return true;
        } catch (com.vistara.common.exception.ConflictException expected) {
            return false;
        }
    }

    private UUID submit(UUID postId, UUID applicantId) {
        return teamService.submitJoinRequest(
                postId,
                applicantId,
                new HackathonTeamDtos.CreateJoinRequest("I can contribute to the project.")
        ).id();
    }

    private UUID createStudent(String tag) {
        UUID userId = UUID.randomUUID();
        createdUserIds.add(userId);
        jdbcTemplate.update(
                """
                INSERT INTO app_users (id, supabase_user_id, email, full_name, role, account_status)
                VALUES (?, ?, ?, ?, ?, 'ACTIVE')
                """,
                userId,
                UUID.randomUUID(),
                tag + "-" + userId + "@phase11.local",
                "Phase 11 " + tag,
                UserRole.STUDENT.name()
        );
        return userId;
    }

    private static String placeholders(int count) {
        return String.join(",", java.util.Collections.nCopies(count, "?"));
    }

    private static Object[] concat(Object[] first, Object[] second) {
        Object[] joined = new Object[first.length + second.length];
        System.arraycopy(first, 0, joined, 0, first.length);
        System.arraycopy(second, 0, joined, first.length, second.length);
        return joined;
    }

    private static String requiredEnvironment(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) {
            throw new IllegalStateException("Missing dedicated PostgreSQL test configuration: " + name);
        }
        return value;
    }
}
