/**
 * User profile helpers — PostgreSQL-backed
 * Stores the Firebase uid ↔ ARMS contact ↔ Stripe billing mapping.
 *
 * Tables are managed by migrations/ingest scripts rather than bootstrapped on import.
 */

'use server';
import { query } from '@/lib/db';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface UserProfile {
  firebase_uid: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  home_hsid: string | null;
  home_school_name: string | null;
  role: string | null;
  subscription_status: string | null;
  arms_contact_id: string | null;
  arms_location_id: string | null;
  plan: 'fan' | 'superfan';
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  promo_code: string | null;
  promo_expires_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface UserFavorite {
  id: number;
  firebase_uid: string;
  arms_contact_id: string | null;
  playerid: string;
  hsid: string | null;
  created_at: Date;
}

export interface UserRole {
  id: number;
  firebase_uid: string;
  role: string;
  hsid: string | null;
  playerid: string | null;
  source: string;
  created_at: Date;
}

// ---------------------------------------------------------------------------
// Schema lifecycle
// ---------------------------------------------------------------------------

// Keep schema creation and migrations out of module initialization. Importing this
// helper should be side-effect free so Next.js can collect page data without
// opening PostgreSQL connections for auth tables that are not needed by a page.

// ---------------------------------------------------------------------------
// Profile CRUD
// ---------------------------------------------------------------------------

/** Fetch the profile for a Firebase UID. Returns null if not found. */
export async function getUserProfile(firebaseUid: string): Promise<UserProfile | null> {
  const res = await query<UserProfile>(
    'SELECT * FROM user_profiles WHERE firebase_uid = $1',
    [firebaseUid]
  );
  return res.rows[0] ?? null;
}

/** Fetch the profile by email. Returns null if not found. */
export async function getUserProfileByEmail(email: string): Promise<UserProfile | null> {
  const res = await query<UserProfile>(
    'SELECT * FROM user_profiles WHERE LOWER(email) = LOWER($1)',
    [email]
  );
  return res.rows[0] ?? null;
}

/** Fetch the profile by Stripe customer ID. */
export async function getUserProfileByStripeCustomerId(
  stripeCustomerId: string
): Promise<UserProfile | null> {
  const res = await query<UserProfile>(
    'SELECT * FROM user_profiles WHERE stripe_customer_id = $1',
    [stripeCustomerId]
  );
  return res.rows[0] ?? null;
}

/** Fetch the profile by Stripe subscription ID. */
export async function getUserProfileByStripeSubscriptionId(
  stripeSubscriptionId: string
): Promise<UserProfile | null> {
  const res = await query<UserProfile>(
    'SELECT * FROM user_profiles WHERE stripe_subscription_id = $1',
    [stripeSubscriptionId]
  );
  return res.rows[0] ?? null;
}

/**
 * One email, one fan account, one home hub (Pete, Nov 30 2026). A second account on an email
 * that already has one (e.g. the same email joined on another school's hub) would be a loophole:
 * a Fan could collect several home hubs' favorites for free. So a new account, or a change of an
 * account's email, is refused when another account already holds that email. An account always
 * keeps its own email; accounts that already share one are not locked out.
 */
export class EmailInUseError extends Error {
  readonly status = 409;
  constructor(readonly homeHsid: string | null, readonly homeSchoolName: string | null) {
    super('This email already has a YAT?STATS account. Please sign in.');
    this.name = 'EmailInUseError';
  }
}

const normEmail = (email: string | null | undefined) => String(email || '').trim().toLowerCase();

/** The other account that already holds this email, if any. */
export async function otherAccountWithEmail(firebaseUid: string, email: string | null | undefined) {
  const e = normEmail(email);
  if (!e) return null;
  const res = await query<{ firebase_uid: string; home_hsid: string | null; home_school_name: string | null }>(
    `SELECT firebase_uid, home_hsid, home_school_name FROM user_profiles
      WHERE lower(btrim(email)) = $1 AND firebase_uid <> $2 ORDER BY created_at LIMIT 1`,
    [e, firebaseUid]
  );
  return res.rows[0] ?? null;
}

/** Throws EmailInUseError unless this account may hold this email. */
export async function assertEmailAvailable(firebaseUid: string, email: string | null | undefined): Promise<void> {
  const e = normEmail(email);
  if (!e) return;
  const own = await query<{ email: string }>(`SELECT lower(btrim(email)) AS email FROM user_profiles WHERE firebase_uid = $1`, [firebaseUid]);
  if (own.rows[0]?.email === e) return; // its own email, unchanged
  const other = await otherAccountWithEmail(firebaseUid, e);
  if (other) throw new EmailInUseError(other.home_hsid, other.home_school_name);
}

/**
 * Create or update the user profile for a given Firebase UID.
 * Safe to call on every login — does not overwrite plan with 'fan' if already 'superfan'.
 *
 * Update semantics:
 *   email              — always updated to the latest value (Firebase is the auth source of truth)
 *   first_name/last_name — preserved if caller passes null/undefined (COALESCE)
 *   home_hsid          — set only on INSERT (first registration); never overwritten on update
 *   home_school_name   — set only on INSERT; never overwritten on update
 *   role               — defaults to 'fan' on INSERT and is preserved once set
 *   subscription_status — updated when provided
 *   arms_contact_id    — preserved once set; only updated if caller provides a value
 *   plan               — never downgraded from 'superfan' to 'fan' via this function
 */
export async function upsertUserProfile(
  firebaseUid: string,
  data: Partial<Omit<UserProfile, 'firebase_uid' | 'created_at' | 'updated_at'>> & { email: string }
): Promise<UserProfile> {
  await assertEmailAvailable(firebaseUid, data.email);
  const res = await query<UserProfile>(
    `INSERT INTO user_profiles (
       firebase_uid, email, first_name, last_name,
       home_hsid, home_school_name, role, subscription_status,
       arms_contact_id, arms_location_id, plan,
       stripe_customer_id, stripe_subscription_id
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     ON CONFLICT (firebase_uid) DO UPDATE SET
       email                 = EXCLUDED.email,
       first_name            = COALESCE(EXCLUDED.first_name, user_profiles.first_name),
       last_name             = COALESCE(EXCLUDED.last_name,  user_profiles.last_name),
       -- home_hsid and home_school_name are set at first registration only; never overwritten
       home_hsid             = COALESCE(user_profiles.home_hsid, EXCLUDED.home_hsid),
       home_school_name      = COALESCE(user_profiles.home_school_name, EXCLUDED.home_school_name),
       role                  = COALESCE(EXCLUDED.role, user_profiles.role),
       subscription_status   = COALESCE(EXCLUDED.subscription_status, user_profiles.subscription_status),
       arms_contact_id       = COALESCE(EXCLUDED.arms_contact_id, user_profiles.arms_contact_id),
       arms_location_id      = COALESCE(EXCLUDED.arms_location_id, user_profiles.arms_location_id),
       -- Never downgrade plan from superfan to fan via upsert
       plan                  = CASE
                                 WHEN user_profiles.plan = 'superfan' THEN 'superfan'
                                 ELSE EXCLUDED.plan
                               END,
       stripe_customer_id    = COALESCE(EXCLUDED.stripe_customer_id, user_profiles.stripe_customer_id),
       stripe_subscription_id = COALESCE(EXCLUDED.stripe_subscription_id, user_profiles.stripe_subscription_id),
       updated_at            = NOW()
     RETURNING *`,
    [
      firebaseUid,
      data.email,
      data.first_name ?? null,
      data.last_name ?? null,
      data.home_hsid ?? null,
      data.home_school_name ?? null,
      data.role ?? 'fan',
      data.subscription_status ?? null,
      data.arms_contact_id ?? null,
      data.arms_location_id ?? null,
      data.plan ?? 'fan',
      data.stripe_customer_id ?? null,
      data.stripe_subscription_id ?? null,
    ]
  );
  return res.rows[0];
}

/** Update the plan + Stripe fields after a confirmed Stripe subscription event. */
export async function activateSuperfan(
  firebaseUid: string,
  stripeCustomerId: string,
  stripeSubscriptionId: string,
  email?: string | null
): Promise<void> {
  // One email, one account (Pete, Nov 30 2026). A payment for an existing account always activates
  // it; the email typed at Stripe replaces the account's email only when no other account holds it.
  // A payment that would open a second account on a taken email is not turned into an account
  // (checkout refuses it up front, so this is only a backstop) and is logged for a refund.
  const other = await otherAccountWithEmail(firebaseUid, email);
  if (other) {
    const own = await query(`SELECT 1 FROM user_profiles WHERE firebase_uid = $1`, [firebaseUid]);
    if (!own.rows.length) {
      console.error(`[one-email-one-account] Stripe payment for a new account on an email another account holds; not activated (customer=${stripeCustomerId}, subscription=${stripeSubscriptionId})`);
      return;
    }
    email = null;
  }
  await query(
    `INSERT INTO user_profiles (
       firebase_uid,
       email,
       role,
       subscription_status,
       plan,
       stripe_customer_id,
       stripe_subscription_id
     ) VALUES ($1, COALESCE($4, $1 || '@stripe.local'), 'superfan', 'active', 'superfan', $2, $3)
     ON CONFLICT (firebase_uid) DO UPDATE SET
       plan                   = 'superfan',
       role                   = COALESCE(user_profiles.role, 'superfan'),
       subscription_status    = 'active',
       stripe_customer_id     = EXCLUDED.stripe_customer_id,
       stripe_subscription_id = EXCLUDED.stripe_subscription_id,
       email                  = COALESCE(EXCLUDED.email, user_profiles.email),
       updated_at             = NOW()`,
    [firebaseUid, stripeCustomerId, stripeSubscriptionId, email ?? null]
  );
}

/** Downgrade to Fan plan when a Stripe subscription is cancelled/deleted. */
export async function deactivateSuperfan(stripeSubscriptionId: string): Promise<void> {
  await query(
    `UPDATE user_profiles
     SET plan = 'fan',
         stripe_subscription_id = NULL,
         subscription_status    = 'cancelled',
         updated_at             = NOW()
     WHERE stripe_subscription_id = $1`,
    [stripeSubscriptionId]
  );
}

// ---------------------------------------------------------------------------
// Favorites
// ---------------------------------------------------------------------------

/** Save a player as a favorite for the authenticated user. No-op if already saved. */
export async function saveFavorite(
  firebaseUid: string,
  playerId: string,
  opts: { armsContactId?: string | null; schoolId?: string | null } = {}
): Promise<{ created: boolean }> {
  const res = await query<{ id: number }>(
    // One person, one favorite (YAT key step 4, Pete, Nov 18 2026): a fan who
    // already favorited this person on another of his cards is not saved twice.
    `INSERT INTO user_favorites (firebase_uid, arms_contact_id, playerid, hsid)
     SELECT $1, $2, $3, $4
      WHERE NOT EXISTS (SELECT 1 FROM user_favorites done
                         WHERE done.firebase_uid = $1 AND done.yatid = public.yat_id_for($3::text))
     ON CONFLICT (firebase_uid, playerid) DO NOTHING
     RETURNING id`,
    [firebaseUid, opts.armsContactId ?? null, playerId, opts.schoolId ?? null]
  );
  return { created: (res.rowCount ?? 0) > 0 };
}

/** List all favorites for a user. */
export async function getFavorites(firebaseUid: string): Promise<UserFavorite[]> {
  const res = await query<UserFavorite>(
    'SELECT * FROM user_favorites WHERE firebase_uid = $1 ORDER BY created_at DESC',
    [firebaseUid]
  );
  return res.rows;
}

/** Remove a player from a user's favorites. No-op if not present. */
export async function removeFavorite(
  firebaseUid: string,
  playerId: string
): Promise<{ deleted: boolean }> {
  const res = await query(
    // Removing a person from any of his cards removes him (YAT key step 4).
    `DELETE FROM user_favorites
      WHERE firebase_uid = $1
        AND (playerid = $2 OR yatid = public.yat_id_for($2::text))`,
    [firebaseUid, playerId]
  );
  return { deleted: (res.rowCount ?? 0) > 0 };
}

// ---------------------------------------------------------------------------
// User Roles
// ---------------------------------------------------------------------------

/** Add a role to a user. No-op if the exact combination already exists. */
export async function addUserRole(
  firebaseUid: string,
  role: string,
  opts: { schoolId?: string | null; playerId?: string | null; source?: string } = {}
): Promise<void> {
  await query(
    `INSERT INTO user_roles (firebase_uid, role, hsid, playerid, source)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (firebase_uid, role, hsid, playerid) DO NOTHING`,
    [firebaseUid, role, opts.schoolId ?? null, opts.playerId ?? null, opts.source ?? 'manual']
  );
}

/** Get all roles for a user. */
export async function getUserRoles(firebaseUid: string): Promise<UserRole[]> {
  const res = await query<UserRole>(
    'SELECT * FROM user_roles WHERE firebase_uid = $1 ORDER BY created_at ASC',
    [firebaseUid]
  );
  return res.rows;
}

// ---------------------------------------------------------------------------
// ensureUserProfile
// ---------------------------------------------------------------------------

/**
 * Ensure a user profile exists and is up-to-date.
 * - On first call for a firebase_uid, creates the profile and sets home_hsid from currentHsid.
 * - On subsequent calls (login from any subdomain), loads the existing profile without
 *   overwriting home_hsid or home_school_name.
 * - Returns the current profile.
 */
export async function ensureUserProfile(
  firebaseUid: string,
  email: string,
  currentHsid: string | null,
  opts: {
    firstName?: string | null;
    lastName?: string | null;
    armsContactId?: string | null;
    armsLocationId?: string | null;
    homeSchoolName?: string | null;
  } = {}
): Promise<UserProfile> {
  return upsertUserProfile(firebaseUid, {
    email,
    first_name: opts.firstName ?? null,
    last_name: opts.lastName ?? null,
    home_hsid: currentHsid ?? null,
    home_school_name: opts.homeSchoolName ?? null,
    arms_contact_id: opts.armsContactId ?? null,
    arms_location_id: opts.armsLocationId ?? null,
    plan: 'fan',
  });
}
