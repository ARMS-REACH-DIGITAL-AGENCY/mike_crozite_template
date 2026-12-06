'use client';
import { useState, type FormEvent } from 'react';
import { auth } from '@/lib/firebase';

export default function SponsorDemoForm({ hsid, schoolName }: { hsid: string; schoolName: string }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);

  async function send(form: FormData) {
    setBusy(true); setNotice(null);
    try {
      await auth.authStateReady?.();
      const token = await auth.currentUser?.getIdToken().catch(() => '');
      form.set('hsid', hsid);
      const res = await fetch('/api/contribute/sponsor-demo', { method:'POST', credentials:'include', headers: token ? {'x-firebase-token':token} : {}, body:form });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Demo could not be saved.');
      setNotice({error:false, text: body.sprid ? body.sprid + ' published to ' + schoolName + '. Open the school galleries to see it.' : 'Demo removed from ' + schoolName + '.'});
    } catch (error) {
      setNotice({error:true,text:error instanceof Error ? error.message : 'Demo could not be saved.'});
    } finally { setBusy(false); }
  }

  const publish = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    data.set('action', 'publish');
    void send(data);
  };
  const remove = () => {
    const data = new FormData();
    data.set('action', 'remove');
    void send(data);
  };

  return <form onSubmit={publish}>
    <div className="ycd-label">Sponsor demo · {schoolName}</div>
    <p className="ycd-muted ycd-small">Name is all you need. Add a message and link or finished 5x7 front and back artwork. Publishing replaces this school&apos;s previous demo only. Fans will see a DEMO badge.</p>
    <div className="ycd-field"><label className="ycd-label" htmlFor="sprName">Sponsor name</label><input id="sprName" name="name" maxLength={80} required placeholder="Business name" /></div>
    <div className="ycd-field"><label className="ycd-label" htmlFor="sprMessage">Back message (optional)</label><textarea id="sprMessage" name="message" maxLength={140} rows={3} /></div>
    <div className="ycd-field"><label className="ycd-label" htmlFor="sprLink">Website / call to action (optional)</label><input id="sprLink" name="destination" type="url" placeholder="https://" /></div>
    <div className="ycd-field"><label className="ycd-label" htmlFor="sprFront">Front artwork (optional)</label><input id="sprFront" name="front" type="file" accept="image/jpeg,image/png,image/webp" /></div>
    <div className="ycd-field"><label className="ycd-label" htmlFor="sprBack">Back artwork (optional)</label><input id="sprBack" name="back" type="file" accept="image/jpeg,image/png,image/webp" /></div>
    <p className="ycd-muted ycd-small">5x7 portrait; JPG, PNG or WebP; 1.5 MB max per side.</p>
    <div className="ycd-actions"><button type="submit" className="ycd-btn ycd-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Publish demo'}</button><button type="button" className="ycd-btn" disabled={busy} onClick={remove}>Remove demo</button></div>
    {notice && <div role={notice.error ? 'alert' : 'status'} className={notice.error ? 'ycd-error' : 'ycd-muted'}>{notice.text}</div>}
  </form>;
}
