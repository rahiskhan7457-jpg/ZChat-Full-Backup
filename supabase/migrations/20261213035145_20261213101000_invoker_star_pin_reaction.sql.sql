/*
# Convert star/pin/reaction functions to user-level permissions

1. Plain-English explanation
   - Starring, pinning, and reacting to a message are things either chat
     participant may already do under the app's own security rules, so the
     three functions performing them no longer need elevated database
     power. They now run with the signed-in user's own permissions, which
     removes three more security audit warnings.
   - Edit-message and unsend stay elevated on purpose: they must be
     sender-only, a restriction the table's row-level rules cannot express
     (they allow either participant to write some columns). The functions
     verify the sender internally.
   - Account deletion/recovery functions also stay elevated on purpose:
     they manage login records and soft-deleted profiles, which no user may
     write directly.

2. Modified functions (behavior unchanged)
   - `toggle_star(p_id uuid)` -> SECURITY INVOKER
   - `toggle_pin(p_id uuid)` -> SECURITY INVOKER
   - `set_reaction(p_id uuid, p_emoji text)` -> SECURITY INVOKER

3. Security changes
   - New column-scoped grants so the invoker versions can write exactly one
     field each: `starred_by`, `pinned_by`, `reactions` on `messages`.
     No other privileges change. Row-level security still limits these
     writes to chat participants.

4. Important notes
   - No data read, changed, or deleted. Existing features unaffected.
*/

GRANT UPDATE (starred_by) ON public.messages TO authenticated;
GRANT UPDATE (pinned_by) ON public.messages TO authenticated;
GRANT UPDATE (reactions) ON public.messages TO authenticated;

CREATE OR REPLACE FUNCTION public.toggle_star(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
DECLARE
v_starred boolean;
BEGIN
UPDATE messages
SET starred_by = CASE
WHEN auth.uid() = ANY (starred_by) THEN array_remove(starred_by, auth.uid())
ELSE array_append(starred_by, auth.uid())
END
WHERE id = p_id
AND (sender_id = auth.uid() OR receiver_id = auth.uid())
AND deleted_at IS NULL;

IF NOT FOUND THEN
RAISE EXCEPTION 'Message not found';
END IF;

SELECT auth.uid() = ANY (starred_by) INTO v_starred FROM messages WHERE id = p_id;
RETURN v_starred;
END;
$function$;

CREATE OR REPLACE FUNCTION public.toggle_pin(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
DECLARE
v_pinned boolean;
BEGIN
UPDATE messages
SET pinned_by = CASE
WHEN auth.uid() = ANY (pinned_by) THEN array_remove(pinned_by, auth.uid())
ELSE array_append(pinned_by, auth.uid())
END
WHERE id = p_id
AND (sender_id = auth.uid() OR receiver_id = auth.uid())
AND deleted_at IS NULL;

IF NOT FOUND THEN
RAISE EXCEPTION 'Message not found';
END IF;

SELECT auth.uid() = ANY (pinned_by) INTO v_pinned FROM messages WHERE id = p_id;
RETURN v_pinned;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_reaction(p_id uuid, p_emoji text)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
DECLARE
v_reactions jsonb;
v_current text;
BEGIN
IF p_emoji IS NULL OR length(p_emoji) = 0 OR length(p_emoji) > 8 THEN
RAISE EXCEPTION 'Invalid reaction';
END IF;

SELECT reactions INTO v_reactions
FROM messages
WHERE id = p_id
AND (sender_id = auth.uid() OR receiver_id = auth.uid())
AND deleted_at IS NULL;

IF NOT FOUND THEN
RAISE EXCEPTION 'Message not found';
END IF;

v_current := v_reactions ->> auth.uid()::text;

IF v_current = p_emoji THEN
UPDATE messages
SET reactions = reactions - auth.uid()::text
WHERE id = p_id;
RETURN '';
ELSE
UPDATE messages
SET reactions = jsonb_set(reactions, ARRAY[auth.uid()::text], to_jsonb(p_emoji))
WHERE id = p_id;
RETURN p_emoji;
END IF;
END;
$function$;
