import { fillHomeSchoolName, formatSchoolLabel } from "@/lib/armsLabels";
import { NextRequest, NextResponse } from "next/server";
import { lookupGHLContactByEmail, getGHLLocationId, syncYatstatsContact } from "@/lib/gohighlevel";
import { EmailInUseError, getUserProfile, upsertUserProfile } from "@/lib/userProfile";
import { isSuperfan } from "@/lib/entitlements";
import { query } from "@/lib/db";
import { canonicalSchoolUrls } from "@/lib/schoolDirectoryRouting";
import { verifyFirebaseIdToken } from "@/lib/firebaseIdToken";
import { AUTH_PASS_COOKIE, AUTH_PASS_MAX_AGE, createAuthPass } from "@/lib/authPass";

export const runtime = "nodejs";

const PLATFORM_SESSION_COOKIE = "yat-platform-session";
const LEGACY_SESSION_COOKIE = "yat-session";

interface LoginRequestBody {
  uid: string;
  email: string;
  firstName?: string;
  lastName?: string;
  currentHsid?: string;
  // Firebase ID token for uid. When it verifies, the response also sets the
  // signed auth pass (lib/authPass.ts) that works on every microsite.
  idToken?: string;
}

async function getSchoolByHsid(hsid: string) {
  const sql = `
    SELECT hsname, hslocation, microsite_url
    FROM school_success
    WHERE hsid::text = $1
    LIMIT 1
  `;
  const result = await query(sql, [String(hsid)]);
  const school: { hsname?: string | null; hslocation?: string | null; microsite_url?: string | null } | null = result.rows?.[0] ?? null;
  if (!school) return null;
  const urls = await canonicalSchoolUrls([hsid], (sql, params = []) => query(sql, params));
  return { ...school, microsite_url: urls.get(String(hsid)) || school.microsite_url };
}

function normalizeMicrositeUrl(value?: string | null) {
  const raw = String(value || '').trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return null;
  return raw.replace(/\/+$/, '');
}

function getCookieDomain(hostname: string | null) {
  if (!hostname) return undefined;

  const host = hostname.split(":")[0].toLowerCase();

  if (host === "yatstats.com" || host.endsWith(".yatstats.com")) {
    return ".yatstats.com";
  }

  return undefined;
}

function clearLegacySessionCookies(response: NextResponse, cookieDomain?: string) {
  const base = {
    name: LEGACY_SESSION_COOKIE,
    value: "",
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "lax" as const,
    expires: new Date(0),
  };

  // Clear a possible host-only legacy cookie on the current microsite.
  response.cookies.set(base);

  // Clear the previous shared-domain cookie too.
  if (cookieDomain) {
    response.cookies.set({ ...base, domain: cookieDomain });
  }
}

export async function POST(request: NextRequest) {
  const body: LoginRequestBody = await request.json().catch(() => ({} as LoginRequestBody));

  if (!body.uid || !body.email) {
    return NextResponse.json(
      { error: "uid and email are required" },
      { status: 400 }
    );
  }

  let payload: {
    success: boolean;
    dbError?: boolean;
    contactId: string | null;
    plan: string;
    isSuperfan: boolean;
    firstName: string | null;
    homeHsid: string | null;
    homeSchoolName: string | null;
    homeSchoolLocation: string | null;
    homeMicrositeUrl: string | null;
    role: string | null;
    subscriptionStatus: string | null;
  };

  try {
    let profile = await getUserProfile(body.uid);

    if (!profile) {
      profile = await upsertUserProfile(body.uid, {
        email: body.email,
        first_name: body.firstName ?? null,
        last_name: body.lastName ?? null,
        home_hsid: body.currentHsid ?? null,
        plan: "fan",
      });
    }

    if (!profile.home_hsid && body.currentHsid) {
      profile = await upsertUserProfile(body.uid, {
        email: body.email,
        home_hsid: body.currentHsid,
      });
    }

    if (!profile.arms_contact_id) {
      try {
        const armsContactId = await lookupGHLContactByEmail(body.email);
        if (armsContactId) {
          profile = await upsertUserProfile(body.uid, {
            email: body.email,
            arms_contact_id: armsContactId,
            arms_location_id: getGHLLocationId() ?? null,
          });
        }
      } catch (ghlErr) {
        console.error("GHL backfill failed (non-fatal):", ghlErr);
      }
    }

    let homeSchoolName: string | null = null;
    let homeSchoolLocation: string | null = null;
    let homeMicrositeUrl: string | null = null;

    if (profile.home_hsid) {
      try {
        const school = await getSchoolByHsid(String(profile.home_hsid));
        if (school) {
          homeSchoolName = school.hsname ?? null;
          homeSchoolLocation = school.hslocation ?? null;
          homeMicrositeUrl = normalizeMicrositeUrl(school.microsite_url);
          await fillHomeSchoolName(body.uid, formatSchoolLabel(school.hsname, school.hslocation));
          // One-time repair for contacts made before ARMS got the full
          // "School — City, ST" label: sync the first time the name is filled.
          if (!String(profile.home_school_name || '').trim() && profile.arms_contact_id) {
            await syncYatstatsContact(profile.arms_contact_id, profile, school)
              .catch((error) => console.error('ARMS school sync failed (non-fatal):', error));
          }
        }
      } catch (schoolErr) {
        console.error("School lookup failed (non-fatal):", schoolErr);
      }
    }

    const superfan = isSuperfan(profile);

    payload = {
      success: true,
      contactId: profile.arms_contact_id ?? null,
      plan: superfan ? "superfan" : profile.plan ?? "fan",
      isSuperfan: superfan,
      firstName: profile.first_name ?? null,
      homeHsid: profile.home_hsid ? String(profile.home_hsid) : null,
      homeSchoolName,
      homeSchoolLocation,
      homeMicrositeUrl,
      role: profile.role ?? null,
      subscriptionStatus: profile.subscription_status ?? null,
    };
  } catch (error) {
    // A new sign-in on an email another account already holds is refused (Pete, Nov 30 2026).
    if (error instanceof EmailInUseError) {
      return NextResponse.json({ success: false, error: error.message, reason: "email_in_use" }, { status: 409 });
    }
    console.error("Error in login API (returning partial response):", error);

    payload = {
      success: false,
      dbError: true,
      contactId: null,
      plan: "fan",
      isSuperfan: false,
      firstName: body.firstName ?? null,
      homeHsid: body.currentHsid ?? null,
      homeSchoolName: null,
      homeSchoolLocation: null,
      homeMicrositeUrl: body.currentHsid ? `https://yatstats.com/${body.currentHsid}` : null,
      role: null,
      subscriptionStatus: null,
    };
  }

  const sessionData = {
    uid: body.uid,
    email: body.email,
    ...payload,
  };

  const response = NextResponse.json(payload);
  const cookieDomain = getCookieDomain(request.headers.get("host"));

  response.cookies.set({
    name: PLATFORM_SESSION_COOKIE,
    value: JSON.stringify(sessionData),
    ...(cookieDomain ? { domain: cookieDomain } : {}),
    path: "/",
    httpOnly: true,
    secure: true,
    // SameSite=None + Partitioned (CHIPS) rather than the old Lax: this
    // cookie also needs to be readable when the microsite is embedded as a
    // cross-site iframe (the corporate site's live device-mockup demo).
    // Under Chrome's third-party cookie policy, a cookie without an
    // explicit Partitioned opt-in is dropped entirely in that context --
    // not merely restricted -- so /api/auth/session silently reported
    // "not authenticated" for a genuinely logged-in visitor viewing the
    // demo, even though Firebase's own client-side auth state (used
    // elsewhere for display) was unaffected. Partitioned keeps the cookie
    // isolated per top-level site, so this doesn't weaken isolation --
    // SameSite=None is required for the Partitioned attribute to apply.
    sameSite: "none",
    partitioned: true,
    maxAge: 60 * 60 * 24 * 30,
  });

  const verified = body.idToken ? await verifyFirebaseIdToken(body.idToken) : null;
  const pass = verified && verified.uid === body.uid ? createAuthPass(body.uid) : null;
  if (pass) {
    response.cookies.set({
      name: AUTH_PASS_COOKIE,
      value: pass,
      ...(cookieDomain ? { domain: cookieDomain } : {}),
      path: "/",
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      maxAge: AUTH_PASS_MAX_AGE,
    });
  }

  clearLegacySessionCookies(response, cookieDomain);
  return response;
}
