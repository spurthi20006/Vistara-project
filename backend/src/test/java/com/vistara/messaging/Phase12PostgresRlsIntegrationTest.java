package com.vistara.messaging;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("phase12-test")
@EnabledIfEnvironmentVariable(named = "VISTARA_PHASE12_POSTGRES_TESTS", matches = "true")
class Phase12PostgresRlsIntegrationTest {

    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private TransactionTemplate transactionTemplate;
    @MockitoBean private JwtDecoder jwtDecoder;

    private final List<UUID> createdUserIds = new ArrayList<>();

    @AfterEach
    void removeTestUsers() {
        if (!createdUserIds.isEmpty()) {
            String placeholders = String.join(",", createdUserIds.stream().map(id -> "?").toList());
            jdbcTemplate.update(
                    "DELETE FROM app_users WHERE id IN (" + placeholders + ")",
                    createdUserIds.toArray()
            );
            createdUserIds.clear();
        }
    }

    @Test
    void postgresRlsAllowsParticipantHistoryAndParticipantTopicAuthorizationAfterConnectionRemoval() {
        UUID participantA = createUser("STUDENT");
        UUID participantB = createUser("ALUMNI");
        UUID outsider = createUser("STUDENT");
        UUID supabaseA = supabaseIdFor(participantA);
        UUID supabaseOutsider = supabaseIdFor(outsider);

        UUID conversationId = jdbcTemplate.queryForObject(
                """
                INSERT INTO conversations (user_low_id, user_high_id)
                VALUES (LEAST(?, ?), GREATEST(?, ?))
                RETURNING id
                """,
                UUID.class,
                participantA, participantB, participantA, participantB
        );
        jdbcTemplate.update(
                "INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?), (?, ?)",
                conversationId, participantA, conversationId, participantB
        );
        jdbcTemplate.update(
                "INSERT INTO messages (conversation_id, sender_user_id, text) VALUES (?, ?, ?)",
                conversationId, participantA, "Retained after connection removal"
        );

        assertThat(readCountAs(supabaseA, "conversations", conversationId)).isEqualTo(1);
        assertThat(readCountAs(supabaseA, "conversation_participants", conversationId)).isEqualTo(2);
        assertThat(readCountAs(supabaseA, "messages", conversationId)).isEqualTo(1);
        assertThat(readTopicAuthorizationAs(supabaseA, conversationId)).isTrue();
        assertThat(readUserTopicAuthorizationAs(supabaseA, participantA)).isTrue();
        assertThat(realtimePolicyNames()).contains(
                "conversation_participant_broadcast_receive",
                "conversation_broadcast_receive_restrictive",
                "conversation_broadcast_client_send_block"
        );

        assertThat(readCountAs(supabaseOutsider, "conversations", conversationId)).isZero();
        assertThat(readCountAs(supabaseOutsider, "conversation_participants", conversationId)).isZero();
        assertThat(readCountAs(supabaseOutsider, "messages", conversationId)).isZero();
        assertThat(readTopicAuthorizationAs(supabaseOutsider, conversationId)).isFalse();
        assertThat(readUserTopicAuthorizationAs(supabaseOutsider, participantA)).isFalse();
        assertThatThrownBy(() -> executeAs(supabaseA, () -> {
            jdbcTemplate.update(
                    "INSERT INTO messages (conversation_id, sender_user_id, text) VALUES (?, ?, ?)",
                    conversationId, participantA, "Realtime clients cannot send messages"
            );
            return null;
        })).isInstanceOf(DataAccessException.class);
    }

    private List<String> realtimePolicyNames() {
        return jdbcTemplate.queryForList(
                """
                SELECT policyname
                FROM pg_policies
                WHERE schemaname = 'realtime'
                  AND tablename = 'messages'
                  AND policyname IN (
                    'conversation_participant_broadcast_receive',
                    'conversation_broadcast_receive_restrictive',
                    'conversation_broadcast_client_send_block'
                  )
                """,
                String.class
        );
    }

    private int readCountAs(UUID supabaseUserId, String tableName, UUID conversationId) {
        if (!List.of("conversations", "conversation_participants", "messages").contains(tableName)) {
            throw new IllegalArgumentException("Unexpected RLS test table.");
        }
        String sql = "SELECT COUNT(*) FROM " + tableName + " WHERE "
                + (tableName.equals("conversations") ? "id" : "conversation_id") + " = ?";
        return executeAs(supabaseUserId, () -> jdbcTemplate.queryForObject(sql, Integer.class, conversationId));
    }

    private boolean readTopicAuthorizationAs(UUID supabaseUserId, UUID conversationId) {
        return executeAs(supabaseUserId, () -> jdbcTemplate.queryForObject(
                "SELECT public.vistara_can_access_conversation_topic(?)",
                Boolean.class,
                "conversation:" + conversationId
        ));
    }

    private boolean readUserTopicAuthorizationAs(UUID supabaseUserId, UUID appUserId) {
        return executeAs(supabaseUserId, () -> jdbcTemplate.queryForObject(
                "SELECT public.vistara_can_access_user_topic(?)",
                Boolean.class,
                "user:" + appUserId
        ));
    }

    private <T> T executeAs(UUID supabaseUserId, java.util.function.Supplier<T> query) {
        return transactionTemplate.execute(status -> {
            jdbcTemplate.execute("SET LOCAL ROLE authenticated");
            jdbcTemplate.queryForObject(
                    "SELECT set_config('request.jwt.claim.sub', ?, true)",
                    String.class,
                    supabaseUserId.toString()
            );
            return query.get();
        });
    }

    private UUID createUser(String role) {
        UUID supabaseId = UUID.randomUUID();
        UUID appUserId = jdbcTemplate.queryForObject(
                """
                INSERT INTO app_users (supabase_user_id, email, full_name, role, account_status)
                VALUES (?, ?, ?, ?, 'ACTIVE')
                RETURNING id
                """,
                UUID.class,
                supabaseId,
                "phase12-" + UUID.randomUUID() + "@example.test",
                "Phase 12 " + role,
                role
        );
        createdUserIds.add(appUserId);
        return appUserId;
    }

    private UUID supabaseIdFor(UUID appUserId) {
        return jdbcTemplate.queryForObject(
                "SELECT supabase_user_id FROM app_users WHERE id = ?",
                UUID.class,
                appUserId
        );
    }
}
