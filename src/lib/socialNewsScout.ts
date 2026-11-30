import 'server-only';
import { writerQuery as query } from '@/lib/dbWriter';
import { canonicalInstagramPostUrl, instagramPostKey } from '@/lib/socialNewsScoutRules';
import { evaluateInstagramNews, scoutModelAvailable } from '@/lib/socialNewsScoutJudge';
import { SCOUT_POLICY_VERSION, postIsFresh, findAlumniCandidates, captionHandles, captionNamePhrases,
  approvedNews, newsApprovalIssue, reviewableNews, verifiedSchoolSubject, scoutHeadline,namedCommitmentLead,
  type ScoutPlayer,type ScoutPost,type ScoutDecision } from '@/lib/socialNewsScoutPolicy';

type Existing={hsid:string|null;yatid:string|null;url:string};
type NewsContext={hsid:string;yatid:string|null;title:string;published_at:string};
export type ScoutReport={
  scanned:number;signals:number;matched:number;alreadyCovered:number;published:number;previewCandidates:number;
  unresolved:number;failures:number;aiReviewed:number;ignored:number;alreadyEvaluated:number;aiUnavailable:number;
  activeRoster:number;noRosterSubject:number;reviewQueued:number;schoolPublished:number;playerPublished:number;
  availablePosts:number;schoolSources:number;tournamentSchoolSources:number;registeredSources:number;
};
const MAX_AI_PER_RUN=20,MAX_PUBLISH_PER_RUN=10,MAX_BATCH=60;
const key=(hsid:string|null,yatid:string|null,url:string)=>{
  const code=instagramPostKey(url);return code?(yatid||(hsid?'school:'+hsid:'unresolved'))+':'+code:null;
};
const clean=(s:string,n:number)=>String(s||'').replace(/[<>\r\n]/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
const notePayload=(p:ScoutPost,d:ScoutDecision,issue:string|null)=>({
  kind:'clip',title:clean(d.headline,170),source:'social_scout',postId:p.id,sourceHandle:p.handle,
  originalPublishedAt:p.published_at,category:d.category,confidence:d.confidence,subjectKind:d.subject_kind,
  subjectName:clean(d.subject_name,150),collegeName:clean(d.college_name,150),evidence:d.evidence.slice(0,700),
  captionExcerpt:(p.caption||'').slice(0,700),approvalIssue:issue,policyVersion:SCOUT_POLICY_VERSION
});
export async function scoutSocialNews({dryRun=false}:{dryRun?:boolean}={}):Promise<ScoutReport>{
  const report:ScoutReport={scanned:0,signals:0,matched:0,alreadyCovered:0,published:0,previewCandidates:0,
    unresolved:0,failures:0,aiReviewed:0,ignored:0,alreadyEvaluated:0,aiUnavailable:0,activeRoster:0,
    noRosterSubject:0,reviewQueued:0,schoolPublished:0,playerPublished:0,availablePosts:0,schoolSources:0,
    tournamentSchoolSources:0,registeredSources:0};
  // A legacy HSID allowlist is now a controlled preview selector, not a production scope restriction.
  const configured=dryRun?[...new Set((process.env.SOCIAL_NEWS_SCOUT_HSIDS||'').split(',').map(x=>x.trim()).filter(x=>/^\d+$/.test(x)))]:[];
  const audit=async(p:ScoutPost,outcome:string,subject:string|null,metadata:Record<string,unknown>={})=>{
    if(dryRun)return;
    await query("INSERT INTO fan_activity(firebase_uid,action,playerid,hsid,yatid,details) VALUES('system:social-news-scout','social_news_scout_evaluated',$1,$2,$3,$4::jsonb)",
      [p.playerid,p.hsid,p.yatid,JSON.stringify({policyVersion:SCOUT_POLICY_VERSION,postId:p.id,outcome,subjectYatId:subject,
        sourceHandle:p.handle,sourceUrl:p.permalink,originalPublishedAt:p.published_at,...metadata})]);
  };
  try{
    const coverage=await query<{registered:number;schools:number;tournament:number}>(
      "SELECT count(*)::int registered,count(DISTINCT s.hsid) FILTER(WHERE s.owner_type='school')::int schools,"+
      "count(DISTINCT s.hsid) FILTER(WHERE s.owner_type='school' AND ss.\"1024_microsites\" IS NOT NULL)::int tournament "+
      "FROM social_sources s LEFT JOIN school_success ss ON ss.hsid::text=s.hsid WHERE s.platform='instagram' AND s.status='active'");
    report.registeredSources=coverage.rows[0]?.registered||0;
    report.schoolSources=coverage.rows[0]?.schools||0;
    report.tournamentSchoolSources=coverage.rows[0]?.tournament||0;
    const availability=await query<{available:number;evaluated:number}>(
      "SELECT count(*)::int available,count(*) FILTER(WHERE EXISTS(SELECT 1 FROM fan_activity a WHERE a.firebase_uid='system:social-news-scout' "+
      "AND a.action='social_news_scout_evaluated' AND a.details->>'policyVersion'=$1 AND a.details->>'postId'=p.id::text "+
      "AND a.created_at>=now()-interval '10 days'))::int evaluated "+
      "FROM social_posts p JOIN social_sources s ON s.id=p.social_source_id WHERE s.platform='instagram' AND s.status='active' "+
      "AND s.external_account_id IS NOT NULL AND p.permalink IS NOT NULL AND p.published_at>=now()-interval '7 days' "+
      "AND p.published_at<=now()+interval '5 minutes' AND (cardinality($2::text[])=0 OR s.hsid=ANY($2::text[]))",[SCOUT_POLICY_VERSION,configured]);
    report.availablePosts=availability.rows[0]?.available||0;report.alreadyEvaluated=availability.rows[0]?.evaluated||0;
    // Every eligible recent source post can reach AI. Completed rows are removed BEFORE LIMIT.
    const posts=await query<ScoutPost>(
      "SELECT p.id::text,s.hsid,s.playerid::text,s.yatid,s.owner_type,s.authorization_type,"+
      "CASE WHEN s.owner_type='school' AND ss.microsite_url IS NOT NULL THEN ss.hsname END AS school_name,"+
      "s.handle,p.permalink,p.caption,p.published_at::text,p.thumbnail_url FROM social_posts p JOIN social_sources s ON s.id=p.social_source_id "+
      "LEFT JOIN school_success ss ON ss.hsid::text=s.hsid WHERE s.platform='instagram' AND s.status='active' AND s.external_account_id IS NOT NULL "+
      "AND p.permalink IS NOT NULL AND p.published_at>=now()-interval '7 days' AND p.published_at<=now()+interval '5 minutes' "+
      "AND (cardinality($2::text[])=0 OR s.hsid=ANY($2::text[])) AND NOT EXISTS (SELECT 1 FROM fan_activity a "+
      "WHERE a.firebase_uid='system:social-news-scout' AND a.action='social_news_scout_evaluated' AND a.details->>'policyVersion'=$1 "+
      "AND a.details->>'postId'=p.id::text AND a.created_at>=now()-interval '10 days') "+
      "ORDER BY (COALESCE(p.caption,'') ~* 'commit|signing|signed|signs with') DESC,(ss.\"1024_microsites\" IS NOT NULL) DESC,p.published_at ASC,p.id ASC LIMIT $3",
      [SCOUT_POLICY_VERSION,configured,MAX_BATCH]);
    if(!posts.rows.length)return report;
    const owners=[...new Set(posts.rows.map(p=>p.yatid).filter(Boolean))],
      names=[...new Set(posts.rows.flatMap(p=>captionNamePhrases(p.caption)))],
      handles=[...new Set(posts.rows.flatMap(p=>captionHandles(p.caption)))];
    // Batch exact-name and YAT/verified handle lookups across the full card universe.
    const roster=await query<ScoutPlayer>(
      "WITH wanted AS MATERIALIZED (SELECT f.* FROM flip_card_front_stage f WHERE f.yatid IS NOT NULL AND "+
      "(f.yatid=ANY($1::text[]) OR trim(regexp_replace(lower(coalesce(f.first_name,'')||' '||coalesce(f.last_name,'')),'[^a-z0-9]+',' ','g'))=ANY($2::text[]) "+
      "OR EXISTS(SELECT 1 FROM social_sources s WHERE s.yatid=f.yatid AND s.platform='instagram' AND s.status='active' AND s.owner_type='player' "+
      "AND coalesce(s.authorization_type,'') !~* '(team|school|club|organization|league)_account' AND lower(s.handle)=ANY($3::text[])))) "+
      "SELECT DISTINCT ON(f.yatid) f.yatid,f.playerid::text AS legacy_playerid,CASE WHEN ss.microsite_url IS NOT NULL THEN f.hsid::text END AS hsid,"+
      "f.first_name,f.last_name,f.current_team_name,f.status_label,ss.hsname AS school_name,"+
      "ARRAY(SELECT DISTINCT l.hsid::text FROM yat_school_links l WHERE l.yatid=f.yatid) AS school_hsids,"+
      "ARRAY(SELECT DISTINCT lower(s.handle) FROM social_sources s WHERE s.yatid=f.yatid AND s.platform='instagram' AND s.status='active' "+
      "AND s.owner_type='player' AND coalesce(s.authorization_type,'') !~* '(team|school|club|organization|league)_account') AS handles "+
      "FROM wanted f LEFT JOIN school_success ss ON ss.hsid::text=f.hsid::text ORDER BY f.yatid,(ss.microsite_url IS NOT NULL) DESC,f.hsid",
      [owners,names,handles]);
    report.activeRoster=roster.rows.length; // compatibility field now counts candidate rows of every status
    const codes=posts.rows.map(p=>instagramPostKey(p.permalink)).filter(Boolean);
    const [articles,tips,context]=await Promise.all([
      query<Existing>("SELECT hsid,yatid,url FROM news_articles WHERE substring(url from 'instagram[.]com/(?:p|reel)/([A-Za-z0-9_-]+)')=ANY($1::text[])",[codes]),
      query<Existing>("SELECT matched_hsid AS hsid,matched_yatid AS yatid,article_url AS url FROM news_tip_queue WHERE substring(article_url from 'instagram[.]com/(?:p|reel)/([A-Za-z0-9_-]+)')=ANY($1::text[])",[codes]),
      query<NewsContext>("SELECT hsid,yatid,title,published_at::text FROM news_articles WHERE (yatid=ANY($1::text[]) OR (yatid IS NULL AND hsid=ANY($2::text[]))) AND verification_status='VERIFIED' AND published_at>=now()-interval '30 days' ORDER BY published_at DESC LIMIT 600",
        [roster.rows.map(p=>p.yatid),posts.rows.filter(p=>p.owner_type==='school').map(p=>p.hsid).filter(Boolean)])
    ]);
    const covered=new Set(articles.rows.map(x=>key(x.hsid,x.yatid,x.url)).filter(Boolean)),
      queued=new Set(tips.rows.map(x=>instagramPostKey(x.url)).filter(Boolean));
    for(const p of posts.rows){
      if(report.aiReviewed+report.aiUnavailable>=MAX_AI_PER_RUN||report.published>=MAX_PUBLISH_PER_RUN)break;
      report.scanned++;
      const url=canonicalInstagramPostUrl(p.permalink);
      if(!url||!postIsFresh(p.published_at)){await audit(p,'invalid_or_stale',null);continue;}
      const shortcode=instagramPostKey(url)!;
      if(queued.has(shortcode)){report.alreadyCovered++;await audit(p,'already_queued',null);continue;}
      const candidates=findAlumniCandidates(p,roster.rows);
      if(!candidates.length)report.noRosterSubject++;
      const previousNews=context.rows.filter(n=>candidates.some(c=>c.yatid===n.yatid)||(p.owner_type==='school'&&n.yatid===null&&n.hsid===p.hsid))
        .slice(0,16).map(n=>({title:n.title,published_at:n.published_at}));
      let d=scoutModelAvailable()?await evaluateInstagramNews({post:p,candidates,previousNews}):null;
      const lead=namedCommitmentLead(p.caption);
      if(d)report.aiReviewed++;else report.aiUnavailable++;
      // Strong named caption signal is a review lead, even when AI overlooks it.
      // Never override a model's safety or duplicate objection, never auto-publish this fallback.
      if(lead&&(!d||(d.decision==='ignore'&&d.family_safe&&!d.duplicate))){
        d={decision:'review',subject_kind:'commitment',subject_yatid:'',subject_name:lead.name,subject_school_hsid:'',
          college_name:'',category:'commitment',confidence:0.8,headline:lead.name+' — college commitment lead',
          summary:'The source reports a college baseball commitment by '+lead.name+'. Verify the school and college.',
          evidence:lead.evidence,reason:'Explicit named caption; review required',family_safe:true,duplicate:false};
      }
      if(!d){report.failures++;continue;}
      if(d.decision!=='ignore')report.signals++;
      const issue=newsApprovalIssue(d,candidates,p);
      const meta={approvalIssue:issue,aiReason:d.reason.slice(0,700),category:d.category,confidence:d.confidence,
        headline:d.headline.slice(0,200),evidence:d.evidence.slice(0,600)};
      const player=d.subject_kind==='player'?candidates.find(c=>c.yatid===d.subject_yatid):undefined;
      const hsid=player?.hsid||(verifiedSchoolSubject(d,p)?p.hsid:null);
      const name=player?(player.first_name+' '+player.last_name).trim():clean(d.subject_name,150);
      if(!approvedNews(d,candidates,p)){
        if(reviewableNews(d,candidates,p)){
          report.unresolved++;
          if(dryRun){report.previewCandidates++;report.reviewQueued++;continue;}
          try{
            const result=await query<{id:string}>(
              "INSERT INTO news_tip_queue(intake_source,sender_name,sender_role,raw_player_name,matched_playerid,matched_yatid,matched_hsid,matched_confidence,article_url,notes,status) "+
              "SELECT 'social_scout','YAT?STATS AI News Scout','system',$1,$2,$3,$4,$5,$6,$7,'needs_review' WHERE NOT EXISTS "+
              "(SELECT 1 FROM news_tip_queue t WHERE substring(t.article_url from 'instagram[.]com/(?:p|reel)/([A-Za-z0-9_-]+)')=$8) RETURNING id::text",
              [name||null,player?.legacy_playerid||null,player?.yatid||null,hsid,d.confidence,url,JSON.stringify(notePayload(p,d,issue)),shortcode]);
            if(result.rows.length)report.reviewQueued++;else report.alreadyCovered++;
            queued.add(shortcode);
            await audit(p,result.rows.length?'needs_review':'already_queued',player?.yatid||null,meta);
          }catch(error){report.failures++;console.error('[social-news-scout] review write failed',{postId:p.id,error:String(error)});}
          continue;
        }
        report.ignored++;await audit(p,'ignored',player?.yatid||null,meta);continue;
      }
      const unique=key(hsid,player?.yatid||null,url);
      if(!hsid||!unique){report.failures++;continue;}
      if(covered.has(unique)){report.alreadyCovered++;await audit(p,'already_covered',player?.yatid||null);continue;}
      report.matched++;
      if(dryRun){report.previewCandidates++;continue;}
      const headline=player?scoutHeadline(player,d.headline):clean(d.headline,170),summary=clean(d.summary,700),notes=notePayload(p,d,null);
      try{
        const result=await query<{uuid:string}>(
          "WITH created_story AS (INSERT INTO news_articles(uuid,playerid,yatid,player_name,hsid,title,source,published_at,url,image_url,display_image_url,image_verification_status,snippet,local_recap,discovery_source,verification_status,verification_reason,newsworthiness,raw_payload) "+
          "SELECT md5('social_scout:'||COALESCE($2::text,'school:'||$3::text)||':'||$4::text),$5,$2,$6,$3,$7,'instagram.com',p.published_at,$8,p.thumbnail_url,p.thumbnail_url,"+
          "CASE WHEN p.thumbnail_url IS NULL THEN 'FALLBACK_PLAYER' ELSE 'SOURCE_VERIFIED' END,$9,$9,'social_scout','VERIFIED','AI verified a source-grounded hometown baseball update','NORMAL',$10::jsonb "+
          "FROM social_posts p WHERE p.id=$1::bigint AND p.published_at>=now()-interval '7 days' AND NOT EXISTS(SELECT 1 FROM news_articles n WHERE "+
          "(CASE WHEN $2::text IS NOT NULL THEN n.yatid=$2 ELSE n.yatid IS NULL AND n.hsid=$3 END) AND substring(n.url from 'instagram[.]com/(?:p|reel)/([A-Za-z0-9_-]+)')=$4) "+
          "AND NOT EXISTS(SELECT 1 FROM news_tip_queue t WHERE substring(t.article_url from 'instagram[.]com/(?:p|reel)/([A-Za-z0-9_-]+)')=$4) "+
          "ON CONFLICT(uuid) DO NOTHING RETURNING uuid),recorded_tip AS (INSERT INTO news_tip_queue(intake_source,sender_name,sender_role,raw_player_name,matched_playerid,matched_yatid,matched_hsid,matched_confidence,article_url,notes,status,promoted_news_uuid) "+
          "SELECT 'social_scout','YAT?STATS AI News Scout','system',$6,$5,$2,$3,$11,$8,$12,'published',story.uuid FROM created_story story ON CONFLICT DO NOTHING RETURNING id) SELECT uuid FROM created_story",
          [p.id,player?.yatid||null,hsid,shortcode,player?.legacy_playerid||null,player?name:null,headline,url,summary,
            JSON.stringify({...notes,socialPostId:p.id,originalUrl:url}),d.confidence,JSON.stringify(notes)]);
        if(result.rows.length){report.published++;if(player)report.playerPublished++;else report.schoolPublished++;}
        else report.alreadyCovered++;
        covered.add(unique);queued.add(shortcode);
        await audit(p,result.rows.length?'published':'already_covered',player?.yatid||null,meta);
      }catch(error){report.failures++;console.error('[social-news-scout] post publish failed',{postId:p.id,error:String(error)});}
    }
    return report;
  }finally{
    if(!dryRun){try{await query("INSERT INTO fan_activity(firebase_uid,action,hsid,details) VALUES('system:social-news-scout','social_news_scout_run',NULL,$1::jsonb)",
      [JSON.stringify({policyVersion:SCOUT_POLICY_VERSION,...report,completedAt:new Date().toISOString()})]);}
      catch(error){report.failures++;console.error('[social-news-scout] heartbeat audit failed',error);}}
    console.info('[social-news-scout] scan complete',report);
  }
}
