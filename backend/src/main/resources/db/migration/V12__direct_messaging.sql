CREATE TABLE conversations (
    id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_low_id    UUID        NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    user_high_id   UUID        NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_conversation_user_order CHECK (user_low_id < user_high_id),
    CONSTRAINT uq_conversation_user_pair UNIQUE (user_low_id, user_high_id)
);

CREATE INDEX idx_conversations_updated_at ON conversations (updated_at DESC);

CREATE TABLE conversation_participants (
    id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id   UUID        NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id           UUID        NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    last_read_at      TIMESTAMPTZ,
    CONSTRAINT uq_conversation_participant UNIQUE (conversation_id, user_id)
);

CREATE INDEX idx_conversation_participants_user
    ON conversation_participants (user_id, conversation_id);

CREATE TABLE messages (
    id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id   UUID        NOT NULL,
    sender_user_id    UUID        NOT NULL,
    text              TEXT        NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_message_sender_is_participant
        FOREIGN KEY (conversation_id, sender_user_id)
        REFERENCES conversation_participants (conversation_id, user_id)
        ON DELETE CASCADE,
    CONSTRAINT chk_message_text_not_blank CHECK (LENGTH(BTRIM(text)) > 0),
    CONSTRAINT chk_message_text_max_length CHECK (LENGTH(text) <= 5000)
);

CREATE INDEX idx_messages_conversation_created
    ON messages (conversation_id, created_at DESC, id DESC);

CREATE INDEX idx_messages_conversation_sender_created
    ON messages (conversation_id, sender_user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.vistara_can_access_conversation(target_conversation_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.conversation_participants participant
        JOIN public.app_users app_user ON app_user.id = participant.user_id
        WHERE participant.conversation_id = target_conversation_id
          AND app_user.supabase_user_id = auth.uid()
          AND app_user.role IN ('STUDENT', 'ALUMNI')
          AND app_user.account_status = 'ACTIVE'
          AND app_user.deleted_at IS NULL
    );
$$;

REVOKE ALL ON FUNCTION public.vistara_can_access_conversation(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vistara_can_access_conversation(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.vistara_can_access_conversation_topic(target_topic TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.conversation_participants participant
        JOIN public.app_users app_user ON app_user.id = participant.user_id
        WHERE 'conversation:' || participant.conversation_id::TEXT = target_topic
          AND app_user.supabase_user_id = auth.uid()
          AND app_user.role IN ('STUDENT', 'ALUMNI')
          AND app_user.account_status = 'ACTIVE'
          AND app_user.deleted_at IS NULL
    );
$$;

REVOKE ALL ON FUNCTION public.vistara_can_access_conversation_topic(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vistara_can_access_conversation_topic(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.vistara_can_access_user_topic(target_topic TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.app_users app_user
        WHERE 'user:' || app_user.id::TEXT = target_topic
          AND app_user.supabase_user_id = auth.uid()
          AND app_user.role IN ('STUDENT', 'ALUMNI')
          AND app_user.account_status = 'ACTIVE'
          AND app_user.deleted_at IS NULL
    );
$$;

REVOKE ALL ON FUNCTION public.vistara_can_access_user_topic(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vistara_can_access_user_topic(TEXT) TO authenticated;

ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY conversations_participant_select
    ON conversations FOR SELECT TO authenticated
    USING (public.vistara_can_access_conversation(id));

CREATE POLICY conversation_participants_select
    ON conversation_participants FOR SELECT TO authenticated
    USING (public.vistara_can_access_conversation(conversation_id));

CREATE POLICY messages_participant_select
    ON messages FOR SELECT TO authenticated
    USING (public.vistara_can_access_conversation(conversation_id));

REVOKE ALL ON conversations, conversation_participants, messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON conversations, conversation_participants, messages TO authenticated;

CREATE POLICY conversation_participant_broadcast_receive
    ON realtime.messages FOR SELECT TO authenticated
    USING (
        realtime.messages.extension = 'broadcast'
        AND (
            public.vistara_can_access_conversation_topic(realtime.topic())
            OR public.vistara_can_access_user_topic(realtime.topic())
        )
    );

CREATE POLICY conversation_broadcast_receive_restrictive
    ON realtime.messages AS RESTRICTIVE FOR SELECT TO authenticated
    USING (
        realtime.messages.extension <> 'broadcast'
        OR (
            realtime.topic() NOT LIKE 'conversation:%'
            AND realtime.topic() NOT LIKE 'user:%'
        )
        OR (
            realtime.topic() LIKE 'conversation:%'
            AND public.vistara_can_access_conversation_topic(realtime.topic())
        )
        OR (
            realtime.topic() LIKE 'user:%'
            AND public.vistara_can_access_user_topic(realtime.topic())
        )
    );

CREATE POLICY conversation_broadcast_client_send_block
    ON realtime.messages AS RESTRICTIVE FOR INSERT TO authenticated
    WITH CHECK (
        realtime.messages.extension <> 'broadcast'
        OR (
            realtime.topic() NOT LIKE 'conversation:%'
            AND realtime.topic() NOT LIKE 'user:%'
        )
    );

CREATE OR REPLACE FUNCTION public.broadcast_conversation_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, realtime
AS $$
BEGIN
    PERFORM realtime.broadcast_changes(
        'conversation:' || COALESCE(NEW.conversation_id, OLD.conversation_id)::TEXT,
        TG_OP,
        TG_OP,
        TG_TABLE_NAME,
        TG_TABLE_SCHEMA,
        NEW,
        OLD
    );
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.broadcast_conversation_changes() FROM PUBLIC;

CREATE TRIGGER messages_broadcast_after_insert
    AFTER INSERT ON public.messages
    FOR EACH ROW
    EXECUTE FUNCTION public.broadcast_conversation_changes();

CREATE TRIGGER conversation_read_receipt_broadcast_after_update
    AFTER UPDATE OF last_read_at ON public.conversation_participants
    FOR EACH ROW
    EXECUTE FUNCTION public.broadcast_conversation_changes();

CREATE OR REPLACE FUNCTION public.broadcast_new_conversation_to_participant()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, realtime
AS $$
BEGIN
    PERFORM realtime.send(
        payload => jsonb_build_object('conversation_id', NEW.conversation_id),
        event => 'conversation_created',
        topic => 'user:' || NEW.user_id::TEXT,
        private => TRUE
    );
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.broadcast_new_conversation_to_participant() FROM PUBLIC;

CREATE TRIGGER conversation_participant_inbox_broadcast_after_insert
    AFTER INSERT ON public.conversation_participants
    FOR EACH ROW
    EXECUTE FUNCTION public.broadcast_new_conversation_to_participant();
