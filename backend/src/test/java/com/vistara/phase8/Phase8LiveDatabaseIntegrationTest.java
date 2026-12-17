package com.vistara.phase8;

import com.vistara.connection.ConnectionService;
import com.vistara.connection.ConnectionStatus;
import com.vistara.connection.UserConnectionRepository;
import com.vistara.meta.Branch;
import com.vistara.meta.BranchRepository;
import com.vistara.notification.Notification;
import com.vistara.notification.NotificationRepository;
import com.vistara.profile.AlumniProfile;
import com.vistara.profile.AlumniProfileRepository;
import com.vistara.profile.AlumniVerificationStatus;
import com.vistara.profile.StudentProfile;
import com.vistara.profile.StudentProfileRepository;
import com.vistara.profile.StudentVerificationStatus;
import com.vistara.profile.TeammateVisibility;
import com.vistara.user.AccountStatus;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import com.vistara.user.UserRole;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.support.TransactionTemplate;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("phase12-test")
@EnabledIfEnvironmentVariable(named = "SPRING_DATASOURCE_URL", matches = ".+")
class Phase8LiveDatabaseIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private TransactionTemplate transactionTemplate;
    @Autowired private AppUserRepository appUserRepository;
    @Autowired private BranchRepository branchRepository;
    @Autowired private StudentProfileRepository studentProfileRepository;
    @Autowired private AlumniProfileRepository alumniProfileRepository;
    @Autowired private UserConnectionRepository userConnectionRepository;
    @Autowired private NotificationRepository notificationRepository;
    @Autowired private ConnectionService connectionService;

    @MockitoBean private JwtDecoder jwtDecoder;

    private final List<UUID> createdUserIds = new ArrayList<>();
    private String testTag;

    @BeforeEach
    void initTag() {
        testTag = "p8-" + UUID.randomUUID().toString().substring(0, 8);
    }

    @AfterEach
    void cleanUpCreatedTestData() {
        if (createdUserIds.isEmpty()) {
            return;
        }
        String inPlaceholders = String.join(",", createdUserIds.stream().map(id -> "?").toList());
        Object[] ids = createdUserIds.toArray();
        Object[] doubleIds = new Object[ids.length * 2];
        System.arraycopy(ids, 0, doubleIds, 0, ids.length);
        System.arraycopy(ids, 0, doubleIds, ids.length, ids.length);

        jdbcTemplate.update(
                "DELETE FROM notifications WHERE recipient_user_id IN (" + inPlaceholders + ") OR actor_user_id IN (" + inPlaceholders + ")",
                doubleIds
        );
        jdbcTemplate.update(
                "DELETE FROM user_connections WHERE requester_user_id IN (" + inPlaceholders + ") OR recipient_user_id IN (" + inPlaceholders + ")",
                doubleIds
        );
        jdbcTemplate.update("DELETE FROM student_profiles WHERE user_id IN (" + inPlaceholders + ")", ids);
        jdbcTemplate.update("DELETE FROM alumni_profiles WHERE user_id IN (" + inPlaceholders + ")", ids);
        jdbcTemplate.update("DELETE FROM app_users WHERE id IN (" + inPlaceholders + ")", ids);
        createdUserIds.clear();
    }

    @Test
    void verifyFlywayV7SchemaConstraintsAndIndexesOnLivePostgres() {
        List<Map<String, Object>> history = jdbcTemplate.queryForList(
                "SELECT version, description, success FROM flyway_schema_history ORDER BY installed_rank"
        );
        assertThat(history).isNotEmpty();
        assertThat(history).anySatisfy(row -> {
            assertThat(row.get("version")).isEqualTo("7");
            assertThat(row.get("success")).isEqualTo(true);
        });
        assertThat(history).allSatisfy(row -> assertThat(row.get("success")).isEqualTo(true));

        Integer tableCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'user_connections'",
                Integer.class
        );
        assertThat(tableCount).isEqualTo(1);

        List<String> constraints = jdbcTemplate.queryForList(
                "SELECT conname FROM pg_constraint WHERE conrelid = 'public.user_connections'::regclass",
                String.class
        );
        assertThat(constraints).contains("chk_user_connections_distinct");

        List<String> indexes = jdbcTemplate.queryForList(
                """
                SELECT indexname FROM pg_indexes
                WHERE schemaname = 'public'
                  AND tablename IN ('user_connections', 'student_profiles', 'alumni_profiles')
                """,
                String.class
        );
        assertThat(indexes).contains(
                "uq_user_connections_unordered_pair",
                "idx_user_connections_requester_status",
                "idx_user_connections_recipient_status",
                "idx_student_profiles_skills_gin",
                "idx_student_profiles_interests_gin",
                "idx_student_profiles_looking_for_team",
                "idx_alumni_profiles_skills_gin",
                "idx_alumni_profiles_mentorship_topics_gin",
                "idx_alumni_profiles_graduation_year"
        );

        // Verify database-level constraints directly
        AppUser userA = createStudent("Constraint User A", "CS&E", "3rd Year B.E", List.of("Java"), List.of("AI"), "bio a", true, TeammateVisibility.PUBLIC, List.of());
        AppUser userB = createStudent("Constraint User B", "EC&E", "2nd Year B.E", List.of("VLSI"), List.of("IoT"), "bio b", false, TeammateVisibility.PUBLIC, List.of());

        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO user_connections (requester_user_id, recipient_user_id, status) VALUES (?, ?, 'PENDING')",
                userA.getId(), userA.getId()
        )).isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO user_connections (requester_user_id, recipient_user_id, status) VALUES (?, ?, 'INVALID')",
                userA.getId(), userB.getId()
        )).isInstanceOf(DataIntegrityViolationException.class);

        jdbcTemplate.update(
                "INSERT INTO user_connections (requester_user_id, recipient_user_id, status) VALUES (?, ?, 'PENDING')",
                userA.getId(), userB.getId()
        );
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO user_connections (requester_user_id, recipient_user_id, status) VALUES (?, ?, 'PENDING')",
                userB.getId(), userA.getId()
        )).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void fullConnectionLifecycleNotificationsVisibilityAndRoleSecurityAgainstLivePostgres() throws Exception {
        AppUser studentA = createStudent(
                "Aarav " + testTag, "CS&E", "4th Year B.E",
                List.of("Spring Boot", "PostgreSQL"), List.of("Distributed Systems"),
                "Building scalable microservices " + testTag, true, TeammateVisibility.CONNECTIONS, List.of("CS&E")
        );
        AppUser studentB = createStudent(
                "Bhavna " + testTag, "EC&E", "3rd Year B.E",
                List.of("Embedded C", "RTOS"), List.of("Robotics"),
                "Hardware and firmware specialist " + testTag, true, TeammateVisibility.DEPARTMENT, List.of("EC&E")
        );
        AppUser studentEcePeer = createStudent(
                "Chetan " + testTag, "EC&E", "2nd Year B.E",
                List.of("Verilog", "FPGA"), List.of("Chip Design"),
                "Digital systems student " + testTag, false, TeammateVisibility.PUBLIC, List.of()
        );
        AppUser studentC = createStudent(
                "Divya " + testTag, "IS&E", "3rd Year B.E",
                List.of("React", "TypeScript"), List.of("UI/UX"),
                "Frontend builder " + testTag, true, TeammateVisibility.PUBLIC, List.of()
        );
        AppUser suspendedStudent = createUser("Suspended " + testTag, UserRole.STUDENT, AccountStatus.SUSPENDED);
        createStudentProfileOnly(suspendedStudent, "CS&E", "1st Year B.E", List.of("Python"), List.of("ML"), "Suspended bio", false, TeammateVisibility.PUBLIC, List.of());

        AppUser alumniA = createAlumni(
                "Ananya " + testTag, "CS&E", 2020, "CloudScale", "Staff Engineer", "Bengaluru",
                List.of("Kubernetes", "Go"), List.of("System Design", "Career Mentorship"),
                "Distributed cloud architect " + testTag
        );
        AppUser alumniB = createAlumni(
                "Rohan " + testTag, "Mechanical", 2019, "AutoDrive", "Robotics Lead", "Pune",
                List.of("ROS2", "C++"), List.of("Autonomous Vehicles"),
                "Mechanical & robotics mentor " + testTag
        );
        AppUser communityUser = createUser("Community " + testTag, UserRole.COMMUNITY, AccountStatus.ACTIVE);
        AppUser adminUser = createUser("Admin " + testTag, UserRole.ADMIN, AccountStatus.ACTIVE);

        String tokStudentA = tokenFor(studentA);
        String tokStudentB = tokenFor(studentB);
        String tokStudentEce = tokenFor(studentEcePeer);
        String tokStudentC = tokenFor(studentC);
        String tokSuspended = tokenFor(suspendedStudent);
        String tokAlumniA = tokenFor(alumniA);
        String tokCommunity = tokenFor(communityUser);
        String tokAdmin = tokenFor(adminUser);

        // 1. Auth & role checks
        mockMvc.perform(get("/api/v1/connections")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/connections").header("Authorization", "Bearer " + tokAdmin)).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/connections").header("Authorization", "Bearer " + tokCommunity)).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/connections").header("Authorization", "Bearer " + tokSuspended)).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/v1/connections/requests/" + studentB.getId()).header("Authorization", "Bearer " + tokAdmin)).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/v1/connections/requests/" + studentB.getId()).header("Authorization", "Bearer " + tokCommunity)).andExpect(status().isForbidden());

        // Self / suspended / non-peer targets rejected
        mockMvc.perform(post("/api/v1/connections/requests/" + studentA.getId()).header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/v1/connections/requests/" + suspendedStudent.getId()).header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/v1/connections/requests/" + adminUser.getId()).header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/v1/connections/requests/" + communityUser.getId()).header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isBadRequest());

        // 2. Profile visibility BEFORE connection: studentA (CONNECTIONS) hidden from studentB
        mockMvc.perform(get("/api/v1/users/students/" + studentA.getId())
                        .header("Authorization", "Bearer " + tokStudentB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lookingForTeam").value(false))
                .andExpect(jsonPath("$.preferredTrack").doesNotExist())
                .andExpect(jsonPath("$.teammateNote").doesNotExist());

        // Owner can see own teammate details
        mockMvc.perform(get("/api/v1/users/students/" + studentA.getId())
                        .header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lookingForTeam").value(true))
                .andExpect(jsonPath("$.preferredTrack").value("AI Track"));

        // DEPARTMENT visibility: studentB (EC&E) hidden from studentA (CS&E) and alumniA, visible to studentEcePeer (EC&E)
        mockMvc.perform(get("/api/v1/users/students/" + studentB.getId())
                        .header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lookingForTeam").value(false));
        mockMvc.perform(get("/api/v1/users/students/" + studentB.getId())
                        .header("Authorization", "Bearer " + tokAlumniA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lookingForTeam").value(false));
        mockMvc.perform(get("/api/v1/users/students/" + studentB.getId())
                        .header("Authorization", "Bearer " + tokStudentEce))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lookingForTeam").value(true));

        // PUBLIC visibility: studentC visible to studentA
        mockMvc.perform(get("/api/v1/users/students/" + studentC.getId())
                        .header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lookingForTeam").value(true));

        // 3. Send connection request studentA -> studentB
        MvcResult reqRes = mockMvc.perform(post("/api/v1/connections/requests/" + studentB.getId())
                        .header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.viewerState").value("PENDING"))
                .andReturn();
        UUID connABId = UUID.fromString(objectMapper.readTree(reqRes.getResponse().getContentAsString()).get("connectionId").asText());

        // Duplicate & reverse-direction rejected, and no duplicate notification
        mockMvc.perform(post("/api/v1/connections/requests/" + studentB.getId())
                        .header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isConflict());
        mockMvc.perform(post("/api/v1/connections/requests/" + studentA.getId())
                        .header("Authorization", "Bearer " + tokStudentB))
                .andExpect(status().isConflict());

        List<Notification> bNotifs = notificationRepository.findAllByRecipientUserIdOrderByCreatedAtDesc(
                studentB.getId(), org.springframework.data.domain.PageRequest.of(0, 20)
        ).getContent();
        assertThat(bNotifs).hasSize(1);
        assertThat(bNotifs.get(0).getNotificationType()).isEqualTo("CONNECTION_REQUEST");
        assertThat(bNotifs.get(0).getActorUserId()).isEqualTo(studentA.getId());

        // Unrelated user cannot read/mark-read/delete studentB's notification
        UUID bNotifId = bNotifs.get(0).getId();
        mockMvc.perform(patch("/api/v1/notifications/" + bNotifId + "/read")
                        .header("Authorization", "Bearer " + tokStudentC))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/v1/notifications/" + bNotifId)
                        .header("Authorization", "Bearer " + tokStudentC))
                .andExpect(status().isNotFound());

        // 4. Accept guards: sender and outsider cannot accept; recipient accepts
        mockMvc.perform(post("/api/v1/connections/requests/" + connABId + "/accept")
                        .header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/v1/connections/requests/" + connABId + "/accept")
                        .header("Authorization", "Bearer " + tokStudentC))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/connections/requests/" + connABId + "/accept")
                        .header("Authorization", "Bearer " + tokStudentB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CONNECTED"))
                .andExpect(jsonPath("$.viewerState").value("CONNECTED"));

        // Re-accepting returns 409 Conflict
        mockMvc.perform(post("/api/v1/connections/requests/" + connABId + "/accept")
                        .header("Authorization", "Bearer " + tokStudentB))
                .andExpect(status().isConflict());

        // Requester studentA received connection_accepted notification
        List<Notification> aNotifs = notificationRepository.findAllByRecipientUserIdOrderByCreatedAtDesc(
                studentA.getId(), org.springframework.data.domain.PageRequest.of(0, 20)
        ).getContent();
        assertThat(aNotifs).hasSize(1);
        assertThat(aNotifs.get(0).getNotificationType()).isEqualTo("CONNECTION_ACCEPTED");
        assertThat(aNotifs.get(0).getActorUserId()).isEqualTo(studentB.getId());

        // Both see connection in /api/v1/connections and /api/v1/connections/peers
        mockMvc.perform(get("/api/v1/connections").header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.connectedCount").value(1))
                .andExpect(jsonPath("$.connected[0].peer.userId").value(studentB.getId().toString()));
        mockMvc.perform(get("/api/v1/connections/peers").header("Authorization", "Bearer " + tokStudentB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].peer.userId").value(studentA.getId().toString()));

        // 5. Profile visibility AFTER connection: studentB now sees studentA's teammate details!
        mockMvc.perform(get("/api/v1/users/students/" + studentA.getId())
                        .header("Authorization", "Bearer " + tokStudentB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lookingForTeam").value(true))
                .andExpect(jsonPath("$.preferredTrack").value("AI Track"))
                .andExpect(jsonPath("$.teammateNote").value("Looking for teammate"));

        // 6. Alumni <-> Student request, decline, cancel, and connection removal
        MvcResult almToB = mockMvc.perform(post("/api/v1/connections/requests/" + studentB.getId())
                        .header("Authorization", "Bearer " + tokAlumniA))
                .andExpect(status().isCreated())
                .andReturn();
        UUID connAlmBId = UUID.fromString(objectMapper.readTree(almToB.getResponse().getContentAsString()).get("connectionId").asText());

        // Unrelated user cannot decline/cancel
        mockMvc.perform(delete("/api/v1/connections/requests/" + connAlmBId)
                        .header("Authorization", "Bearer " + tokStudentC))
                .andExpect(status().isForbidden());

        // Recipient declines incoming request from alumniA
        mockMvc.perform(delete("/api/v1/connections/requests/" + connAlmBId)
                        .header("Authorization", "Bearer " + tokStudentB))
                .andExpect(status().isNoContent());
        assertThat(userConnectionRepository.findById(connAlmBId)).isEmpty();

        // StudentA sends request to AlumniB and cancels outgoing request
        MvcResult aToAlmB = mockMvc.perform(post("/api/v1/connections/requests/" + alumniB.getId())
                        .header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isCreated())
                .andReturn();
        UUID connAAlmBId = UUID.fromString(objectMapper.readTree(aToAlmB.getResponse().getContentAsString()).get("connectionId").asText());
        mockMvc.perform(delete("/api/v1/connections/requests/" + connAAlmBId)
                        .header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isNoContent());
        assertThat(userConnectionRepository.findById(connAAlmBId)).isEmpty();

        // Remove connected A <-> B and confirm visibility revokes immediately
        mockMvc.perform(delete("/api/v1/connections/requests/" + connABId)
                        .header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isNoContent());
        assertThat(userConnectionRepository.areUsersConnected(studentA.getId(), studentB.getId())).isFalse();
        mockMvc.perform(get("/api/v1/users/students/" + studentA.getId())
                        .header("Authorization", "Bearer " + tokStudentB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lookingForTeam").value(false));

        // Check /with/{targetUserId} status + accept + delete convenience endpoints
        mockMvc.perform(get("/api/v1/connections/with/" + alumniB.getId())
                        .header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.viewerState").value("NONE"));
        mockMvc.perform(post("/api/v1/connections/requests/" + alumniB.getId())
                        .header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isCreated());
        mockMvc.perform(get("/api/v1/connections/with/" + studentA.getId())
                        .header("Authorization", "Bearer " + tokenFor(alumniB)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.viewerState").value("INCOMING"));
        mockMvc.perform(post("/api/v1/connections/with/" + studentA.getId() + "/accept")
                        .header("Authorization", "Bearer " + tokenFor(alumniB)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CONNECTED"));
        mockMvc.perform(delete("/api/v1/connections/with/" + alumniB.getId())
                        .header("Authorization", "Bearer " + tokStudentA))
                .andExpect(status().isNoContent());

        // Query param tampering cannot bypass CONNECTIONS visibility
        mockMvc.perform(get("/api/v1/users/students/" + studentA.getId())
                        .header("Authorization", "Bearer " + tokStudentB)
                        .param("teammateVisibility", "PUBLIC")
                        .param("viewerId", studentA.getId().toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lookingForTeam").value(false));

        // 7. Concurrent duplicate connection requests produce only 1 row
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch startGate = new CountDownLatch(1);
        Callable<Boolean> task = () -> {
            startGate.await(5, TimeUnit.SECONDS);
            try {
                connectionService.sendRequest(studentC.getId(), alumniA.getId());
                return true;
            } catch (Exception ex) {
                return false;
            }
        };
        Future<Boolean> f1 = pool.submit(task);
        Future<Boolean> f2 = pool.submit(task);
        startGate.countDown();
        boolean r1 = f1.get(10, TimeUnit.SECONDS);
        boolean r2 = f2.get(10, TimeUnit.SECONDS);
        pool.shutdown();
        assertThat(r1 ^ r2).isTrue();
        assertThat(userConnectionRepository.findBetweenUsers(studentC.getId(), alumniA.getId())).isPresent();
    }

    @Test
    void directorySearchAndFilteringWorkAgainstLivePostgresWithoutDuplicatesOrSensitiveLeaks() throws Exception {
        AppUser studentA = createStudent(
                "Aarav " + testTag, "CS&E", "4th Year B.E",
                List.of("Spring Boot", "PostgreSQL"), List.of("Distributed Systems"),
                "Building scalable microservices " + testTag, true, TeammateVisibility.PUBLIC, List.of()
        );
        AppUser studentB = createStudent(
                "Bhavna " + testTag, "EC&E", "3rd Year B.E",
                List.of("Embedded C", "RTOS"), List.of("Robotics"),
                "Hardware and firmware specialist " + testTag, false, TeammateVisibility.PUBLIC, List.of()
        );
        AppUser suspended = createUser("SuspendedDir " + testTag, UserRole.STUDENT, AccountStatus.SUSPENDED);
        createStudentProfileOnly(suspended, "CS&E", "2nd Year B.E", List.of("Spring Boot"), List.of("Distributed Systems"), "Hidden " + testTag, true, TeammateVisibility.PUBLIC, List.of());

        AppUser alumniA = createAlumni(
                "Ananya " + testTag, "CS&E", 2020, "CloudScale", "Staff Engineer", "Bengaluru",
                List.of("Kubernetes", "Go"), List.of("System Design", "Career Mentorship"),
                "Distributed cloud architect " + testTag
        );
        AppUser alumniB = createAlumni(
                "Rohan " + testTag, "Mechanical", 2019, "AutoDrive", "Robotics Lead", "Pune",
                List.of("ROS2", "C++"), List.of("Autonomous Vehicles"),
                "Mechanical & robotics mentor " + testTag
        );

        String tokA = tokenFor(studentA);

        // No search criteria: excludes self, no duplicate userIds, and executes cleanly
        MvcResult noCriteriaRes = mockMvc.perform(get("/api/v1/users/students")
                        .header("Authorization", "Bearer " + tokA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[*].userId", not(hasItem(studentA.getId().toString()))))
                .andReturn();
        JsonNode noCriteriaContent = objectMapper.readTree(noCriteriaRes.getResponse().getContentAsString()).get("content");
        List<String> returnedIds = new ArrayList<>();
        noCriteriaContent.forEach(node -> returnedIds.add(node.get("userId").asText()));
        assertThat(returnedIds).doesNotHaveDuplicates();

        // Default excludes self and suspended users, does not expose sensitive fields
        MvcResult defaultStudents = mockMvc.perform(get("/api/v1/users/students")
                        .header("Authorization", "Bearer " + tokA)
                        .param("search", testTag))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[*].fullName", hasItem("Bhavna " + testTag)))
                .andExpect(jsonPath("$.content[*].fullName", not(hasItem("Aarav " + testTag))))
                .andExpect(jsonPath("$.content[*].fullName", not(hasItem("SuspendedDir " + testTag))))
                .andExpect(jsonPath("$.content[0].email").doesNotExist())
                .andExpect(jsonPath("$.content[0].supabaseUserId").doesNotExist())
                .andReturn();
        JsonNode defaultJson = objectMapper.readTree(defaultStudents.getResponse().getContentAsString());
        assertThat(defaultJson.get("totalElements").asInt()).isEqualTo(1);

        // excludeSelf=false includes caller
        mockMvc.perform(get("/api/v1/users/students")
                        .header("Authorization", "Bearer " + tokA)
                        .param("search", testTag)
                        .param("excludeSelf", "false"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[*].fullName", hasItem("Aarav " + testTag)))
                .andExpect(jsonPath("$.content[*].fullName", hasItem("Bhavna " + testTag)));

        // Search by skill, interests, branchCode, branchName, bio
        mockMvc.perform(get("/api/v1/users/students")
                        .header("Authorization", "Bearer " + tokA)
                        .param("skill", "RTOS"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[*].fullName", hasItem("Bhavna " + testTag)));

        mockMvc.perform(get("/api/v1/users/students")
                        .header("Authorization", "Bearer " + tokA)
                        .param("search", "Robotics"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[*].fullName", hasItem("Bhavna " + testTag)));

        mockMvc.perform(get("/api/v1/users/students")
                        .header("Authorization", "Bearer " + tokA)
                        .param("search", "Electronics")
                        .param("branchCode", "EC&E"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[*].fullName", hasItem("Bhavna " + testTag)));

        mockMvc.perform(get("/api/v1/users/students")
                        .header("Authorization", "Bearer " + tokA)
                        .param("search", "firmware specialist")
                        .param("lookingForTeam", "false"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[*].fullName", hasItem("Bhavna " + testTag)));

        // Empty search results
        mockMvc.perform(get("/api/v1/users/students")
                        .header("Authorization", "Bearer " + tokA)
                        .param("search", "nonexistent-keyword-" + testTag))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0));

        // Alumni search by mentorshipTopics, skill, graduationYear, bio, branch, pagination
        mockMvc.perform(get("/api/v1/users/alumni")
                        .header("Authorization", "Bearer " + tokA)
                        .param("search", "System Design")
                        .param("graduationYear", "2020")
                        .param("branchCode", "CS&E")
                        .param("skill", "Kubernetes"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].fullName").value("Ananya " + testTag));

        mockMvc.perform(get("/api/v1/users/alumni")
                        .header("Authorization", "Bearer " + tokA)
                        .param("search", testTag)
                        .param("page", "0")
                        .param("size", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.size").value(1))
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.totalPages").value(2));

        // Admin and Community cannot access student or alumni directory lists; Community can view detail
        AppUser adminUser = createUser("DirAdmin " + testTag, UserRole.ADMIN, AccountStatus.ACTIVE);
        AppUser communityUser = createUser("DirCommunity " + testTag, UserRole.COMMUNITY, AccountStatus.ACTIVE);
        String tokCommunity = tokenFor(communityUser);

        mockMvc.perform(get("/api/v1/users/alumni")
                        .header("Authorization", "Bearer " + tokenFor(adminUser)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/users/students")
                        .header("Authorization", "Bearer " + tokCommunity))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/users/alumni")
                        .header("Authorization", "Bearer " + tokCommunity))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/users/students/" + studentA.getId())
                        .header("Authorization", "Bearer " + tokCommunity))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lookingForTeam").value(true));
        mockMvc.perform(get("/api/v1/users/alumni/" + alumniA.getId())
                        .header("Authorization", "Bearer " + tokCommunity))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.company").value("CloudScale"));
    }

    private String tokenFor(AppUser user) {
        String token = "jwt-" + user.getId();
        Jwt jwt = new Jwt(
                token,
                Instant.now(),
                Instant.now().plusSeconds(300),
                Map.of("alg", "ES256"),
                Map.of("sub", user.getSupabaseUserId().toString(), "email", user.getEmail(), "aud", List.of("authenticated"))
        );
        when(jwtDecoder.decode(token)).thenReturn(jwt);
        return token;
    }

    private AppUser createUser(String fullName, UserRole role, AccountStatus status) {
        AppUser u = new AppUser();
        u.setSupabaseUserId(UUID.randomUUID());
        u.setEmail(fullName.toLowerCase().replaceAll("[^a-z0-9]", "") + "-" + UUID.randomUUID().toString().substring(0, 6) + "@test.vistara.local");
        u.setFullName(fullName);
        u.setRole(role);
        u.setAccountStatus(status);
        AppUser saved = appUserRepository.save(u);
        createdUserIds.add(saved.getId());
        return saved;
    }

    private AppUser createStudent(
            String fullName,
            String branchCode,
            String academicYear,
            List<String> skills,
            List<String> interests,
            String bio,
            boolean lookingForTeam,
            TeammateVisibility visibility,
            List<String> teammateBranches
    ) {
        AppUser user = createUser(fullName, UserRole.STUDENT, AccountStatus.ACTIVE);
        createStudentProfileOnly(user, branchCode, academicYear, skills, interests, bio, lookingForTeam, visibility, teammateBranches);
        return user;
    }

    private void createStudentProfileOnly(
            AppUser user,
            String branchCode,
            String academicYear,
            List<String> skills,
            List<String> interests,
            String bio,
            boolean lookingForTeam,
            TeammateVisibility visibility,
            List<String> teammateBranches
    ) {
        transactionTemplate.executeWithoutResult(status -> {
            AppUser managedUser = appUserRepository.getReferenceById(user.getId());
            Branch branch = branchRepository.findById(branchCode).orElseThrow();
            StudentProfile sp = new StudentProfile();
            sp.setUser(managedUser);
            sp.setBranch(branch);
            sp.setAcademicYear(academicYear);
            sp.setGraduationYear(2027);
            sp.setBio(bio);
            sp.setSkills(new ArrayList<>(skills));
            sp.setInterests(new ArrayList<>(interests));
            sp.setLookingForTeam(lookingForTeam);
            sp.setPreferredTrack(lookingForTeam ? "AI Track" : null);
            sp.setTeammateNote(lookingForTeam ? "Looking for teammate" : null);
            sp.setTeammateDeadline(lookingForTeam ? LocalDate.now().plusDays(14) : null);
            sp.setTeammateVisibility(visibility);
            sp.setTeammateBranches(new ArrayList<>(teammateBranches));
            sp.setVerificationStatus(StudentVerificationStatus.VERIFIED);
            studentProfileRepository.save(sp);
        });
    }

    private AppUser createAlumni(
            String fullName,
            String branchCode,
            int gradYear,
            String company,
            String jobRole,
            String location,
            List<String> skills,
            List<String> mentorshipTopics,
            String bio
    ) {
        AppUser user = createUser(fullName, UserRole.ALUMNI, AccountStatus.ACTIVE);
        transactionTemplate.executeWithoutResult(status -> {
            AppUser managedUser = appUserRepository.getReferenceById(user.getId());
            Branch branch = branchRepository.findById(branchCode).orElseThrow();
            AlumniProfile ap = new AlumniProfile();
            ap.setUser(managedUser);
            ap.setBranch(branch);
            ap.setGraduationYear(gradYear);
            ap.setCompany(company);
            ap.setJobRole(jobRole);
            ap.setLocation(location);
            ap.setBio(bio);
            ap.setSkills(new ArrayList<>(skills));
            ap.setMentorshipTopics(new ArrayList<>(mentorshipTopics));
            ap.setVerificationStatus(AlumniVerificationStatus.APPROVED);
            alumniProfileRepository.save(ap);
        });
        return user;
    }
}
