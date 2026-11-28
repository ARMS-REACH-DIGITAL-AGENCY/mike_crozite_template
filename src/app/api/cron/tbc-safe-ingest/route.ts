import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { parseTbcPlayersBody } from "@/lib/tbcPlayerCsv";
import { sanitizeError, sendIngestAlert } from "@/lib/ingestAlerts";
import { SAFE_2026_BLANK_STATUS_RECOVERY_SQL, SAFE_2026_STAGE_TEAM_RECOVERY_SQL } from "@/lib/officialLevels";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

// This cron mutates landing and canonical stats tables, so it must use the
// dedicated writer connection rather than the app's read-only player pool.
const databaseUrl = process.env.DATABASE_URL;

const pool = new Pool({
  connectionString: databaseUrl,
  ssl: { rejectUnauthorized: false },
});

const FEEDS = {
  players: {
    url: "https://www.thebaseballcube.com/data/feed/yatstats/players/?pw=yattbc",
    landingTable: "public.tbc_players_landing_latest",
    targetTable: "public.tbc_players_raw",
  },
  batting: {
    url: "https://www.thebaseballcube.com/data/feed/yatstats/batting/?pw=yattbc",
    landingTable: "public.tbc_batting_landing_latest",
    targetTable: "public.tbc_batting_2026_season_raw",
  },
  pitching: {
    url: "https://www.thebaseballcube.com/data/feed/yatstats/pitching/?pw=yattbc",
    landingTable: "public.tbc_pitching_landing_latest",
    targetTable: "public.tbc_pitching_2026_season_raw",
  },
} as const;

type FeedKey = keyof typeof FEEDS;
const JOB_NAME = "tbc_safe_ingest";

function isAuthorized(req: NextRequest): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;

  const bearer = req.headers.get("authorization") || "";
  const token = bearer.startsWith("Bearer ") ? bearer.slice(7) : "";
  const qp = req.nextUrl.searchParams.get("secret") || "";

  return token === expected || qp === expected;
}

function quoteIdent(value: string): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}

function splitQualifiedTableName(value: string): { schema: string; table: string } {
  const [schema, table] = value.split(".");
  if (!schema || !table) {
    throw new Error(`Expected qualified table name, got: ${value}`);
  }
  return { schema, table };
}

function normalizeHeader(value: string): string {
  return String(value || "")
    .trim()
    .replace(/^\uFEFF/, "")
    .replace(/\s+/g, "_")
    .replace(/[^\w]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase()
    .replace(/^2b$/, "dbl")
    .replace(/^3b$/, "tpl");
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      continue;
    }

    if (ch === ",") {
      row.push(cell);
      cell = "";
      continue;
    }

    if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }

    if (ch === "\r") continue;

    cell += ch;
  }

  row.push(cell);
  if (row.length > 1 || row[0] !== "") rows.push(row);
  return rows;
}

async function fetchCsvRows(url: string): Promise<{ headers: string[]; rows: string[][]; rejects: Array<{sourceRow:number;playerid:string;reason:string;rawLine:string}>; sourceRows?: number; uniquePlayerIds?: number; validRows?: number }> {
  const res = await fetch(url, {
    cache: "no-store",
    headers: {
      "User-Agent": "Mozilla/5.0 YATSTATS Vercel Cron",
      Accept: "text/csv,text/plain,text/html,*/*",
      Referer: "https://www.thebaseballcube.com/",
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
    },
  });

  let body = await res.text();
  const contentType = res.headers.get("content-type") || "";
  const preview = body.slice(0, 500).replace(/\s+/g, " ").trim();

  if (!res.ok) {
    throw new Error(`Fetch failed ${res.status} ${res.statusText}: ${preview}`);
  }

  const lowerBody = body.slice(0, 4000).toLowerCase();
  const lowerType = contentType.toLowerCase();

  const clearlyBlocked =
    lowerBody.includes("cloudflare") ||
    lowerBody.includes("forbidden") ||
    lowerBody.includes("access denied") ||
    lowerBody.includes("just a moment") ||
    lowerBody.includes("checking your browser");

  if (clearlyBlocked) {
    throw new Error(`TBC returned blocked/challenge HTML. content-type=${contentType}. preview=${preview}`);
  }

  const looksLikeTbcHtmlWrappedCsv =
    lowerType.includes("text/html") &&
    lowerBody.includes("playerid") &&
    (lowerBody.includes("<br") || lowerBody.includes("\\u003cbr"));

  if (looksLikeTbcHtmlWrappedCsv) {
    body = body
      .replace(/\\u003cbr\\u003e/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/?html[^>]*>/gi, "")
      .replace(/<\/?body[^>]*>/gi, "")
      .replace(/<\/?pre[^>]*>/gi, "")
      .replace(/<[^>]+>/g, "")
      .trim();
  } else if (lowerType.includes("text/html")) {
    throw new Error(`TBC returned HTML instead of CSV. content-type=${contentType}. preview=${preview}`);
  }

  if (url.includes("/players/")) {
    // Strict physical-line parser; never treat an invalid quote as a new line.
    // Return counts only; canonical Players writes are explicitly paused.
    return parseTbcPlayersBody(body, false);
  }
  const parsed = parseCsv(body);
  if (!parsed.length) throw new Error(`Empty CSV feed: ${url}`);
  const headers = parsed[0].map(normalizeHeader);
  if (!headers.includes("playerid") || headers.length > 200) {
    throw new Error(`Invalid TBC stats header. preview=${preview}`);
  }
  return { headers, rows: parsed.slice(1).filter(r => r.some(v => String(v || "").trim() !== "")), rejects: [] };
}

async function recreateLandingTable(
  client: any,
  qualifiedTable: string,
  headers: string[],
): Promise<void> {
  const { schema, table } = splitQualifiedTableName(qualifiedTable);

  await client.query(`create schema if not exists ${quoteIdent(schema)}`);
  await client.query(`drop table if exists ${quoteIdent(schema)}.${quoteIdent(table)}`);

  const colsSql = headers.map((h) => `${quoteIdent(h)} text`).join(", ");
  await client.query(`
    create table ${quoteIdent(schema)}.${quoteIdent(table)} (
      ${colsSql}
    )
  `);
}

async function insertLandingRows(
  client: any,
  qualifiedTable: string,
  headers: string[],
  rows: string[][],
): Promise<number> {
  if (!rows.length) return 0;

  const { schema, table } = splitQualifiedTableName(qualifiedTable);
  const colsSql = headers.map(quoteIdent).join(", ");
  const batchSize = 500;
  let inserted = 0;

  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = rows.slice(start, start + batchSize);
    const values: any[] = [];
    const tuples: string[] = [];

    for (const row of batch) {
      const padded = headers.map((_, idx) => (row[idx] ?? "").trim());
      const placeholders: string[] = [];

      for (const value of padded) {
        values.push(value === "" ? null : value);
        placeholders.push(`$${values.length}`);
      }

      tuples.push(`(${placeholders.join(", ")})`);
    }

    await client.query(
      `
      insert into ${quoteIdent(schema)}.${quoteIdent(table)} (${colsSql})
      values ${tuples.join(", ")}
      `,
      values,
    );

    inserted += batch.length;
  }

  return inserted;
}

async function getTargetColumns(client: any, qualifiedTable: string): Promise<string[]> {
  const { schema, table } = splitQualifiedTableName(qualifiedTable);
  const { rows } = await client.query(
    `
    select column_name
    from information_schema.columns
    where table_schema = $1
      and table_name = $2
    order by ordinal_position
    `,
    [schema, table],
  );
  return rows.map((r: any) => r.column_name);
}

async function replaceTargetFromLanding(
  client: any,
  landingTable: string,
  targetTable: string,
  landingHeaders: string[],
): Promise<number> {
  const targetCols = await getTargetColumns(client, targetTable);
  const commonCols = targetCols.filter((c) => landingHeaders.includes(c));

  if (!commonCols.length) {
    throw new Error(`No common columns between ${landingTable} and ${targetTable}`);
  }

  const quotedCols = commonCols.map(quoteIdent).join(", ");
  await client.query(`truncate table ${targetTable}`);
  await client.query(`
    insert into ${targetTable} (${quotedCols})
    select ${quotedCols}
    from ${landingTable}
  `);

  const { rows } = await client.query(`select count(*)::text as count from ${targetTable}`);
  return Number(rows[0]?.count || 0);
}

async function mergePlayersFromLanding(
  client: any,
  landingTable: string,
  targetTable: string,
  landingHeaders: string[],
): Promise<number> {
  const targetCols = await getTargetColumns(client, targetTable);
  const commonCols = targetCols.filter((c) => landingHeaders.includes(c));

  if (!commonCols.includes("playerid")) {
    throw new Error(`No common playerid column between ${landingTable} and ${targetTable}`);
  }

  const updateCols = commonCols.filter((c) => c !== "playerid");

  if (updateCols.length) {
    const assignments = updateCols
      .map((c) => `${quoteIdent(c)} = l.${quoteIdent(c)}`)
      .join(", ");

    await client.query(`
      update ${targetTable} as t
      set ${assignments}
      from ${landingTable} as l
      where t.playerid::text = l.playerid::text
        and l.playerid is not null
        and trim(l.playerid::text) <> ''
    `);
  }

  const quotedCols = commonCols.map(quoteIdent).join(", ");

  await client.query(`
    insert into ${targetTable} (${quotedCols})
    select ${quotedCols}
    from ${landingTable} as l
    where l.playerid is not null
      and trim(l.playerid::text) <> ''
      and not exists (
        select 1
        from ${targetTable} as t
        where t.playerid::text = l.playerid::text
      )
  `);

  const { rows } = await client.query(`select count(*)::text as count from ${targetTable}`);
  return Number(rows[0]?.count || 0);
}

async function syncOneFeed(client: any, feed: Exclude<FeedKey,"players">) {
  const cfg = FEEDS[feed];
  const { headers, rows, rejects } = await fetchCsvRows(cfg.url);
  if (rejects.length) {
    // Persist full source lines for supervised identity-safe correction.
    // This quarantine table never changes canonical player identities.
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.tbc_player_feed_row_quarantine (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        captured_at timestamptz NOT NULL DEFAULT now(),
        playerid text,
        source_row integer NOT NULL,
        reason text NOT NULL,
        raw_line text NOT NULL
      )
    `);
    for (const r of rejects) {
      await client.query(
        `INSERT INTO public.tbc_player_feed_row_quarantine (playerid, source_row, reason, raw_line)
         VALUES ($1, $2, $3, $4)`,
        [r.playerid, r.sourceRow, r.reason, r.rawLine],
      );
    }
  }
  await recreateLandingTable(client, cfg.landingTable, headers);
  const insertedRows = await insertLandingRows(client, cfg.landingTable, headers, rows);

  // This helper handles ONLY 2026 stats. Players are captured and validated
  // separately; promoting their raw records requires a controlled release.
  // Identity holds intentionally suppress specific source lines in the canonical
  // BEFORE INSERT trigger. Keep every valid source line in landing; account for
  // exactly those held keys (not an arbitrary count tolerance).
  const { rows: counts } = await client.query(`
    SELECT count(*)::int AS landing_rows,
           count(*) FILTER (WHERE EXISTS (
             SELECT 1 FROM public.tbc_stat_line_holds h
              WHERE h.playerid=l.playerid::text AND h.year=l.year::text
                AND h.teamid=l.teamid::text AND h.stat_type=$1
           ))::int AS held_rows
      FROM ${cfg.landingTable} l`, [feed]);
  const landingRows = Number(counts[0].landing_rows);
  const heldRows = Number(counts[0].held_rows);
  if (landingRows !== insertedRows) {
    throw new Error(`${feed} landing count mismatch: expected ${insertedRows}, stored ${landingRows}`);
  }
  const targetRows = await replaceTargetFromLanding(client, cfg.landingTable, cfg.targetTable, headers);

  return {
    feed,
    downloadedRows: rows.length + rejects.length,
    insertedRows,
    targetRows,
    landingRows,
    heldRows,
    quarantinedRows: rejects.length,
    quarantinedPlayerIds: rejects.map((r) => r.playerid),
  };
}

// Every player identified in the TBC players feed with a resolvable high
// school must have a flip_card_front_stage row - that row is what the whole
// site checks for before it will render a card at all (see
// src/app/embed/player-card/[playerId]/page.tsx). Nothing else in this
// pipeline ever creates that row, only updates existing ones, so without
// this step a new player can appear in tbc_players_raw forever and never
// get a card. Runs after the players feed sync, inside the same
// transaction, so a new player never has more than one ingest cycle's
// delay before getting a baseline row.
//
// Identity guard: a new TBC id is held back, not given a card, when
//   - the YAT Registry already says who he is (his TBC id is attached to a
//     person whose card is under another key), or
//   - his school already has a card with the same first and last name
//     under an id TBC doesn't own (a YAT id like YAT000001).
// The second is how Madden Pezzorello got two cards: TBC's 384172 arrived
// after YAT000001 was built by hand. A held player also gets a
// player_hsid_exclusion row (source 'tbc_identity_guard'), which drops him
// from player_hsids - so no roster shows him, and he is held once, not
// again every night. He is listed in the job result and sent to the ingest
// alert webhook for review. If he turns out to be a different person,
// release him with a yat_registry_rejections row (source 'tbc', his TBC
// id, the other card's YAT id) and delete the exclusion row; he gets his
// own card on the next run. Same-name pairs
// between two TBC ids are left alone - TBC keeps its own ids apart, and a
// father and son can share a name at the same school.
type HeldBaselinePlayer = {
  tbc_playerid: string;
  hsid: string;
  name: string;
  reason: "crosswalk" | "same_name_yat_card";
  matched_playerid: string;
};

async function ensureFlipCardBaselineRows(
  client: any,
): Promise<{ created: number; held: HeldBaselinePlayer[] }> {
  // TBC lists 72 schools twice under separate HSIDs. The source school
  // text is identical, but the school-key resync deliberately refuses two
  // candidates, leaving their new players without a searchable card.
  // Canonical rule (Pete, Nov 23): lower HSID wins for verified exact
  // duplicate-school pairs. Preserve TBC source IDs and YAT person IDs.
  // This link is created before the existing identity-safe card publisher;
  // the publisher still holds conflicting identities for review.
  await client.query(`
    WITH unlinked AS MATERIALIZED (
      SELECT p.playerid, public.yat_id_for(p.playerid::text) AS yatid,
             public.school_key_norm(p.high_school) AS school_key
      FROM public.tbc_players_raw p
      WHERE NOT EXISTS (
        SELECT 1 FROM public.yat_school_links l
        WHERE l.source='tbc' AND l.source_player_id=p.playerid::text
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.flip_card_front_stage f
        WHERE f.playerid=p.playerid::text
           OR f.yatid=public.yat_id_for(p.playerid::text)
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.player_hsid_exclusion e WHERE e.playerid=p.playerid::text
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.tbc_flip_card_publication_holds h
        WHERE h.playerid=p.playerid::text
      )
    ),
    pair_matches AS (
      SELECT u.playerid, u.yatid, MIN(k.hsid) AS canonical_hsid
      FROM unlinked u
      JOIN public.school_source_keys k
        ON k.source='tbc' AND k.source_key=u.school_key
      JOIN public.tbc_schools_raw s ON s.hsid=k.hsid
      WHERE u.yatid IS NOT NULL
      GROUP BY u.playerid, u.yatid
      HAVING COUNT(DISTINCT k.hsid)=2
         AND COUNT(DISTINCT (s.hsname, s.hslocation))=1
    )
    INSERT INTO public.yat_school_links
      (source,source_player_id,hsid,yatid,method)
    SELECT 'tbc',playerid,canonical_hsid,yatid,'school_key_match'
    FROM pair_matches
    ON CONFLICT DO NOTHING
  `);

  const { rows } = await client.query(`
    with candidates as (
      select distinct ph.playerid, ph.hsid::text as hsid, t.firstname, t.lastname
      from public.player_hsids ph
      join public.tbc_players_raw t on t.playerid = ph.playerid
      left join public.flip_card_front_stage f on f.playerid = ph.playerid
      -- YAT key step 8: one card per person. A card keyed by his YAT ID (or
      -- by another of his numbers) is his card, so he is not card-less.
      left join public.yat_registry_ids r
        on r.source = 'tbc' and r.source_id = ph.playerid::text
      where ph.hsid is not null
        and f.playerid is null
        and not exists (
          select 1 from public.flip_card_front_stage fy
          where r.yatid is not null and fy.yatid = r.yatid
        )
    ),
    checked as (
      select c.*,
        -- His TBC number already belongs to a person with a card under
        -- another key (YAT Registry).
        (
          select fx.playerid::text
          from public.yat_registry_ids x
          join public.flip_card_front_stage fx on fx.yatid = x.yatid
          where x.source = 'tbc'
            and x.source_id = c.playerid::text
            and fx.playerid::text <> c.playerid::text
          limit 1
        ) as crosswalk_playerid,
        (
          select e.playerid::text
          from public.flip_card_front_stage e
          where e.hsid::text = c.hsid
            and e.playerid::text <> c.playerid::text
            and regexp_replace(lower(coalesce(c.lastname, '')), '[^a-z]', '', 'g') <> ''
            and regexp_replace(lower(coalesce(e.first_name, '')), '[^a-z]', '', 'g')
              = regexp_replace(lower(coalesce(c.firstname, '')), '[^a-z]', '', 'g')
            and regexp_replace(lower(coalesce(e.last_name, '')), '[^a-z]', '', 'g')
              = regexp_replace(lower(coalesce(c.lastname, '')), '[^a-z]', '', 'g')
            and not exists (
              select 1 from public.tbc_players_raw tt where tt.playerid::text = e.playerid::text
            )
            -- Reviewed and found to be a different person.
            and not exists (
              select 1 from public.yat_registry_rejections r
              where r.source = 'tbc'
                and r.source_id = c.playerid::text
                and r.yatid = e.yatid
            )
          limit 1
        ) as yat_match_playerid
      from candidates c
    ),
    excluded as (
      insert into public.player_hsid_exclusion (playerid, hsid, reason, source)
      select playerid::text, hsid,
             'Held for identity review: ' ||
               case when crosswalk_playerid is not null
                    then 'crosswalk names ' || crosswalk_playerid
                    else 'same name as ' || yat_match_playerid || ' at this school' end,
             'tbc_identity_guard'
      from checked
      where crosswalk_playerid is not null
         or yat_match_playerid is not null
      on conflict do nothing
      returning playerid
    ),
    inserted as (
      insert into public.flip_card_front_stage (playerid, hsid, display_name, first_name, last_name)
      select playerid, hsid,
             trim(coalesce(firstname, '') || ' ' || coalesce(lastname, '')),
             firstname, lastname
      from checked
      where crosswalk_playerid is null
        and yat_match_playerid is null
      on conflict (playerid) do nothing
      returning playerid
    )
    select
      (select count(*)::int from inserted) as created,
      coalesce(
        (
          select json_agg(json_build_object(
            'tbc_playerid', playerid::text,
            'hsid', hsid,
            'name', trim(coalesce(firstname, '') || ' ' || coalesce(lastname, '')),
            'reason', case when crosswalk_playerid is not null then 'crosswalk' else 'same_name_yat_card' end,
            'matched_playerid', coalesce(crosswalk_playerid, yat_match_playerid)
          ) order by hsid, lastname, firstname)
          from checked
          where crosswalk_playerid is not null
             or yat_match_playerid is not null
        ),
        '[]'::json
      ) as held
  `);
  return { created: Number(rows[0]?.created || 0), held: rows[0]?.held || [] };
}

async function ensureIngestHealthTable(client: any): Promise<void> {
  await client.query(`
    create table if not exists public.ingest_job_health (
      job_name text primary key,
      last_success_at timestamptz,
      last_failure_at timestamptz,
      consecutive_failures integer not null default 0,
      last_error text,
      last_result jsonb,
      updated_at timestamptz not null default now()
    )
  `);
}

async function getConsecutiveFailures(client: any): Promise<number> {
  const { rows } = await client.query(
    `select consecutive_failures from public.ingest_job_health where job_name = $1`,
    [JOB_NAME],
  );
  return Number(rows[0]?.consecutive_failures || 0);
}

async function recordIngestSuccess(client: any, result: unknown): Promise<void> {
  await client.query(
    `
      insert into public.ingest_job_health (
        job_name, last_success_at, consecutive_failures, last_error, last_result, updated_at
      ) values ($1, now(), 0, null, $2::jsonb, now())
      on conflict (job_name) do update set
        last_success_at = excluded.last_success_at,
        consecutive_failures = 0,
        last_error = null,
        last_result = excluded.last_result,
        updated_at = now()
    `,
    [JOB_NAME, JSON.stringify(result)],
  );
}

async function recordIngestPartial(client: any, summary: unknown, rejected: number): Promise<void> {
  const message = `INCOMPLETE_PLAYERS_FEED: ${rejected} source rows quarantined; import is PARTIAL`;
  await client.query(`
    INSERT INTO public.ingest_job_health
      (job_name, last_failure_at, consecutive_failures, last_error, last_result, updated_at)
    VALUES ($1, now(), 1, $2, $3::jsonb, now())
    ON CONFLICT (job_name) DO UPDATE SET
      last_failure_at = excluded.last_failure_at,
      consecutive_failures = public.ingest_job_health.consecutive_failures + 1,
      last_error = excluded.last_error,
      last_result = excluded.last_result,
      updated_at = now()
  `, [JOB_NAME, message, JSON.stringify(summary)]);
}

async function recordIngestFailure(client: any, error: unknown): Promise<number | null> {
  const safeError = sanitizeError(error);
  const { rows } = await client.query(
    `
      insert into public.ingest_job_health (
        job_name, last_failure_at, consecutive_failures, last_error, updated_at
      ) values ($1, now(), 1, $2, now())
      on conflict (job_name) do update set
        last_failure_at = excluded.last_failure_at,
        consecutive_failures = public.ingest_job_health.consecutive_failures + 1,
        last_error = excluded.last_error,
        updated_at = now()
      returning consecutive_failures
    `,
    [JOB_NAME, safeError],
  );
  return Number(rows[0]?.consecutive_failures || 0);
}

function validateResults(results: Array<{ feed: FeedKey; downloadedRows: number; insertedRows: number; targetRows: number; heldRows?: number; quarantinedRows: number }>) {
  for (const result of results) {
    if (result.downloadedRows <= 0 || (result.feed !== "players" && result.insertedRows <= 0)) {
      throw new Error(`${result.feed} feed was empty; canonical tables were not changed`);
    }
    // Prevent an incomplete Players feed being reported as a success.
    // The complete 2026-11-03 source was independently verified at 208,427 IDs.
    if (result.feed === "players" && result.downloadedRows < 208427) {
      throw new Error("INCOMPLETE_PLAYERS_FEED: received " + result.downloadedRows +
        " rows, expected at least 208427; import transaction rolled back");
    }

    if (result.feed !== "players") {
      const held = result.heldRows ?? 0;
      const expected = result.insertedRows - held;
      if (held < 0 || expected <= 0 || result.downloadedRows !== result.insertedRows + result.quarantinedRows || result.targetRows !== expected) {
        throw new Error(`${result.feed} count mismatch: downloaded=${result.downloadedRows}, landing=${result.insertedRows}, quarantined=${result.quarantinedRows}, held=${held}, expected=${expected}, canonical=${result.targetRows}`);
      }
    }
  }
}


// Professional current-team assignments come only from authoritative rosters.
// Never infer one from season statistics during Baseball Cube ingestion.

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  if (!databaseUrl) {
    console.error("[tbc-safe-ingest] Missing DATABASE_URL");
    try {
      await sendIngestAlert({
        event: "yatstats_ingest_failed",
        job: JOB_NAME,
        occurredAt: new Date().toISOString(),
        error: "DATABASE_URL is not configured",
      });
    } catch (alertError) {
      console.error("[tbc-safe-ingest] failed to send alert", {
        message: sanitizeError(alertError),
      });
    }
    return NextResponse.json(
      { ok: false, error: "database connection is not configured" },
      { status: 500 },
    );
  }

  let client: any;
  let auditClient: any;
  let auditRunId: string | null = null;
  let previousFailures = 0;
  let auditResults: Array<{feed:FeedKey;downloadedRows:number;insertedRows:number;targetRows:number;quarantinedRows:number}> = [];

  try {
    client = await pool.connect();
    await ensureIngestHealthTable(client);
    previousFailures = await getConsecutiveFailures(client);
    // A separate connection persists run evidence even after a rollback.
    auditClient = await pool.connect();
    const auditStarted = await auditClient.query(`
      INSERT INTO public.tbc_ingest_runs
        (ingest_run_id, feed_type, started_at, status, row_count, valid_count, invalid_count)
      VALUES ($1::uuid, 'players', now(), 'running', 0, 0, 0)
      RETURNING ingest_run_id
    `, [randomUUID()]);
    auditRunId = String(auditStarted.rows[0].ingest_run_id);
    // Source fetch/validation happens before opening the write transaction.
    const capture = await fetchCsvRows(FEEDS.players.url);
    if (capture.uniquePlayerIds === undefined || capture.sourceRows === undefined || capture.validRows === undefined) {
      throw new Error("Full Players source validation failed");
    }
    if (capture.rejects.length > 50) throw new Error("Abnormally many malformed Players source rows");
    const results: Array<{
      feed: FeedKey; downloadedRows: number; insertedRows: number; targetRows: number;
      quarantinedRows: number; quarantinedPlayerIds?: string[];
      heldRows?: number; landingRows?: number;
      uniquePlayerIds?: number; promotedToRaw?: boolean; status?: string;
    }> = [
      { feed: "players" as const,
        downloadedRows: capture.sourceRows,
        uniquePlayerIds: capture.uniquePlayerIds,
        insertedRows: 0, targetRows: 0, quarantinedRows: capture.rejects.length,
        promotedToRaw: false, status: "capture_only" }
    ];
    // Write transaction covers only 2026 batting/pitching + existing-stage updates.
    // Do not expand production raw players / flip cards before performance gates.
    await client.query("begin");
    results.push(await syncOneFeed(client, "batting"));
    results.push(await syncOneFeed(client, "pitching"));
    auditResults = results;
    validateResults(results);
    // New Team IDs are ALWAYS retained in the raw TBC feeds. Reconcile them
    // separately; never insert fabricated PRO records into the canonical map
    // or promote incomplete teams into a flip-card current assignment.
    const { rows: discoveryRows } = await client.query(
      "SELECT * FROM public.refresh_tbc_teamid_reconciliation_queue()"
    );
    const teamIdDiscovery = discoveryRows[0] ?? null;

    const baseline = await ensureFlipCardBaselineRows(client);
    const newFlipCardRows = baseline.created;
    const collegeToIndyCorrected = 0; // Pro assignments never come from TBC season totals.
    const { rows: activatedRows } = await client.query(SAFE_2026_BLANK_STATUS_RECOVERY_SQL);
    const participantsRecovered = Number(activatedRows[0]?.activated || 0);
    const { rows: classifiedRows } = await client.query(SAFE_2026_BLANK_STATUS_RECOVERY_SQL);
    const previouslyUnclassifiedActivated = Number(classifiedRows[0]?.activated || 0);
    const { rows: recoveredRows } = await client.query(SAFE_2026_STAGE_TEAM_RECOVERY_SQL);
    const safeTeamIdsRecovered = Number(recoveredRows[0]?.recovered || 0);
    const heldForIdentityReview = baseline.held;

    const quarantinedRows = capture.rejects.length;
    const resultSummary = { results, teamIdDiscovery, newFlipCardRows, collegeToIndyCorrected, previouslyUnclassifiedActivated, safeTeamIdsRecovered, heldForIdentityReview };
    // Full source was validated, but NO Players data was promoted.
    await recordIngestSuccess(client, { ...resultSummary,
      playersCapture: { sourceUniqueIds: capture.uniquePlayerIds,
        sourceRows: capture.sourceRows, validRows: capture.validRows,
        quarantinedRows, quarantinedPlayerIds: capture.rejects.map(x => x.playerid),
        promotedToRaw: false, status: "capture_only" } });

    await client.query("commit");
    // Optional post-commit activity refresh: isolated until release approval.
    // Do not retry already-committed source feeds on a derived-index failure.
    let activityRefresh: { players: number; corrected: number; activated: number } | null = null;
    let activityRefreshError: string | null = null;
    if (process.env.YATSTATS_TBC_DAILY_OVERLAY_REFRESH === "true") {
      try {
        const { rows: refreshed } = await client.query(
          "SELECT players FROM public.prepare_tbc_verified_2026_participation()"
        );
        // Drain both bounded, resumable update queues instead of silently
        // leaving everyone after the first 2,000 players stale until tomorrow.
        // A hard limit prevents a bad feed from monopolizing cron runtime.
        const drain = async (sql: string, label: string): Promise<number> => {
          let total = 0;
          for (let batch = 0; batch < 16; batch++) {
            const { rows } = await client.query(sql);
            const changed = Number(rows[0]?.n || 0);
            total += changed;
            if (changed < 2000) return total;
          }
          throw new Error(`Post-commit ${label} queue exceeds 32,000 rows; resume on next scheduled run`);
        };
        const correctedCount = await drain(
          "SELECT public.reconcile_auto_retired_2026_batch(2000) AS n",
          "automatic retirement correction",
        );
        const activatedCount = await drain(
          "SELECT public.reconcile_pending_tbc_2026_batch(2000) AS n",
          "pending 2026 participation",
        );
        activityRefresh = {
          players: Number(refreshed[0]?.players || 0),
          corrected: correctedCount,
          activated: activatedCount,
        };
      } catch (error) {
        activityRefreshError = sanitizeError(error);
        console.error("[tbc-safe-ingest] post-commit activity refresh failed", activityRefreshError);
        try {
          await sendIngestAlert({
            event: "yatstats_ingest_failed", job: "tbc_post_commit_activity_refresh",
            occurredAt: new Date().toISOString(), error: activityRefreshError,
          });
        } catch (alertError) {
          console.error("[tbc-safe-ingest] refresh alert failed", sanitizeError(alertError));
        }
      }
    }
    if (auditClient && auditRunId) {
      await auditClient.query(`
        UPDATE public.tbc_ingest_runs
        SET finished_at=now(), status=$2, row_count=$3, valid_count=$4, invalid_count=$5,
            error_message=$6
        WHERE ingest_run_id=$1
      `, [auditRunId, "succeeded",
          capture.sourceRows, capture.validRows,
          quarantinedRows, "CAPTURE_ONLY: source verified but not promoted to tbc_players_raw or flip_card_front_stage; quarantined IDs: " + capture.rejects.map(x => x.playerid).join(",")]);
    }

    if (heldForIdentityReview.length > 0) {
      console.warn("[tbc-safe-ingest] held new TBC players for identity review", heldForIdentityReview);
      try {
        await sendIngestAlert({
          event: "yatstats_identity_review",
          job: JOB_NAME,
          occurredAt: new Date().toISOString(),
          details: { heldForIdentityReview },
        });
      } catch (alertError) {
        console.error("[tbc-safe-ingest] failed to send identity review alert", {
          message: sanitizeError(alertError),
        });
      }
    }

    if (previousFailures > 0) {
      try {
        await sendIngestAlert({
          event: "yatstats_ingest_recovered",
          job: JOB_NAME,
          occurredAt: new Date().toISOString(),
          consecutiveFailures: previousFailures,
          details: { results },
        });
      } catch (alertError) {
        console.error("[tbc-safe-ingest] failed to send recovery alert", {
          message: sanitizeError(alertError),
        });
      }
    }

    return NextResponse.json({
      ok: true,
      partial: quarantinedRows > 0,
      promotedToRaw: false,
      auditRunId,
      ranAt: new Date().toISOString(),
      results,
      newFlipCardRows,
      activityRefresh,
      activityRefreshError,
      teamIdDiscovery,
      collegeToIndyCorrected,
      previouslyUnclassifiedActivated,
      safeTeamIdsRecovered,
      heldForIdentityReview,
    });
  } catch (error: any) {
    if (client) {
      try {
        await client.query("rollback");
      } catch {
        // The connection may have failed before a transaction was opened.
      }
    }

    if (auditClient && auditRunId) {
      try {
        const p = auditResults.find((r) => r.feed === "players");
        await auditClient.query(`
          UPDATE public.tbc_ingest_runs
          SET finished_at=now(), status='failed',
              row_count=$2,valid_count=$3,invalid_count=$4,error_message=$5
          WHERE ingest_run_id=$1
        `, [auditRunId,p?.downloadedRows||0,p?.insertedRows||0,p?.quarantinedRows||0,sanitizeError(error)]);
      } catch (auditError) {
        console.error("[tbc-safe-ingest] Could not retain failed-run audit", { message: sanitizeError(auditError) });
      }
    }
    let consecutiveFailures: number | null = null;
    if (client) {
      try {
        await ensureIngestHealthTable(client);
        consecutiveFailures = await recordIngestFailure(client, error);
      } catch (healthError) {
        console.error("[tbc-safe-ingest] could not record failed run", {
          message: sanitizeError(healthError),
        });
      }
    }

    console.error("[tbc-safe-ingest] sync failed", {
      message: sanitizeError(error),
      code: error?.code,
    });
    try {
      await sendIngestAlert({
        event: "yatstats_ingest_failed",
        job: JOB_NAME,
        occurredAt: new Date().toISOString(),
        consecutiveFailures,
        error: sanitizeError(error),
        details: { results: auditResults },
      });
    } catch (alertError) {
      console.error("[tbc-safe-ingest] failed to send alert", {
        message: sanitizeError(alertError),
      });
    }
    return NextResponse.json(
      {
        ok: false,
        error: sanitizeError(error),
      },
      { status: 500 },
    );
  } finally {
    auditClient?.release();
    client?.release();
  }
}
