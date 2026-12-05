import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { writerQuery as query } from "@/lib/dbWriter";
import { findOrCreateGhlContact, sendGHLEmail } from "@/lib/gohighlevel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const JOB_NAME = "mlb_transaction_superfan_alerts";
// The news-only publisher owns all news cards. Alerts never insert news.
const MAX_ALERT_AGE_DAYS = 7;
export const maxDuration = 300;

const MEANINGFUL_TYPES = new Set([
  "Status Change",
  "Assigned",
  "Recalled",
  "Optioned",
  "Signed",
  "Released",
  "Signed as Free Agent",
  "Designated for Assignment",
  "Trade",
  "Outrighted",
  "Selected",
  "Declared Free Agency",
  "Claimed Off Waivers",
  "Acquired",
  "Retired",
  "Suspension",
  "Obtained",
]);

type TransactionRow = {
  id: string;
  playerid: string;
  transaction_type: string | null;
  from_team_name: string | null;
  to_team_name: string | null;
  effective_date: string | Date | null;
  created_at: string;
  payload: Record<string, unknown> | null;
  player_name: string;
  first_name: string | null;
  last_name: string | null;
  hsid: string | null;
  level_label: string | null;
  current_team_name: string | null;
  current_org_or_conference_name: string | null;
  microsite_url: string | null;
  to_team_level: string | null;
};

type RecipientRow = {
  firebase_uid: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  arms_contact_id: string | null;
};

function isAuthorized(req: NextRequest): boolean {
  const expected = process.env.CRON_SECRET;
  const bearer = req.headers.get("authorization") || "";
  return Boolean(expected && bearer === `Bearer ${expected}`);
}

function text(value: unknown): string {
  return String(value ?? "").trim();
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function slugifyName(first: string | null, last: string | null): string {
  return [first, last]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "player";
}

function payloadDescription(tx: TransactionRow): string {
  const payload = tx.payload || {};
  return text((payload as { description?: unknown }).description);
}

function isMlbCallup(tx: TransactionRow): boolean {
  const type = text(tx.transaction_type);
  return (type === "Recalled" || type === "Selected")
    && text(tx.to_team_level).toUpperCase() === "MLB";
}

function articleTitle(tx: TransactionRow): string {
  if (isMlbCallup(tx)) {
    const team = text(tx.to_team_name) || text(tx.current_team_name) || "the majors";
    return `YAT-A-BOY! ${tx.player_name} called up to ${team}`;
  }

  const description = payloadDescription(tx).replace(/[.\s]+$/, "");
  if (description) return description;

  const type = text(tx.transaction_type) || "Roster Update";
  const destination = text(tx.to_team_name);
  return [tx.player_name, type, destination ? `— ${destination}` : ""].filter(Boolean).join(" ");
}

function emailSubject(tx: TransactionRow): string {
  if (isMlbCallup(tx)) {
    const team = text(tx.to_team_name) || text(tx.current_team_name) || "MLB";
    return `YAT-A-BOY! ${tx.player_name} has been called up to ${team}`;
  }
  return `YAT?STATS Roster Alert: ${tx.player_name} — ${text(tx.transaction_type) || "Roster Update"}`;
}

function profileUrl(tx: TransactionRow): string {
  const hsid = text(tx.hsid);
  const slug = slugifyName(tx.first_name, tx.last_name);
  const base = text(tx.microsite_url).replace(/\/$/, "");
  if (base) return `${base}/player/${encodeURIComponent(tx.playerid)}/${slug}#ppTab-news`;
  if (hsid) return `https://yatstats.com/${encodeURIComponent(hsid)}/player/${encodeURIComponent(tx.playerid)}/${slug}#ppTab-news`;
  return "https://yatstats.com/news";
}

function buildEmailHtml(tx: TransactionRow, recipient: RecipientRow): string {
  const description = payloadDescription(tx) || articleTitle(tx);
  const firstName = text(recipient.first_name);
  const greeting = firstName ? `Hi ${escapeHtml(firstName)},` : "YAT?STATS roster alert:";
  const headline = articleTitle(tx);
  const url = profileUrl(tx);
  const badge = isMlbCallup(tx) ? "YAT-A-BOY!" : "ROSTER ALERT";

  return `
    <div style="font-family:Arial,sans-serif;line-height:1.5;color:#111;max-width:620px">
      <div style="font-size:12px;font-weight:700;letter-spacing:.08em;color:#666">${badge}</div>
      <h2 style="margin:6px 0 14px">${escapeHtml(headline)}</h2>
      <p>${greeting}</p>
      <p>${escapeHtml(description)}</p>
      <p style="margin:20px 0">
        <a href="${escapeHtml(url)}" style="display:inline-block;padding:11px 16px;border-radius:6px;background:#111;color:#fff;text-decoration:none;font-weight:700">View ${escapeHtml(tx.player_name)} on YAT?STATS</a>
      </p>
      <p style="font-size:12px;color:#666">You are receiving this because you are a YAT?STATS Super Fan and this player is in your Favorites.</p>
    </div>`;
}

async function getRecipients(playerId: string): Promise<RecipientRow[]> {
  const { rows } = await query<RecipientRow>(`
    SELECT DISTINCT ON (lower(trim(up.email)))
      up.firebase_uid,
      trim(up.email) AS email,
      up.first_name,
      up.last_name,
      COALESCE(NULLIF(trim(up.arms_contact_id), ''), NULLIF(trim(uf.arms_contact_id), '')) AS arms_contact_id
    FROM public.user_favorites uf
    JOIN public.user_profiles up ON up.firebase_uid = uf.firebase_uid
    -- Fans who favorited any card of this person (YAT key step 4).
    WHERE uf.yatid = public.yat_id_for($1::text)
      AND NULLIF(trim(up.email), '') IS NOT NULL
      AND (
        (up.stripe_subscription_id IS NOT NULL
          AND lower(coalesce(up.subscription_status, '')) IN ('active','trialing'))
        OR (up.promo_code IS NOT NULL
          AND (up.promo_expires_at IS NULL OR up.promo_expires_at > now()))
        OR lower(coalesce(up.subscription_status, '')) IN ('demo_comped','demo-comped')
        OR (
          lower(coalesce(up.plan, '')) = 'superfan'
          AND up.promo_code IS NULL
          AND up.stripe_subscription_id IS NULL
          AND lower(coalesce(up.subscription_status, '')) NOT IN ('cancelled','canceled','unpaid','past_due')
        )
      )
    ORDER BY lower(trim(up.email)), up.updated_at DESC NULLS LAST
  `, [playerId]);
  return rows;
}

// MLB can reuse one transaction ID for multiple people; source corrections
// and card aliases can create more than one local row for the same event.
function eventKey(tx: TransactionRow): string | null {
  const payload = tx.payload as { id?: unknown; person?: { id?: unknown }; date?: unknown } | null;
  const id = text(payload?.id);
  const person = text(payload?.person?.id);
  return /^\d+$/.test(id) && /^\d+$/.test(person) ? `mlb:${id}:${person}` : null;
}

function sourceDate(tx: TransactionRow): string | null {
  const day = text(tx.payload?.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day ? day : null;
}

function recipientKey(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

type Outcome = "sent" | "uncertain" | "contact_failed";
type Channel = "email" | "arms_webhook";

// The committed unique claim MUST precede any external delivery. A lost
// HTTP response, timeout, crash, or overlapping cron must never auto-resend.
// A claimed/uncertain outcome requires provider reconciliation, not a retry.
async function deliverOnce(
  tx: TransactionRow, key: string, channel: Channel, recipient: string,
  deliver: () => Promise<Outcome>,
): Promise<Outcome | "duplicate"> {
  const claim = await query(`
    INSERT INTO public.mlb_transaction_alert_delivery
      (event_key, channel, recipient_key, transaction_id, status)
    VALUES ($1,$2,$3,$4::bigint,'claimed')
    ON CONFLICT (event_key,channel,recipient_key) DO NOTHING
    RETURNING event_key
  `, [key, channel, recipient, tx.id]);
  if (!claim.rows.length) return "duplicate";

  let outcome: Outcome;
  try {
    outcome = await deliver();
  } catch (error) {
    console.error("[mlb-transaction-alerts] delivery outcome unknown", { eventKey: key, channel });
    outcome = "uncertain";
  }
  await query(`
    UPDATE public.mlb_transaction_alert_delivery
    SET status=$4, resolved_at=now()
    WHERE event_key=$1 AND channel=$2 AND recipient_key=$3 AND status='claimed'
  `, [key, channel, recipient, outcome]);
  return outcome;
}

async function postArmsWebhook(tx: TransactionRow, recipientCount: number) {
  const webhookUrl = process.env.ARMS_PLAYER_ALERT_WEBHOOK_URL?.trim();
  if (!webhookUrl) return;

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      event: "yatstats_mlb_transaction",
      source: "mlb_stats_api",
      transactionId: tx.id,
      playerid: tx.playerid,
      playerName: tx.player_name,
      hsid: tx.hsid,
      transactionType: tx.transaction_type,
      fromTeam: tx.from_team_name,
      toTeam: tx.to_team_name,
      description: payloadDescription(tx),
      yadaboy: isMlbCallup(tx),
      superFanRecipients: recipientCount,
      profileUrl: profileUrl(tx),
      occurredAt: tx.effective_date,
    }),
  });

  if (!response.ok) {
    const body = (await response.text().catch(() => "")).slice(0, 500);
    throw new Error(`ARMS transaction webhook failed: ${response.status} ${body}`);
  }
}

async function loadTransactions(
  createdAfter: string,
  afterId: string,
  windowStart: string,
): Promise<TransactionRow[]> {
  const { rows } = await query<TransactionRow>(`
    SELECT DISTINCT ON (pt.created_at, pt.id)
      pt.id::text AS id,
      pt.playerid::text AS playerid,
      pt.transaction_type,
      pt.from_team_name,
      pt.to_team_name,
      pt.effective_date,
      pt.created_at::text AS created_at,
      pt.payload,
      COALESCE(
        NULLIF(trim(f.display_name), ''),
        NULLIF(trim(concat_ws(' ', f.first_name, f.last_name)), ''),
        NULLIF(trim(concat_ws(' ', p.firstname, p.lastname)), ''),
        pt.playerid::text
      ) AS player_name,
      COALESCE(NULLIF(trim(f.first_name), ''), NULLIF(trim(p.firstname), '')) AS first_name,
      COALESCE(NULLIF(trim(f.last_name), ''), NULLIF(trim(p.lastname), '')) AS last_name,
      f.hsid::text AS hsid,
      f.level_label,
      f.current_team_name,
      f.current_org_or_conference_name,
      ss.microsite_url,
      to_lookup.level_label AS to_team_level
    FROM public.player_transactions pt
    LEFT JOIN public.flip_card_front_stage f ON f.playerid::text = pt.playerid::text
    LEFT JOIN public.tbc_players_raw p ON p.playerid::text = pt.playerid::text
    LEFT JOIN public.school_success ss ON ss.hsid::text = f.hsid::text
    LEFT JOIN public.team_id_map tim
      ON tim.mlb_stats_api_id::text = pt.payload->'toTeam'->>'id'
    LEFT JOIN public.teamid_universe_mapping to_lookup
      ON to_lookup.teamid = tim.tbc_teamid::text
    WHERE pt.source = 'mlb_api'
      AND pt.created_at >= $3::timestamptz
      AND (
        pt.created_at > $1::timestamptz
        OR (pt.created_at = $1::timestamptz AND pt.id > $2::bigint)
      )
    ORDER BY pt.created_at, pt.id, f.hsid NULLS LAST, to_lookup.level_label NULLS LAST
    LIMIT 250
  `, [createdAfter, afterId || "0", windowStart]);
  return rows;
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  // Never send production fan alerts from a preview or local test, even
  // when the preview happens to share live database credentials.
  const dryRun = req.nextUrl.searchParams.get("dry") === "1"
    || process.env.VERCEL_ENV !== "production";
  const today = new Date().toISOString().slice(0, 10);
  const windowStart = new Date(Date.parse(today + "T00:00:00Z") - MAX_ALERT_AGE_DAYS * 86400000).toISOString();
  const windowDay = windowStart.slice(0, 10);

  try {
    const { rows: stateRows } = await query(
      `SELECT last_result FROM public.ingest_job_health WHERE job_name = $1`,
      [JOB_NAME],
    );
    const state = stateRows[0]?.last_result || {};
    const initialCreatedAt = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const lastCreatedAt = text(state.lastCreatedAt) || initialCreatedAt;
    const lastTransactionId = text(state.lastTransactionId) || "0";
    const transactions = await loadTransactions(lastCreatedAt, lastTransactionId, windowStart);
    // Explicit bounded catch-up: historical source imports are news only.
    // Keep a count of receipts excluded by the recovery window.
    const { rows: skipped } = await query(`
      SELECT count(*)::int AS count FROM public.player_transactions
      WHERE source='mlb_api' AND (created_at,id)>($1::timestamptz,$2::bigint)
        AND created_at < $3::timestamptz
    `, [lastCreatedAt, lastTransactionId, windowStart]);

    let meaningful = 0;
    let emailsSent = 0;
    let emailFailures = 0;
    let webhookFailures = 0;
    let duplicatesSuppressed = 0;
    let historicalSuppressed = Number(skipped[0]?.count || 0);
    let invalidSource = 0;
    let missingSchool = 0;
    let candidateEmails = 0;
    let candidateWebhooks = 0;
    let processed = 0;
    const deadline = Date.now() + 240_000;
    let cursor = { created_at: lastCreatedAt, id: lastTransactionId };
    if (Date.parse(lastCreatedAt) < Date.parse(windowStart)) {
      cursor = { created_at: windowStart, id: "0" };
    }

    for (const tx of transactions) {
      if (Date.now() >= deadline) break;
      // Cursor is exact PostgreSQL timestamp text, not a millisecond JS Date.
      // Only advance after this transaction has been accounted for.
      const type = text(tx.transaction_type);
      if (MEANINGFUL_TYPES.has(type)) {
        meaningful++;
        const key = eventKey(tx);
        const day = sourceDate(tx);
        if (!key || !day || day > today) {
          invalidSource++;
          console.error("[mlb-transaction-alerts] invalid source identity/date", { transactionId: tx.id });
        } else if (day < windowDay) {
          historicalSuppressed++;
        } else {
          if (!text(tx.hsid)) missingSchool++;
          const recipients = await getRecipients(tx.playerid);
          candidateEmails += recipients.length;
          for (const recipient of recipients) {
            if (dryRun) continue;
            const outcome = await deliverOnce(tx, key, "email", recipientKey(recipient.email), async () => {
              // A missing/failed contact is distinguishable from an attempted
              // send. Record it durably for reconciliation without blocking
              // other fans. Once the provider is called, false is ambiguous.
              let contactId: string | null | undefined;
              try {
                contactId = text(recipient.arms_contact_id) || await findOrCreateGhlContact(
                  recipient.email,
                  text(recipient.first_name) || undefined,
                  text(recipient.last_name) || undefined,
                  text(tx.hsid) || undefined,
                  undefined,
                );
              } catch {
                return "contact_failed";
              }
              if (!contactId) return "contact_failed";
              return await sendGHLEmail(contactId, emailSubject(tx), buildEmailHtml(tx, recipient))
                ? "sent" : "uncertain";
            });
            if (outcome === "sent") emailsSent++;
            else if (outcome === "duplicate") duplicatesSuppressed++;
            else emailFailures++;
          }
          // Keep the existing ARMS event notification for known school/player
          // alerts; do not send unrelated historical or unlinked records.
          if (process.env.ARMS_PLAYER_ALERT_WEBHOOK_URL?.trim() && (text(tx.hsid) || recipients.length)) {
            candidateWebhooks++;
            if (!dryRun) {
              const outcome = await deliverOnce(tx, key, "arms_webhook", "arms", async () => {
                await postArmsWebhook(tx, recipients.length);
                return "sent";
              });
              if (outcome === "duplicate") duplicatesSuppressed++;
              else if (outcome !== "sent") webhookFailures++;
            }
          }
        }
      }
      cursor = { created_at: tx.created_at, id: tx.id };
      processed++;
    }

    // Unknown provider outcomes and interrupted claims stay visible on every
    // run until explicitly reconciled. Do not retry them automatically.
    const { rows: pendingRows } = await query(`
      SELECT count(*) FILTER (WHERE status='uncertain')::int AS uncertain,
        count(*) FILTER (WHERE status='contact_failed')::int AS contact_failed,
        count(*) FILTER (WHERE status='claimed' AND claimed_at < now()-interval '15 minutes')::int AS interrupted
      FROM public.mlb_transaction_alert_delivery
    `);
    const pending = pendingRows[0] || {};
    const unresolved = Number(pending.uncertain || 0) + Number(pending.contact_failed || 0) + Number(pending.interrupted || 0);
    const result = {
      transactionsSeen: transactions.length,
      transactionsProcessed: processed,
      meaningfulTransactions: meaningful,
      newsCardsCreated: 0,
      superFanEmailsSent: emailsSent,
      emailFailures, webhookFailures, duplicatesSuppressed, historicalSuppressed,
      invalidSource, missingSchool, candidateEmails, candidateWebhooks,
      unresolvedDeliveries: unresolved,
      unresolvedByStatus: pending,
      lastCreatedAt: cursor.created_at,
      lastTransactionId: cursor.id,
      alertWindowStart: windowStart,
      deliveryLedgerVersion: 1,
    };
    const ok = unresolved === 0 && emailFailures === 0 && webhookFailures === 0 && invalidSource === 0;
    const failure = ok ? null : "Transaction alert reconciliation required: unresolved=" + unresolved
      + ", invalidSource=" + invalidSource + ", emailFailures=" + emailFailures + ", webhookFailures=" + webhookFailures;
    if (!dryRun) {
      await query(`
        INSERT INTO public.ingest_job_health (
          job_name, last_success_at, last_failure_at, consecutive_failures, last_error, last_result, updated_at
        ) VALUES ($1, CASE WHEN $3::text IS NULL THEN now() END,
          CASE WHEN $3::text IS NOT NULL THEN now() END,
          CASE WHEN $3::text IS NULL THEN 0 ELSE 1 END, $3, $2::jsonb, now())
        ON CONFLICT (job_name) DO UPDATE SET
          last_success_at = COALESCE(EXCLUDED.last_success_at, public.ingest_job_health.last_success_at),
          last_failure_at = COALESCE(EXCLUDED.last_failure_at, public.ingest_job_health.last_failure_at),
          consecutive_failures = CASE WHEN EXCLUDED.last_error IS NULL THEN 0
            ELSE public.ingest_job_health.consecutive_failures + 1 END,
          last_error = EXCLUDED.last_error,
          last_result = COALESCE(public.ingest_job_health.last_result,'{}'::jsonb) || EXCLUDED.last_result,
          updated_at = now()
        WHERE (COALESCE((public.ingest_job_health.last_result->>'lastCreatedAt')::timestamptz,'-infinity'),
               COALESCE((public.ingest_job_health.last_result->>'lastTransactionId')::bigint,0))
          <= (($2::jsonb->>'lastCreatedAt')::timestamptz,($2::jsonb->>'lastTransactionId')::bigint)
      `, [JOB_NAME, JSON.stringify(result), failure]);
    }
    return NextResponse.json({ ok, dryRun, ...result }, { status: ok ? 200 : 500 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!dryRun) {
      await query(
        `INSERT INTO public.ingest_job_health (
          job_name, last_failure_at, consecutive_failures, last_error, updated_at
        ) VALUES ($1, NOW(), 1, $2, NOW())
        ON CONFLICT (job_name) DO UPDATE SET
          last_failure_at = EXCLUDED.last_failure_at,
          consecutive_failures = public.ingest_job_health.consecutive_failures + 1,
          last_error = EXCLUDED.last_error,
          updated_at = NOW()`,
        [JOB_NAME, message.slice(0, 1000)],
      ).catch(() => undefined);
    }
    return NextResponse.json({ ok: false, dryRun, error: "Transaction alert job failed" }, { status: 500 });
  }
}
