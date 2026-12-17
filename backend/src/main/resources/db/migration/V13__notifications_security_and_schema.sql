-- Phase 13 Step 2 Migration: Notification Security & Schema Hardening

ALTER TABLE public.notifications
    ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;

-- Normalize only the four known legacy lowercase notification types without touching other rows
UPDATE public.notifications
SET notification_type = CASE notification_type
    WHEN 'connection_request' THEN 'CONNECTION_REQUEST'
    WHEN 'connection_accepted' THEN 'CONNECTION_ACCEPTED'
    WHEN 'engagement' THEN 'ENGAGEMENT'
    WHEN 'project_interaction' THEN 'PROJECT_INTERACTION'
    ELSE notification_type
END
WHERE notification_type IN (
    'connection_request',
    'connection_accepted',
    'engagement',
    'project_interaction'
);

-- Supports paginated inbox queries ordered by created_at DESC without filtering on is_read
CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created
    ON public.notifications (recipient_user_id, created_at DESC);

-- Supports duplicate notification checks by recipient, type, actor, and target_url
CREATE INDEX IF NOT EXISTS idx_notifications_dedupe_actor_target
    ON public.notifications (recipient_user_id, notification_type, actor_user_id, target_url)
    WHERE actor_user_id IS NOT NULL AND target_url IS NOT NULL;

CREATE OR REPLACE FUNCTION public.vistara_can_access_notification(target_recipient_user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.app_users app_user
        WHERE app_user.id = target_recipient_user_id
          AND app_user.supabase_user_id = auth.uid()
          AND app_user.role IN ('STUDENT', 'ALUMNI', 'COMMUNITY')
          AND app_user.account_status = 'ACTIVE'
          AND app_user.deleted_at IS NULL
    );
$$;

REVOKE ALL ON FUNCTION public.vistara_can_access_notification(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vistara_can_access_notification(UUID) TO authenticated;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.notifications TO authenticated;

CREATE POLICY notifications_recipient_select
    ON public.notifications FOR SELECT TO authenticated
    USING (public.vistara_can_access_notification(recipient_user_id));
