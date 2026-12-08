'use client';
// Photo Contribution > SPONSOR LOGO (Pete, Dec 8 2026). Pick a sponsor by its
// canonical ID, choose a logo, see it on the splash's black background, tick
// "Use on Splash Screen" to send it to every school assigned to that sponsor.
// Splash schools: add a school (it takes turns with any sponsor already there)
// or remove one with ✕.
import { useEffect, useState } from 'react';
import { auth } from '@/lib/firebase';
import { sponsorImageMime } from '@/lib/prepareSponsorImage';
import ContributeSearch from '@/components/yatstats/ContributeSearch';
import type { ContributeSchool } from '@/lib/contribute';

type Entry = { id: string; name: string };
type Detail = {
  id: string; name: string;
  splash: { linked: boolean; logoUrl: string; schools: { hsid: string; name: string | null }[] };
  library: { url: string; width: number; height: number; useOnSplash: boolean; createdAt: string }[];
};

async function call(path: string, body?: FormData) {
  await auth.authStateReady?.();
  const token = await auth.currentUser?.getIdToken().catch(() => '');
  const res = await fetch('/api/contribute/sponsor-logo' + path, { method: body ? 'POST' : 'GET', credentials: 'include', cache: 'no-store', headers: token ? { 'x-firebase-token': token } : {}, body });
  const data = await res.json();
  if (!res.ok || data.allowed === false) throw Error(data.error || 'Administrator permission required.');
  return data;
}

const onBlack = { background: '#000', display: 'grid', placeItems: 'center', padding: 16, minHeight: 140 } as const;

export default function SponsorLogoForm({ initialFile = null, hubSchool = null }: { initialFile?: File | null; hubSchool?: ContributeSchool | null }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Entry[]>([]);
  const [sponsor, setSponsor] = useState<Detail | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [splash, setSplash] = useState(false);
  const [canPublish, setCanPublish] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const fail = (error: unknown) => setNotice({ error: true, text: error instanceof Error ? error.message : String(error) });

  useEffect(() => {
    let live = true;
    const timer = window.setTimeout(() => {
      call('?q=' + encodeURIComponent(query)).then(d => { if (live) { setResults(d.sponsors || []); setCanPublish(Boolean(d.canPublish)); } }).catch(e => { if (live) fail(e); });
    }, 200);
    return () => { live = false; window.clearTimeout(timer); };
  }, [query]);
  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // The picture already chosen in step 1 of Photo Contribution, if any.
  useEffect(() => { if (initialFile) void choose(initialFile); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function load(id: string) {
    setBusy(true); setNotice(null);
    try { const d = await call('?id=' + encodeURIComponent(id)); setSponsor(d.sponsor); setCanPublish(Boolean(d.canPublish)); }
    catch (e) { fail(e); } finally { setBusy(false); }
  }
  async function choose(next: File | null) {
    setNotice(null);
    if (!next) { setFile(null); return; }
    if (next.size > 4 * 1024 * 1024) { setFile(null); fail(Error('Use a logo up to 4 MB.')); return; }
    const mime = sponsorImageMime(new Uint8Array(await next.slice(0, 12).arrayBuffer()));
    if (!mime) { setFile(null); fail(Error('Use a PNG, WebP or JPG logo.')); return; }
    setFile(next);
  }
  async function save() {
    if (!sponsor || !file) return;
    setBusy(true); setNotice(null);
    try {
      const body = new FormData();
      body.set('id', sponsor.id); body.set('splash', String(splash)); body.set('logo', file);
      const d = await call('', body);
      setSponsor(d.sponsor); setFile(null);
      setNotice({ error: false, text: d.onSplash
        ? `Saved. ${sponsor.id}'s logo now shows on the splash of its ${d.schools} school${d.schools === 1 ? '' : 's'}.`
        : d.splashRequested
          ? `Saved to ${sponsor.id}'s logo library. This sponsor has no splash schools, so no splash changed.`
          : `Saved to ${sponsor.id}'s logo library. Splash screens unchanged.` });
    } catch (e) { fail(e); } finally { setBusy(false); }
  }

  async function schoolChange(action: 'add-school' | 'remove-school', hsid: string) {
    if (!sponsor) return;
    setBusy(true); setNotice(null);
    try {
      const body = new FormData();
      body.set('id', sponsor.id); body.set('action', action); body.set('hsid', hsid);
      const d = await call('', body);
      if (d.sponsor) setSponsor(d.sponsor);
      setNotice({ error: false, text: d.text });
    } catch (e) { fail(e); } finally { setBusy(false); }
  }

  const schools = sponsor?.splash.schools || [];
  const hasLogo = Boolean(sponsor && (sponsor.splash.logoUrl || sponsor.library.length));
  return <div className="ycd-sponsor-manager" data-testid="sponsor-logo-form">
    <div className="ycd-label">Sponsor Logo</div>
    <div className="ycd-field">
      <label className="ycd-label" htmlFor="slSearch">Sponsor (name or Sponsor ID#)</label>
      <input id="slSearch" value={query} onChange={e => setQuery(e.target.value)} placeholder="SPR000034 or Barro's" />
      <div style={{ maxHeight: 180, overflowY: 'auto' }}>{results.map(item => <button key={item.id} type="button" className="ycd-btn" disabled={busy} style={{ display: 'block', width: '100%', textAlign: 'left', marginBottom: 3 }} onClick={() => void load(item.id)}>{item.id} · {item.name}</button>)}</div>
    </div>
    {sponsor && <>
      <div className="ycd-label">{sponsor.id} · {sponsor.name}</div>
      <div className="ycd-field" data-testid="sponsor-logo-schools">
        <div className="ycd-label">Splash schools ({schools.length})</div>
        {schools.length ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{schools.map(s => <span key={s.hsid} className="ycd-chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, border: '1px solid #444', borderRadius: 12, padding: '2px 8px' }}>{s.name || s.hsid}<button type="button" className="ycd-link" aria-label={`Remove ${s.name || s.hsid}`} disabled={busy || !canPublish} onClick={() => void schoolChange('remove-school', s.hsid)}>✕</button></span>)}</div>
          : <p className="ycd-muted ycd-small">No splash schools are assigned to this sponsor.</p>}
        {canPublish && (hasLogo
          ? <>
              <div className="ycd-muted ycd-small" style={{ marginTop: 6 }}>Add a school. It takes turns with any sponsor already on that school.</div>
              {hubSchool && !schools.some(s => s.hsid === hubSchool.hsid) && <button type="button" className="ycd-btn" disabled={busy} onClick={() => void schoolChange('add-school', hubSchool.hsid)}>Add {hubSchool.name}</button>}
              <ContributeSearch mode="school" onSchool={s => void schoolChange('add-school', s.hsid)} />
            </>
          : <p className="ycd-muted ycd-small">Upload a logo below first, then add its schools.</p>)}
      </div>
      {sponsor.splash.logoUrl && <div className="ycd-field"><div className="ycd-muted ycd-small">Current splash logo</div><div style={onBlack}><img src={sponsor.splash.logoUrl} alt={sponsor.name + ' current logo'} style={{ maxWidth: '70%', maxHeight: 120 }} /></div></div>}
      <div className="ycd-field">
        <label className="ycd-label" htmlFor="slLogo">Sponsor logo {sponsor.splash.logoUrl ? '(upload or replace)' : ''}</label>
        <input key={sponsor.id} id="slLogo" type="file" accept="image/png,image/webp,image/jpeg" onChange={e => void choose(e.target.files?.[0] || null)} />
        <p className="ycd-muted ycd-small">Transparent PNG reads best on the black splash. Saved at its own size and shape.</p>
      </div>
      {preview && <div className="ycd-field"><div className="ycd-muted ycd-small">Preview on the splash background</div><div style={onBlack}><img src={preview} alt="New logo preview" style={{ maxWidth: '70%', maxHeight: 160 }} /></div></div>}
      <label style={{ display: 'block', margin: '8px 0' }}><input type="checkbox" checked={splash} onChange={e => setSplash(e.target.checked)} /> Use on Splash Screen{schools.length ? ` (${schools.length} schools)` : ''}</label>
      <button type="button" className="ycd-btn ycd-btn-primary" disabled={!file || !canPublish || busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button>
      {!canPublish && <p className="ycd-muted ycd-small">This environment cannot publish. Open the live <a href="https://hamilton.az.yatstats.com">YAT?STATS website</a> to save sponsor logos.</p>}
      {sponsor.library.length > 0 && <div className="ycd-field"><div className="ycd-muted ycd-small">Logo library</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{sponsor.library.map(l => <div key={l.url} style={{ ...onBlack, minHeight: 0, padding: 6, width: 84 }} title={new Date(l.createdAt).toLocaleString()}><img src={l.url} alt="" style={{ maxWidth: 72, maxHeight: 72 }} /><span className="ycd-small" style={{ color: '#ccc' }}>{l.useOnSplash ? 'splash' : 'library'}</span></div>)}</div>
      </div>}
    </>}
    {notice && <div role={notice.error ? 'alert' : 'status'} className={notice.error ? 'ycd-error' : 'ycd-muted'}>{notice.text}</div>}
  </div>;
}
