// src/lib/playerMomentSocial.ts
// Shared helpers for the Golden Line social layer (YAT-A-BOY reactions and
// wall-post comments on uploaded memories). Kept separate from
// api/player-moments/route.ts so the reaction and comment routes don't need
// to duplicate table setup.

import { query } from "@/lib/db";

export async function ensurePlayerMomentSocialTables() {
  await query(`
    create table if not exists public.player_moment_reactions (
      id bigserial primary key,
      moment_id bigint not null references public.player_moment_submissions(id) on delete cascade,
      contributor_firebase_uid text not null,
      reaction_type text not null default 'yataboy',
      created_at timestamptz not null default now(),
      unique (moment_id, contributor_firebase_uid, reaction_type)
    )
  `);

  await query(`
    create index if not exists player_moment_reactions_moment_idx
    on public.player_moment_reactions (moment_id)
  `);

  await query(`
    create table if not exists public.player_moment_comments (
      id bigserial primary key,
      moment_id bigint not null references public.player_moment_submissions(id) on delete cascade,
      contributor_firebase_uid text not null,
      contributor_name text not null,
      body text not null,
      status text not null default 'visible',
      created_at timestamptz not null default now()
    )
  `);

  await query(`
    create index if not exists player_moment_comments_moment_idx
    on public.player_moment_comments (moment_id, created_at asc)
  `);
}

// A display name for a comment/reaction author, from their server-side
// profile (looked up by the verified uid from fanIdentity.identifyFan -
// never from the plain-JSON "yat-platform-session" cookie, which the
// browser can edit to claim any uid, name or email).
export function displayNameFromProfile(profile: { first_name?: string | null; last_name?: string | null; email?: string | null } | null, fallbackEmail?: string | null) {
  const first = String(profile?.first_name || "").trim();
  const last = String(profile?.last_name || "").trim();
  const name = [first, last].filter(Boolean).join(" ").trim();
  return name || String(profile?.email || fallbackEmail || "YAT?STATS Fan").trim();
}
