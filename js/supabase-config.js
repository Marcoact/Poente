/* ==========================================================================
   POENTE — Supabase Client Configuration (Public Browser Client Only)
   SECURITY:
   * Uses ONLY the project URL and modern Publishable Key (sb_publishable_...).
   * NEVER place service_role or secret keys in browser-side code.
   * All access is strictly enforced by PostgreSQL Row Level Security (RLS).
   ========================================================================== */

(function () {
  'use strict';

  var SUPABASE_URL = 'https://biegtjkjydcaealrgfmr.supabase.co';
  var SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_pYzzU4rP-DDKXGW7QxUVPg_YCXkIMLW';

  var client = null;
  if (window.supabase && typeof window.supabase.createClient === 'function') {
    try {
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
    } catch (err) {
      client = null;
    }
  }

  window.POENTE_SB = {
    url: SUPABASE_URL,
    publishableKey: SUPABASE_PUBLISHABLE_KEY,
    client: client,
    isReady: function () {
      return Boolean(client);
    }
  };
})();
