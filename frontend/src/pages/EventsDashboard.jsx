import { useCallback, useContext, useEffect, useState } from 'react';
import { ArrowUpRight, CalendarPlus, LogOut, ScanLine } from 'lucide-react';
import http from '../api/http';
import { AuthContext } from '../context/auth-context';

export default function EventsDashboard() {
  const { user, logout } = useContext(AuthContext);
  const [events, setEvents] = useState([]);
  const [name, setName] = useState('');
  const [customMessage, setCustomMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [inviteForm, setInviteForm] = useState({});
  const [staffForm, setStaffForm] = useState({});
  const [shareLink, setShareLink] = useState('');
  const [eventDetails, setEventDetails] = useState({});
  const [detailsOpen, setDetailsOpen] = useState({});

  const loadEvents = useCallback(async () => {
    const { data } = await http.get('/events');
    setEvents(data.events);
  }, []);

  useEffect(() => {
    loadEvents().catch((error) => setNotice(error.response?.data?.error || 'Could not load events'));
  }, [loadEvents]);

  const createEvent = async (event) => {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      await http.post('/events', { name, customMessage });
      setName('');
      setCustomMessage('');
      await loadEvents();
      setNotice('Event created. You can now create invitations.');
    } catch (error) {
      setNotice(error.response?.data?.error || 'Could not create event');
    } finally {
      setBusy(false);
    }
  };

  const createInvitation = async (eventId) => {
    const form = inviteForm[eventId] ?? { contact: '', contactType: 'phone', guestLimit: 1 };
    setBusy(true);
    setNotice('');
    try {
      const payload = form.contactType === 'phone'
        ? { phone: form.contact, guestLimit: Number(form.guestLimit) }
        : { email: form.contact, guestLimit: Number(form.guestLimit) };
      const { data } = await http.post(`/events/${eventId}/invitations`, payload);
      const claimUrl = new URL('/claim', window.location.origin);
      claimUrl.searchParams.set('token', data.claim_token);
      const event = events.find((item) => item.id === eventId);
      const shareText = `${event?.custom_message ? `${event.custom_message}\n\n` : ''}Claim your invitation: ${claimUrl}`;
      setShareLink(shareText);
      try {
        await navigator.clipboard.writeText(shareText);
        setNotice(`Invitation created for ${form.contact}. Claim link copied. Share it privately.`);
      } catch {
        setNotice(`Invitation created for ${form.contact}. Copy the claim link below and share it privately.`);
      }
      setInviteForm((old) => ({ ...old, [eventId]: { ...form, contact: '' } }));
      await loadEvents();
    } catch (error) {
      setNotice(error.response?.data?.error || 'Could not create invitation');
    } finally {
      setBusy(false);
    }
  };

  const activateEvent = async (eventId) => {
    setBusy(true);
    try {
      await http.patch(`/events/${eventId}/status`, { status: 'active' });
      await loadEvents();
      setNotice('Event is active and can accept check-ins.');
    } catch (error) {
      setNotice(error.response?.data?.error || 'Could not activate event');
    } finally {
      setBusy(false);
    }
  };

  const assignStaff = async (eventId) => {
    const form = staffForm[eventId] ?? {};
    setBusy(true);
    try {
      await http.post(`/events/${eventId}/staff`, {
        userId: form.userId,
        role: form.role || 'scanner',
        deviceLabel: form.deviceLabel,
      });
      setNotice('Event role assigned. The team member can now open the scanner.');
      setStaffForm((old) => ({ ...old, [eventId]: { ...old[eventId], userId: '' } }));
    } catch (error) {
      setNotice(error.response?.data?.error || 'Could not assign staff role');
    } finally {
      setBusy(false);
    }
  };

  const loadEventDetails = async (eventId) => {
    setBusy(true);
    try {
      const [inviteResult, scanResult] = await Promise.all([
        http.get(`/events/${eventId}/invitations`),
        http.get(`/events/${eventId}/scans`),
      ]);
      setEventDetails((old) => ({ ...old, [eventId]: { invitations: inviteResult.data.invitations, scans: scanResult.data.scans } }));
      setDetailsOpen((old) => ({ ...old, [eventId]: true }));
    } catch (error) {
      setNotice(error.response?.data?.error || 'Could not load event details');
    } finally {
      setBusy(false);
    }
  };

  const revokeInvitation = async (eventId, invitationId) => {
    if (!window.confirm('Revoke this invitation and disable its QR/claim link?')) return;
    setBusy(true);
    try {
      await http.patch(`/invitations/${invitationId}/revoke`);
      await loadEventDetails(eventId);
      setNotice('Invitation revoked.');
    } catch (error) {
      setNotice(error.response?.data?.error || 'Could not revoke invitation');
    } finally {
      setBusy(false);
    }
  };

  const updateInvite = (eventId, field, value) => {
    setInviteForm((old) => ({
      ...old,
      [eventId]: { contact: '', contactType: 'phone', guestLimit: 1, ...old[eventId], [field]: value },
    }));
  };

  return (
    <main className="app-page px-0 pb-12">
      <div className="page-wrap">
        <header className="dashboard-topbar">
          <div className="brand-lockup"><span className="brand-mark"><ScanLine size={18} /></span> Event desk</div>
          <div className="flex items-center gap-2">
            <a href="/scanner" className="btn-secondary"><ScanLine size={16} /> Open scanner</a>
            <button onClick={logout} className="btn-secondary" aria-label="Sign out"><LogOut size={16} /><span className="hidden sm:inline">Sign out</span></button>
          </div>
        </header>

        <section className="flex flex-wrap items-end justify-between gap-5 py-10 sm:py-14">
          <div><span className="eyebrow">Your events · {events.length} event{events.length === 1 ? '' : 's'}</span><h1 className="mt-2 font-serif text-4xl font-medium tracking-tight sm:text-5xl">The guest list,<br className="hidden sm:block" /> under control.</h1><p className="mt-3 max-w-xl text-sm leading-6 text-slate-600">Build an event, send a private invite link, and keep every arrival moving smoothly.</p></div>
          <div className="rounded-full border border-[var(--line)] bg-white px-4 py-2 text-sm text-slate-600"><span className="mr-2 inline-block h-2 w-2 rounded-full bg-[var(--coral)]" />{user?.email || user?.phone}</div>
        </section>

        <section className="surface mb-8 overflow-hidden">
          <div className="grid md:grid-cols-[.7fr_1.3fr]">
            <div className="bg-[var(--pine)] p-6 text-white sm:p-8"><span className="eyebrow" style={{ color: '#e7c875' }}>Start with the occasion</span><h2 className="mt-3 font-serif text-3xl font-medium">Create an event</h2><p className="mt-2 text-sm leading-6 text-white/70">Set the tone now. You can activate the guest list when you’re ready.</p></div>
            <form onSubmit={createEvent} className="grid gap-4 p-6 sm:p-8 md:grid-cols-2">
            <label className="field-label">Event name
              <input required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} className="field mt-2" placeholder="Family wedding reception" />
            </label>
            <label className="field-label">Invitation message
              <input maxLength={2000} value={customMessage} onChange={(event) => setCustomMessage(event.target.value)} className="field mt-2" placeholder="A personal note for your guests" />
            </label>
            <button disabled={busy} className="btn-primary md:col-span-2"><CalendarPlus size={17} />{busy ? 'Saving…' : 'Create event'}</button>
            </form>
          </div>
        </section>

        {notice && <p role="status" className="notice mb-5">{notice}</p>}
        {shareLink && <div className="surface mb-5 break-all p-4 text-sm"><span className="eyebrow mr-2">Invitation link</span>{shareLink}</div>}

        <section className="grid gap-5 lg:grid-cols-2">
          {events.map((event) => {
            const form = inviteForm[event.id] ?? { contact: '', contactType: 'phone', guestLimit: 1 };
            return (
              <article key={event.id} className="event-card">
                <div className="mb-5 flex flex-wrap items-start justify-between gap-2">
                  <div><p className="eyebrow">{event.my_role} · {event.status}</p><h2 className="mt-2 font-serif text-2xl font-medium">{event.name}</h2>{event.custom_message && <p className="mt-2 text-sm text-slate-600">{event.custom_message}</p>}</div>
                  {event.my_role === 'host' && event.status === 'draft' && <button disabled={busy} onClick={() => activateEvent(event.id)} className="btn-secondary">Activate <ArrowUpRight size={15} /></button>}
                </div>
                {['host', 'manager'].includes(event.my_role) && <button onClick={() => detailsOpen[event.id] ? setDetailsOpen((old) => ({ ...old, [event.id]: false })) : loadEventDetails(event.id)} className="btn-secondary mb-4">{detailsOpen[event.id] ? 'Hide guest and scan log' : 'View guest and scan log'}</button>}
                {detailsOpen[event.id] && eventDetails[event.id] && <div className="mb-5 space-y-3 rounded-xl bg-[var(--paper)] p-3">
                  <div><p className="font-semibold">Invitations and groups</p>
                    {eventDetails[event.id].invitations.length === 0 ? <p className="text-sm text-slate-500">No invitations yet.</p> : eventDetails[event.id].invitations.map((invitation) => <div key={invitation.id} className="mt-2 rounded border bg-white p-3 text-sm">
                      <p><strong>{invitation.recipient_phone || invitation.recipient_email}</strong> · <span className="status-pill">{invitation.status}</span> · {invitation.invitation_members.length}/{invitation.guest_limit} guests</p>
                      {invitation.invitation_members.map((member) => <p key={member.id} className="ml-2 text-slate-600">{member.display_name}{member.checked_in_at ? ` · checked in ${new Date(member.checked_in_at).toLocaleTimeString()}` : ''}</p>)}
                      {['pending', 'claimed'].includes(invitation.status) && <button disabled={busy} onClick={() => revokeInvitation(event.id, invitation.id)} className="mt-2 text-xs font-semibold text-red-700 underline disabled:opacity-50">Revoke invitation</button>}
                    </div>)}
                  </div>
                  <div><p className="font-semibold">Latest scans</p>
                    {eventDetails[event.id].scans.length === 0 ? <p className="text-sm text-slate-500">No scan attempts yet.</p> : eventDetails[event.id].scans.map((scan) => <p key={scan.id} className="mt-1 break-all text-xs text-slate-700">{new Date(scan.scanned_at).toLocaleString()} · {scan.result} · {scan.device_label} · operator {scan.scanner_id}</p>)}
                  </div>
                </div>}
                {event.my_role === 'host' && <details className="mb-5 rounded-lg border p-3">
                  <summary className="cursor-pointer text-sm font-semibold">Assign scanner or manager</summary>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <input value={staffForm[event.id]?.userId ?? ''} onChange={(e) => setStaffForm((old) => ({ ...old, [event.id]: { ...old[event.id], userId: e.target.value } }))} placeholder="Team member account ID" className="field" />
                    <input value={staffForm[event.id]?.deviceLabel ?? ''} onChange={(e) => setStaffForm((old) => ({ ...old, [event.id]: { ...old[event.id], deviceLabel: e.target.value } }))} placeholder="Scanner label (e.g. North Gate iPad)" className="field" />
                    <select value={staffForm[event.id]?.role ?? 'scanner'} onChange={(e) => setStaffForm((old) => ({ ...old, [event.id]: { ...old[event.id], role: e.target.value } }))} className="field"><option value="scanner">Scanner</option><option value="manager">Manager</option></select>
                    <button disabled={busy || !staffForm[event.id]?.userId} onClick={() => assignStaff(event.id)} className="btn-primary disabled:opacity-40">Assign role</button>
                  </div>
                </details>}
                {['host', 'manager'].includes(event.my_role) && <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
                  <input value={form.contact} onChange={(e) => updateInvite(event.id, 'contact', e.target.value)} placeholder={form.contactType === 'phone' ? '+country code and phone' : 'guest@example.com'} className="field" />
                  <select value={form.contactType} onChange={(e) => updateInvite(event.id, 'contactType', e.target.value)} className="field"><option value="phone">Phone invite</option><option value="email">Email invite</option></select>
                  <label className="field-label flex items-center gap-3 rounded-xl border border-[var(--line)] px-3 py-2">Guest limit
                    <input type="number" min="1" max="100" value={form.guestLimit} onChange={(e) => updateInvite(event.id, 'guestLimit', e.target.value)} className="field w-20 px-2" />
                  </label>
                  <button disabled={busy || !form.contact.trim()} onClick={() => createInvitation(event.id)} className="btn-primary sm:col-span-3"><ArrowUpRight size={16} />Create invitation and copy link</button>
                </div>}
              </article>
            );
          })}
          {events.length === 0 && <p className="surface p-7 text-center text-slate-600 lg:col-span-2">No events yet. Create the first one above to start issuing invitations.</p>}
        </section>
      </div>
    </main>
  );
}
