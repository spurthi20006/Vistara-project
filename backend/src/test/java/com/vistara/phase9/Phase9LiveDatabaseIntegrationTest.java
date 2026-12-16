package com.vistara.phase9;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import org.springframework.data.domain.PageRequest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.hasItem;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("phase12-test")
@EnabledIfEnvironmentVariable(named = "SPRING_DATASOURCE_URL", matches = ".+")
class Phase9LiveDatabaseIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private TransactionTemplate transactionTemplate;
    @Autowired private AppUserRepository appUserRepository;
    @Autowired private BranchRepository branchRepository;
    @Autowired private StudentProfileRepository studentProfileRepository;
    @Autowired private AlumniProfileRepository alumniProfileRepository;
    @Autowired private NotificationRepository notificationRepository;

    @MockitoBean private JwtDecoder jwtDecoder;

    private final List<UUID> createdUserIds = new ArrayList<>();
    private final List<UUID> createdProjectIds = new ArrayList<>();
    private String testTag;

    @BeforeEach
    void initTag() {
        testTag = "p9-" + UUID.randomUUID().toString().substring(0, 8);
    }

    @AfterEach
    void cleanUpTestData() {
        if (!createdProjectIds.isEmpty()) {
            String projPlaceholders = String.join(",", createdProjectIds.stream().map(id -> "?").toList());
            jdbcTemplate.update("DELETE FROM projects WHERE id IN (" + projPlaceholders + ")", createdProjectIds.toArray());
            createdProjectIds.clear();
        }
        if (!createdUserIds.isEmpty()) {
            String userPlaceholders = String.join(",", createdUserIds.stream().map(id -> "?").toList());
            Object[] ids = createdUserIds.toArray();
            Object[] doubleIds = new Object[ids.length * 2];
            System.arraycopy(ids, 0, doubleIds, 0, ids.length);
            System.arraycopy(ids, 0, doubleIds, ids.length, ids.length);

            jdbcTemplate.update(
                    "DELETE FROM notifications WHERE recipient_user_id IN (" + userPlaceholders + ") OR actor_user_id IN (" + userPlaceholders + ")",
                    doubleIds
            );
            jdbcTemplate.update("DELETE FROM projects WHERE owner_user_id IN (" + userPlaceholders + ")", ids);
            jdbcTemplate.update("DELETE FROM student_profiles WHERE user_id IN (" + userPlaceholders + ")", ids);
            jdbcTemplate.update("DELETE FROM alumni_profiles WHERE user_id IN (" + userPlaceholders + ")", ids);
            jdbcTemplate.update("DELETE FROM app_users WHERE id IN (" + userPlaceholders + ")", ids);
            createdUserIds.clear();
        }
    }

    @Test
    void verifyFlywayV8SchemaConstraintsAndIndexesOnLivePostgres() {
        List<Map<String, Object>> history = jdbcTemplate.queryForList(
                "SELECT version, success FROM flyway_schema_history ORDER BY installed_rank"
        );
        assertThat(history).anySatisfy(row -> {
            assertThat(row.get("version")).isEqualTo("8");
            assertThat(row.get("success")).isEqualTo(true);
        });

        List<String> tables = jdbcTemplate.queryForList(
                """
                SELECT table_name FROM information_schema.tables
                WHERE table_schema = 'public'
                  AND table_name IN ('projects', 'project_alumni_supports', 'project_likes')
                """,
                String.class
        );
        assertThat(tables).containsExactlyInAnyOrder("projects", "project_alumni_supports", "project_likes");

        List<String> indexes = jdbcTemplate.queryForList(
                """
                SELECT indexname FROM pg_indexes
                WHERE schemaname = 'public'
                  AND tablename IN ('projects', 'project_alumni_supports', 'project_likes')
                """,
                String.class
        );
        assertThat(indexes).contains(
                "idx_projects_owner_created",
                "idx_projects_domain_updated",
                "idx_projects_tech_stack_gin",
                "uq_project_alumni_supports_project_user",
                "idx_project_alumni_supports_project"
        );

        AppUser student = createStudent("ConstraintStudent " + testTag, "CS&E");
        AppUser alumni = createAlumni("ConstraintAlumni " + testTag, "CS&E", "CloudScale", "Staff Engineer");

        UUID projectId = jdbcTemplate.queryForObject(
                """
                INSERT INTO projects (owner_user_id, title, domain, summary, description, tech_stack, team_members, github_url, deployment_url)
                VALUES (?, 'DB Constraint Proj', 'Campus Utility', 'Summary for constraint verification.', 'Detailed description for constraint verification.', ARRAY['Java'], ARRAY['Student'], 'https://github.com/a/b', 'https://a.vistara.edu.in')
                RETURNING id
                """,
                UUID.class,
                student.getId()
        );
        createdProjectIds.add(projectId);

        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO project_alumni_supports (project_id, alumni_user_id, alumni_name, support_role) VALUES (?, ?, 'Alum', 'INVALID_ROLE')",
                projectId, alumni.getId()
        )).isInstanceOf(DataIntegrityViolationException.class);

        jdbcTemplate.update(
                "INSERT INTO project_alumni_supports (project_id, alumni_user_id, alumni_name, support_role) VALUES (?, ?, 'Alum', 'MENTORED_BY')",
                projectId, alumni.getId()
        );
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO project_alumni_supports (project_id, alumni_user_id, alumni_name, support_role) VALUES (?, ?, 'Alum', 'GUIDED_BY')",
                projectId, alumni.getId()
        )).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void fullProjectLifecycleSearchLikesAlumniSupportAndSecurityAgainstLivePostgres() throws Exception {
        AppUser studentOwner = createStudent("Kabir " + testTag, "CS&E");
        AppUser otherStudent = createStudent("Zoya " + testTag, "EC&E");
        AppUser alumniMentor = createAlumni("Ananya " + testTag, "CS&E", "Adobe Research", "Applied ML Scientist");
        AppUser alumniSupporter = createAlumni("Vikram " + testTag, "IS&E", "CloudScale", "VP Engineering");
        AppUser communityUser = createUser("Comm " + testTag, UserRole.COMMUNITY, AccountStatus.ACTIVE);
        AppUser adminUser = createUser("Adm " + testTag, UserRole.ADMIN, AccountStatus.ACTIVE);

        String tokOwner = tokenFor(studentOwner);
        String tokOtherStudent = tokenFor(otherStudent);
        String tokMentor = tokenFor(alumniMentor);
        String tokSupporter = tokenFor(alumniSupporter);

        // Role matrix enforcement
        mockMvc.perform(get("/api/v1/projects")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/projects").header("Authorization", "Bearer " + tokenFor(communityUser))).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/projects").header("Authorization", "Bearer " + tokenFor(adminUser))).andExpect(status().isForbidden());

        // Student creates project with credited alumni mentor
        String createPayload = """
                {
                  "title": "CampusPulse %s",
                  "domain": "Campus Utility",
                  "summary": "Real-time classroom availability and seminar tracker %s.",
                  "description": "CampusPulse aggregates timetable data and club reservations so students locate open rooms.",
                  "techStack": ["React", "Spring Boot", "PostgreSQL"],
                  "teamMembers": ["Devansh Verma"],
                  "githubUrl": "https://github.com/vistara/campus-pulse",
                  "deploymentUrl": "https://campuspulse.vistara.edu.in",
                  "videoUrl": "https://youtu.be/dQw4w9WgXcQ",
                  "alumniSupports": [
                    { "alumniUserId": "%s", "supportRole": "MENTORED_BY" }
                  ]
                }
                """.formatted(testTag, testTag, alumniMentor.getId());

        MvcResult createRes = mockMvc.perform(post("/api/v1/projects")
                        .header("Authorization", "Bearer " + tokOwner)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.ownerId").value(studentOwner.getId().toString()))
                .andExpect(jsonPath("$.teamMembers[0]").value("Kabir " + testTag))
                .andExpect(jsonPath("$.teamMembers[1]").value("Devansh Verma"))
                .andExpect(jsonPath("$.alumniSupports[0].name").value("Ananya " + testTag))
                .andExpect(jsonPath("$.alumniSupports[0].company").value("Adobe Research"))
                .andReturn();

        JsonNode createdNode = objectMapper.readTree(createRes.getResponse().getContentAsString());
        UUID projectId = UUID.fromString(createdNode.get("id").asText());
        createdProjectIds.add(projectId);

        // Credited alumni received notification
        List<Notification> mentorNotifs = notificationRepository.findAllByRecipientUserIdOrderByCreatedAtDesc(
                alumniMentor.getId(), PageRequest.of(0, 10)
        ).getContent();
        assertThat(mentorNotifs).hasSize(1);
        assertThat(mentorNotifs.get(0).getNotificationType()).isEqualTo("project_interaction");
        assertThat(mentorNotifs.get(0).getTargetUrl()).isEqualTo("/projects/" + projectId);

        // Non-owner student cannot edit or delete
        String updatePayload = """
                {
                  "title": "CampusPulse Updated %s",
                  "domain": "EdTech & AI",
                  "summary": "Updated real-time classroom and lab occupancy tracker %s.",
                  "description": "Updated CampusPulse description exceeding twenty characters cleanly.",
                  "techStack": ["React", "Spring Boot", "Redis"],
                  "githubUrl": "https://github.com/vistara/campus-pulse",
                  "deploymentUrl": "https://campuspulse.vistara.edu.in"
                }
                """.formatted(testTag, testTag);

        mockMvc.perform(put("/api/v1/projects/" + projectId)
                        .header("Authorization", "Bearer " + tokOtherStudent)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(updatePayload))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/v1/projects/" + projectId)
                        .header("Authorization", "Bearer " + tokOtherStudent))
                .andExpect(status().isForbidden());

        // Owner updates project (preserves existing alumni supports when alumniSupports omitted)
        mockMvc.perform(put("/api/v1/projects/" + projectId)
                        .header("Authorization", "Bearer " + tokOwner)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(updatePayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.domain").value("EdTech & AI"))
                .andExpect(jsonPath("$.alumniSupports[0].name").value("Ananya " + testTag));

        // Like toggle on/off + notification
        mockMvc.perform(post("/api/v1/projects/" + projectId + "/like")
                        .header("Authorization", "Bearer " + tokOtherStudent))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.liked").value(true))
                .andExpect(jsonPath("$.likesCount").value(1));

        mockMvc.perform(post("/api/v1/projects/" + projectId + "/like")
                        .header("Authorization", "Bearer " + tokOtherStudent))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.liked").value(false))
                .andExpect(jsonPath("$.likesCount").value(0));

        // Non-owner Alumni joins, updates role, and leaves
        mockMvc.perform(put("/api/v1/projects/" + projectId + "/alumni-support")
                        .header("Authorization", "Bearer " + tokOtherStudent)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"supportRole\":\"GUIDED_BY\"}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(put("/api/v1/projects/" + projectId + "/alumni-support")
                        .header("Authorization", "Bearer " + tokSupporter)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"supportRole\":\"GUIDED_BY\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.alumniSupports.length()").value(2));

        mockMvc.perform(put("/api/v1/projects/" + projectId + "/alumni-support")
                        .header("Authorization", "Bearer " + tokSupporter)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"supportRole\":\"FUNDED_BY\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.alumniSupports[?(@.name=='Vikram " + testTag + "')].roleLabel", hasItem("Funded by")));

        mockMvc.perform(delete("/api/v1/projects/" + projectId + "/alumni-support")
                        .header("Authorization", "Bearer " + tokSupporter))
                .andExpect(status().isNoContent());

        // Discovery search, domain filter, tech filter, domains endpoint
        mockMvc.perform(get("/api/v1/projects/domains")
                        .header("Authorization", "Bearer " + tokMentor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasItem("EdTech & AI")));

        mockMvc.perform(get("/api/v1/projects")
                        .header("Authorization", "Bearer " + tokMentor)
                        .param("domain", "EdTech & AI")
                        .param("tech", "Redis")
                        .param("search", "Devansh"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value(projectId.toString()));

        // Owner deletes project
        mockMvc.perform(delete("/api/v1/projects/" + projectId)
                        .header("Authorization", "Bearer " + tokOwner))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/v1/projects/" + projectId)
                        .header("Authorization", "Bearer " + tokOwner))
                .andExpect(status().isNotFound());
    }

    private String tokenFor(AppUser user) {
        String token = "jwt-" + user.getId();
        Jwt jwt = new Jwt(
                token, Instant.now(), Instant.now().plusSeconds(300),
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

    private AppUser createStudent(String fullName, String branchCode) {
        AppUser user = createUser(fullName, UserRole.STUDENT, AccountStatus.ACTIVE);
        transactionTemplate.executeWithoutResult(status -> {
            AppUser managed = appUserRepository.getReferenceById(user.getId());
            Branch branch = branchRepository.findById(branchCode).orElseThrow();
            StudentProfile sp = new StudentProfile();
            sp.setUser(managed);
            sp.setBranch(branch);
            sp.setAcademicYear("3rd Year B.E");
            sp.setGraduationYear(2027);
            sp.setVerificationStatus(StudentVerificationStatus.VERIFIED);
            studentProfileRepository.save(sp);
        });
        return user;
    }

    private AppUser createAlumni(String fullName, String branchCode, String company, String jobRole) {
        AppUser user = createUser(fullName, UserRole.ALUMNI, AccountStatus.ACTIVE);
        transactionTemplate.executeWithoutResult(status -> {
            AppUser managed = appUserRepository.getReferenceById(user.getId());
            Branch branch = branchRepository.findById(branchCode).orElseThrow();
            AlumniProfile ap = new AlumniProfile();
            ap.setUser(managed);
            ap.setBranch(branch);
            ap.setGraduationYear(2020);
            ap.setCompany(company);
            ap.setJobRole(jobRole);
            ap.setVerificationStatus(AlumniVerificationStatus.APPROVED);
            alumniProfileRepository.save(ap);
        });
        return user;
    }
}
