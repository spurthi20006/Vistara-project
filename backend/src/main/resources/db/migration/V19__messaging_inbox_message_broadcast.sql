-- Phase 15 / State Sync Fix 4: Broadcast new message notifications to participant private user inboxes
-- Reuses existing private topic user:<uuid> and V12 vistara_can_access_user_topic RLS policy.

CREATE OR REPLACE FUNCTION public.broadcast_message_to_participant_inboxes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, realtime
AS $$
DECLARE
    participant RECORD;
BEGIN
    FOR participant IN
        SELECT cp.user_id
        FROM public.conversation_participants cp
        WHERE cp.conversation_id = NEW.conversation_id
          AND cp.user_id <> NEW.sender_user_id
    LOOP
        PERFORM realtime.send(
            payload => jsonb_build_object(
                'conversation_id', NEW.conversation_id,
                'message_id', NEW.id,
                'sender_user_id', NEW.sender_user_id
            ),
            event => 'message_received',
            topic => 'user:' || participant.user_id::TEXT,
            private => TRUE
        );
    END LOOP;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.broadcast_message_to_participant_inboxes() FROM PUBLIC;

DROP TRIGGER IF EXISTS messages_inbox_broadcast_after_insert ON public.messages;

CREATE TRIGGER messages_inbox_broadcast_after_insert
    AFTER INSERT ON public.messages
    FOR EACH ROW
    EXECUTE FUNCTION public.broadcast_message_to_participant_inboxes();
