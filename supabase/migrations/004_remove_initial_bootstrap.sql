-- ==========================================================================
-- POENTE — Migration 004: Remove One-Time First-Admin Bootstrap Functions
-- Now that the primary administrator exists in `public.team_members`, drop
-- both temporary SECURITY DEFINER RPCs to keep the API attack surface minimal.
-- ==========================================================================

drop function if exists public.claim_initial_admin(text);
drop function if exists public.has_initial_admin();
