-- Phase 13 Step 6 Migration: Notifications Realtime Database Broadcast
-- Preserves V13 notification table grants (SELECT-only for authenticated) and RLS policies.

CREATE OR REPLACE FUNCTION public.vistara_can_access_notification_topic(target_topic TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.app_users app_user
        WHERE 'notifications:' || app_user.id::TEXT = target_topic
          AND app_user.supabase_user_id = auth.uid()
          AND app_user.role IN ('STUDENT', 'ALUMNI', 'COMMUNITY')
          AND app_user.account_status = 'ACTIVE'
          AND app_user.deleted_at IS NULL
    );
$$;

REVOKE ALL ON FUNCTION public.vistara_can_access_notification_topic(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vistara_can_access_notification_topic(TEXT) TO authenticated;

CREATE POLICY notifications_recipient_broadcast_receive
    ON realtime.messages FOR SELECT TO authenticated
    USING (
        realtime.messages.extension = 'broadcast'
        AND public.vistara_can_access_notification_topic(realtime.topic())
    );

DROP POLICY IF EXISTS conversation_broadcast_receive_restrictive ON realtime.messages;
CREATE POLICY conversation_broadcast_receive_restrictive
    ON realtime.messages AS RESTRICTIVE FOR SELECT TO authenticated
    USING (
        realtime.messages.extension <> 'broadcast'
        OR (
            realtime.topic() NOT LIKE 'conversation:%'
            AND realtime.topic() NOT LIKE 'user:%'
            AND realtime.topic() NOT LIKE 'notifications:%'
        )
        OR (
            realtime.topic() LIKE 'conversation:%'
            AND public.vistara_can_access_conversation_topic(realtime.topic())
        )
        OR (
            realtime.topic() LIKE 'user:%'
            AND public.vistara_can_access_user_topic(realtime.topic())
        )
        OR (
            realtime.topic() LIKE 'notifications:%'
            AND public.vistara_can_access_notification_topic(realtime.topic())
        )
    );

DROP POLICY IF EXISTS conversation_broadcast_client_send_block ON realtime.messages;
CREATE POLICY conversation_broadcast_client_send_block
    ON realtime.messages AS RESTRICTIVE FOR INSERT TO authenticated
    WITH CHECK (
        realtime.messages.extension <> 'broadcast'
        OR (
            realtime.topic() NOT LIKE 'conversation:%'
            AND realtime.topic() NOT LIKE 'user:%'
            AND realtime.topic() NOT LIKE 'notifications:%'
        )
    );

CREATE OR REPLACE FUNCTION public.broadcast_notification_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, realtime
AS $$
DECLARE
    target_recipient_id UUID;
    event_payload JSONB;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.is_read IS NOT DISTINCT FROM OLD.is_read THEN
        RETURN NULL;
    END IF;

    IF TG_OP = 'DELETE' THEN
        target_recipient_id := OLD.recipient_user_id;
        event_payload := jsonb_build_object(
            'id', OLD.id,
            'read', OLD.is_read
        );
    ELSIF TG_OP = 'UPDATE' THEN
        target_recipient_id := NEW.recipient_user_id;
        event_payload := jsonb_build_object(
            'id', NEW.id,
            'read', NEW.is_read,
            'readAt', NEW.read_at
        );
    ELSE
        target_recipient_id := NEW.recipient_user_id;
        event_payload := jsonb_build_object(
            'id', NEW.id,
            'notificationType', NEW.notification_type,
            'read', NEW.is_read,
            'createdAt', NEW.created_at
        );
    END IF;

    PERFORM realtime.send(
        payload => event_payload,
        event => TG_OP,
        topic => 'notifications:' || target_recipient_id::TEXT,
        private => TRUE
    );

    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.broadcast_notification_changes() FROM PUBLIC;

CREATE TRIGGER notifications_broadcast_after_change
    AFTER INSERT OR UPDATE OF is_read OR DELETE ON public.notifications
    FOR EACH ROW
    EXECUTE FUNCTION public.broadcast_notification_changes();
