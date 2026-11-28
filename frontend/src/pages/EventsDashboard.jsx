import { useCallback, useContext, useEffect, useState } from 'react';
import http from '../api/http';
import { AuthContext } from '../context/AuthContext';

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
    <main className="min-h-screen bg-slate-50 p-4 sm:p-8">
      <div className="mx-auto max-w-5xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-sm text-slate-500">Signed in as {user?.email || user?.phone}</p><p className="break-all text-xs text-slate-400">Account ID: {user?.id}</p><h1 className="text-3xl font-bold">Your events</h1></div>
          <div className="flex gap-2"><a href="/scanner" className="rounded-lg bg-indigo-600 px-4 py-2 text-white">Open scanner</a><button onClick={logout} className="rounded-lg border bg-white px-4 py-2">Sign out</button></div>
        </header>

        <section className="mb-8 rounded-2xl bg-white p-5 shadow-sm sm:p-7">
          <h2 className="mb-4 text-xl font-semibold">Create an event</h2>
          <form onSubmit={createEvent} className="grid gap-4 md:grid-cols-2">
            <label className="text-sm font-medium">Event name
              <input required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" placeholder="Family wedding reception" />
            </label>
            <label className="text-sm font-medium">Invitation message
              <input maxLength={2000} value={customMessage} onChange={(event) => setCustomMessage(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" placeholder="You're invited…" />
            </label>
            <button disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-3 font-semibold text-white disabled:opacity-50 md:col-span-2">{busy ? 'Saving…' : 'Create event'}</button>
          </form>
        </section>

        {notice && <p role="status" className="mb-5 rounded-lg bg-indigo-50 p-3 text-sm text-indigo-900">{notice}</p>}
        {shareLink && <div className="mb-5 break-all rounded-lg border bg-white p-3 text-sm"><span className="font-semibold">Claim link: </span>{shareLink}</div>}

        <section className="space-y-5">
          {events.map((event) => {
            const form = inviteForm[event.id] ?? { contact: '', contactType: 'phone', guestLimit: 1 };
            return (
              <article key={event.id} className="rounded-2xl bg-white p-5 shadow-sm sm:p-7">
                <div className="mb-5 flex flex-wrap items-start justify-between gap-2">
                  <div><h2 className="text-xl font-semibold">{event.name}</h2><p className="text-sm text-slate-500">Role: {event.my_role} · {event.status}</p>{event.custom_message && <p className="mt-2 text-sm">{event.custom_message}</p>}</div>
                  {event.my_role === 'host' && event.status === 'draft' && <button disabled={busy} onClick={() => activateEvent(event.id)} className="rounded-lg border px-3 py-2 text-sm">Activate event</button>}
                </div>
                {['host', 'manager'].includes(event.my_role) && <button onClick={() => detailsOpen[event.id] ? setDetailsOpen((old) => ({ ...old, [event.id]: false })) : loadEventDetails(event.id)} className="mb-4 rounded-lg border px-3 py-2 text-sm">{detailsOpen[event.id] ? 'Hide guest and scan log' : 'View guest and scan log'}</button>}
                {detailsOpen[event.id] && eventDetails[event.id] && <div className="mb-5 space-y-3 rounded-lg bg-slate-50 p-3">
                  <div><p className="font-semibold">Invitations and groups</p>
                    {eventDetails[event.id].invitations.length === 0 ? <p className="text-sm text-slate-500">No invitations yet.</p> : eventDetails[event.id].invitations.map((invitation) => <div key={invitation.id} className="mt-2 rounded border bg-white p-3 text-sm">
                      <p><strong>{invitation.recipient_phone || invitation.recipient_email}</strong> · {invitation.status} · {invitation.invitation_members.length}/{invitation.guest_limit} guests registered</p>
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
                    <input value={staffForm[event.id]?.userId ?? ''} onChange={(e) => setStaffForm((old) => ({ ...old, [event.id]: { ...old[event.id], userId: e.target.value } }))} placeholder="Team member Supabase account ID" className="rounded-lg border px-3 py-2" />
                    <input value={staffForm[event.id]?.deviceLabel ?? ''} onChange={(e) => setStaffForm((old) => ({ ...old, [event.id]: { ...old[event.id], deviceLabel: e.target.value } }))} placeholder="Scanner device label (e.g. North Gate iPad)" className="rounded-lg border px-3 py-2" />
                    <select value={staffForm[event.id]?.role ?? 'scanner'} onChange={(e) => setStaffForm((old) => ({ ...old, [event.id]: { ...old[event.id], role: e.target.value } }))} className="rounded-lg border px-3 py-2"><option value="scanner">Scanner</option><option value="manager">Manager</option></select>
                    <button disabled={busy || !staffForm[event.id]?.userId} onClick={() => assignStaff(event.id)} className="rounded-lg bg-slate-900 px-3 py-2 text-white disabled:opacity-40">Assign role</button>
                  </div>
                </details>}
                {['host', 'manager'].includes(event.my_role) && <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
                  <input value={form.contact} onChange={(e) => updateInvite(event.id, 'contact', e.target.value)} placeholder={form.contactType === 'phone' ? '+country code and phone' : 'guest@example.com'} className="rounded-lg border px-3 py-2" />
                  <select value={form.contactType} onChange={(e) => updateInvite(event.id, 'contactType', e.target.value)} className="rounded-lg border px-3 py-2"><option value="phone">Phone invite</option><option value="email">Email invite</option></select>
                  <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">Guests
                    <input type="number" min="1" max="100" value={form.guestLimit} onChange={(e) => updateInvite(event.id, 'guestLimit', e.target.value)} className="w-16" />
                  </label>
                  <button disabled={busy || !form.contact.trim()} onClick={() => createInvitation(event.id)} className="rounded-lg bg-slate-900 px-4 py-3 font-semibold text-white disabled:opacity-40 sm:col-span-3">Create invitation and copy claim link</button>
                </div>}
              </article>
            );
          })}
          {events.length === 0 && <p className="rounded-xl bg-white p-6 text-center text-slate-500">No events yet. Create one above to start issuing invitations.</p>}
        </section>
      </div>
    </main>
  );
}
