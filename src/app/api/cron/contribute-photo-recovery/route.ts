// Recover legacy pending uploads and retry interrupted publications.
// Vercel cron (CRON_SECRET) only. A bounded, idempotent, safety-gated batch;
// family-safe photos publish, genuine safety uncertainty remains in review.
import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { PHOTO_TYPES, PLAYER_ID, type PhotoPurpose } from '@/lib/contribute';
import { assetUrl, promoteUpload, sha256ForStagedPhoto, type UploadRow } from '@/lib/contributeServer';
import { CONTRIBUTE_MODERATION_POLICY_VERSION, moderatePhoto } from '@/lib/contributeModeration';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';
const BATCH = 6;

type Pending = UploadRow & { uploaded_at: string; sha256: string | null };
type Details = {
  note?: string | null;
  season?: { year?: number; team?: string; label?: string } | null;
  playerName?: string | null;
  currentSeason?: boolean;
  moderation?: { decision?: string; checked_at?: string; policy_version?: number };
  published_assets?: string[];
  [key: string]: unknown;
};

function parse(raw: string | null | undefined): Details {
  try { return JSON.parse(raw || '{}') as Details; } catch { return {}; }
}
function allowed(req: NextRequest) {
  return Boolean(process.env.CRON_SECRET && req.headers.get('authorization') === `Bearer ${process.env.CRON_SECRET}`);
}

export async function GET(req: NextRequest) {
  if (!allowed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    // Old uploads and interrupted safety checks are retried. A genuine
    // safety-review verdict under the current policy is left for a person.
    const { rows: pending } = await query<Pending>(
      `SELECT id::text, playerid, hsid, purpose, s3_key, date_taken, team_at_time,
              description, uploaded_at, sha256
         FROM media_upload WHERE status = 'pending'
          AND s3_key LIKE 'staging/contribute/%'
          AND (COALESCE((description::jsonb->'moderation'->>'checked_at'), '') = ''
            OR COALESCE((description::jsonb->'moderation'->>'policy_version')::int, 0) < $2
            OR (description::jsonb->'moderation'->>'decision' = 'approve'
                AND COALESCE(jsonb_array_length(CASE WHEN jsonb_typeof(description::jsonb->'published_assets') = 'array'
                  THEN description::jsonb->'published_assets' ELSE '[]'::jsonb END), 0) = 0))
         ORDER BY uploaded_at ASC LIMIT $1`,
      [BATCH, CONTRIBUTE_MODERATION_POLICY_VERSION]
    );
    const results: { id: string; outcome: string; detail?: string }[] = [];
    // Approved action photos created while cutout removal was unavailable
    // need their CURRENT timeline asset built too. Only repair the newest
    // approved image per player, never replay an older photo over a new one.
    const { rows: missingBackWeb } = await query<Pending>(
      `SELECT id,playerid,hsid,purpose,s3_key,date_taken,team_at_time,
          description,uploaded_at,sha256 FROM (
          SELECT DISTINCT ON (playerid)
            id::text,playerid,hsid,purpose,s3_key,date_taken,team_at_time,
            description,uploaded_at,sha256
          FROM media_upload m WHERE purpose='back_hero' AND status='approved'
          ORDER BY playerid,uploaded_at DESC
        ) latest WHERE uploaded_at > now()-interval '14 days'
          AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(latest.description::jsonb->'published_assets')='array'
              THEN latest.description::jsonb->'published_assets' ELSE '[]'::jsonb END
          ) asset WHERE asset.value IN ('players/back-web/' || latest.playerid || '.webp',
            'players/back-web/' || COALESCE(public.yat_id_for(latest.playerid::text), latest.playerid::text) || '.webp'))
        ORDER BY uploaded_at DESC LIMIT 2`
    );
    for (const item of missingBackWeb) {
      try {
        const details = parse(item.description);
        const written = await promoteUpload(item);
        await query(`UPDATE media_upload SET description=$2 WHERE id=$1
          AND status='approved'`, [item.id,
          JSON.stringify({...details,published_assets:Array.from(new Set([
            ...(details.published_assets||[]),...written
          ]))})]);
        results.push({id:item.id,outcome:'timeline-back-image-repaired'});
      } catch (error) {
        console.error('[contribute/recovery] approved back hero repair failed',item.id,error);
        results.push({id:item.id,outcome:'repair-failed'});
      }
    }
    // Repair the latest approved logo per destination when the old dedupe
    // path marked the upload approved without recording a published asset.
    const { rows: missingLogos } = await query<Pending>(
      `SELECT id,playerid,hsid,purpose,s3_key,date_taken,team_at_time,
          description,uploaded_at,sha256 FROM (
          SELECT DISTINCT ON (purpose, CASE WHEN purpose='school_logo' THEN hsid ELSE team_at_time END)
            id::text,playerid,hsid,purpose,s3_key,date_taken,team_at_time,
            description,uploaded_at,sha256
          FROM media_upload
          WHERE purpose IN ('school_logo','team_logo') AND status='approved'
          ORDER BY purpose, CASE WHEN purpose='school_logo' THEN hsid ELSE team_at_time END,
            uploaded_at DESC,id DESC
        ) latest
        WHERE latest.s3_key LIKE 'staging/contribute/%'
          AND latest.description::jsonb->'moderation'->>'decision'='approve'
          AND NOT COALESCE(latest.description::jsonb->'published_assets' ?
            CASE WHEN latest.purpose='school_logo' THEN 'schools/'||latest.hsid||'.png'
                 ELSE 'teams/'||latest.team_at_time||'.png' END,false)
          AND NOT EXISTS (
            SELECT 1 FROM media_upload newer WHERE newer.purpose=latest.purpose
              AND (CASE WHEN newer.purpose='school_logo' THEN newer.hsid=latest.hsid
                        ELSE newer.team_at_time=latest.team_at_time END)
              AND newer.status IN ('approved','pending')
              AND (newer.uploaded_at,newer.id::text)>(latest.uploaded_at,latest.id)
          )
        ORDER BY uploaded_at DESC LIMIT $1`, [BATCH]
    );
    for (const item of missingLogos) {
      try {
        const details = parse(item.description);
        const written = await promoteUpload(item);
        if (!written.length) throw new Error('Logo was not published');
        await query(`UPDATE media_upload SET description=$2 WHERE id=$1 AND status='approved'`,
          [item.id,JSON.stringify({...details,published_assets:written,logo_recovered_at:new Date().toISOString()})]);
        results.push({id:item.id,outcome:'logo-repaired'});
      } catch (error) {
        console.error('[contribute/recovery] approved logo repair failed',item.id,error);
        results.push({id:item.id,outcome:'logo-repair-failed'});
      }
    }
    for (const item of pending) {
      const details = parse(item.description);
      try {
        const purpose = item.purpose as PhotoPurpose;
        if (!PHOTO_TYPES.some((p) => p.id === purpose)) throw new Error('Unknown photo purpose');
        if (purpose === 'team_logo' && !/^\d+$/.test(item.team_at_time || '')) throw new Error('Missing team ID');
        if (purpose !== 'school_logo' && purpose !== 'team_logo' && purpose !== 'other_photo' && !PLAYER_ID.test(item.playerid)) throw new Error('Unknown player');
        const sha = item.sha256 || await sha256ForStagedPhoto(item.s3_key);
        if (!item.sha256) await query('UPDATE media_upload SET sha256 = $2 WHERE id = $1', [item.id, sha]);

        // Pre-existing uploads may be byte-identical: compute missing hashes
        // for older siblings before deciding; duplicate files never appear twice.
        const isLogo = purpose === 'school_logo' || purpose === 'team_logo';
        const { rows: siblings } = isLogo ? { rows: [] } : await query<Pending>(
          `SELECT id::text, playerid, hsid, purpose, s3_key, date_taken, team_at_time,
                  description, uploaded_at, sha256 FROM media_upload
             WHERE id <> $1 AND playerid = $2 AND purpose = $3 AND date_taken = $4::date
               AND status = 'approved'
             ORDER BY uploaded_at ASC LIMIT 20`,
          [item.id, item.playerid, item.purpose, item.date_taken]
        );
        let duplicateId: string | null = null;
        for (const sibling of siblings) {
          const otherHash = sibling.sha256 || await sha256ForStagedPhoto(sibling.s3_key);
          if (!sibling.sha256) await query('UPDATE media_upload SET sha256 = $2 WHERE id = $1', [sibling.id, otherHash]);
          if (otherHash === sha) { duplicateId = sibling.id; break; }
        }
        if (duplicateId) {
          const moderation = {
            decision: 'approve',
            checked_at: new Date().toISOString(),
            policy_version: CONTRIBUTE_MODERATION_POLICY_VERSION,
            description: `Duplicate of approved submission ${duplicateId}; already live.`,
          };
          await query("UPDATE media_upload SET status = 'approved', description = $2 WHERE id = $1",
            [item.id, JSON.stringify({ ...details, moderation, duplicate_of: duplicateId, published_assets: [] })]);
          results.push({ id: item.id, outcome: 'already-live' });
          continue;
        }
        const alreadyApprovedUnderCurrentPolicy = details.moderation?.decision === 'approve' && (details.moderation?.policy_version || 0) >= CONTRIBUTE_MODERATION_POLICY_VERSION;
        const verdict = alreadyApprovedUnderCurrentPolicy ? { decision: 'approve' as const, description: 'Previously safety-approved; retrying publication.', reason_for_fan: '' } : await moderatePhoto({
          imageUrl: assetUrl(item.s3_key) || '',
          purpose,
          playerName: details.playerName,
          season: details.season,
          note: details.note
        });
        if (!verdict) {
          // Keep policy_version below the current policy so the next cron run
          // retries the safety service instead of turning an outage into a
          // permanent human-review queue item.
          const moderation = { decision: 'review', checked_at: new Date().toISOString(), policy_version: 0, description: 'Automatic safety check unavailable; retry automatically.' };
          await query('UPDATE media_upload SET description = $2 WHERE id = $1',
            [item.id, JSON.stringify({ ...details, moderation })]);
          results.push({ id: item.id, outcome: 'ai-unavailable-held' });
          continue;
        }
        const moderation = { decision: verdict.decision, checked_at: new Date().toISOString(),
          policy_version: CONTRIBUTE_MODERATION_POLICY_VERSION,
          description: verdict.description, reason: verdict.reason_for_fan };
        if (verdict.decision === 'reject') {
          await query("UPDATE media_upload SET status = 'rejected', description = $2 WHERE id = $1",
            [item.id, JSON.stringify({ ...details, moderation })]);
          results.push({ id: item.id, outcome: 'rejected' });
        } else if (verdict.decision === 'review') {
          await query('UPDATE media_upload SET description = $2 WHERE id = $1',
            [item.id, JSON.stringify({ ...details, moderation })]);
          results.push({ id: item.id, outcome: 'review' });
        } else {
          // Persist review before an S3 write so retrying a partially
          // completed upload never quietly overwrites another asset.
          await query('UPDATE media_upload SET description = $2 WHERE id = $1',
            [item.id, JSON.stringify({ ...details, moderation })]);
          const publishPurpose = item.purpose === 'other_photo' && PLAYER_ID.test(item.playerid) ? 'timeline_hero' : item.purpose;
          const written = await promoteUpload({ ...item, purpose: publishPurpose, current_season: details.currentSeason });
          await query("UPDATE media_upload SET status = 'approved', description = $2 WHERE id = $1",
            [item.id, JSON.stringify({ ...details, moderation, published_assets: written })]);
          results.push({ id: item.id, outcome: 'published' });
        }
      } catch (error) {
        console.error('[contribute/recovery] item failed', item.id, error);
        results.push({ id: item.id, outcome: 'failed', detail: error instanceof Error ? error.message : 'Unknown failure' });
      }
    }
    return NextResponse.json({ ok: true, processed: results.length, results });
  } catch (error) {
    console.error('[contribute/recovery] failed', error);
    return NextResponse.json({ error: 'Recovery failed' }, { status: 500 });
  }
}
