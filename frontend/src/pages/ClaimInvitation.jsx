import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowLeft, QrCode, RefreshCw, TicketCheck } from 'lucide-react';
import http from '../api/http';
import { AuthContext } from '../context/auth-context';

export default function ClaimInvitation() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const claimToken = searchParams.get('token');
  const invitationId = searchParams.get('invitation');
  const { user, logout } = useContext(AuthContext);
  const location = useLocation();
  const [pass, setPass] = useState(null);
  const [invitation, setInvitation] = useState(null);
  const [members, setMembers] = useState([]);
  const [memberCount, setMemberCount] = useState(1);
  const [memberNames, setMemberNames] = useState(['']);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [accountMismatch, setAccountMismatch] = useState(false);
  const initialLoadRef = useRef(new Map());

  const refreshInvitation = useCallback(async (id) => {
    let request = initialLoadRef.current.get(id);
    if (!request) {
      request = (async () => {
        const { data: membersData } = await http.get(`/invitations/${id}/members`);
        const { data: passData } = await http.post(`/invitations/${id}/pass`);
        setInvitation(passData.invitation);
        setPass(passData.pass_token);
        setMembers(membersData.members);
        setMemberCount(1);
        setMemberNames(['']);
      })();
      initialLoadRef.current.set(id, request);
    }
    return request;
  }, []);

  useEffect(() => {
    if (!user || !invitationId) return;
    let cancelled = false;
    refreshInvitation(invitationId).catch((error) => {
      if (!cancelled) setMessage(error.response?.data?.error || 'Could not load this invitation');
    });
    return () => { cancelled = true; };
  }, [user, invitationId, refreshInvitation]);

  const claim = async () => {
    setBusy(true);
    setMessage('');
    setAccountMismatch(false);
    try {
      const { data } = await http.post('/invitations/claim', { claimToken });
      navigate(`/claim?invitation=${encodeURIComponent(data.invitation.id)}`, { replace: true });
    } catch (error) {
      if (error.response?.status === 403) {
        setAccountMismatch(true);
        setMessage('This invitation was sent to a different verified email or phone. Sign in with the contact the host invited.');
      } else {
        setMessage(error.response?.data?.error || 'Could not claim invitation');
      }
    } finally {
      setBusy(false);
    }
  };

  const switchAccount = async () => {
    await logout();
    navigate('/', {
      replace: true,
      state: { from: { pathname: location.pathname, search: location.search } },
    });
  };

  const registerMembers = async (event) => {
    event.preventDefault();
    const names = memberNames.slice(0, memberCount).map((name) => name.trim());
    if (names.some((name) => !name)) {
      setMessage('Enter a name for each person in the group.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      await http.post(`/invitations/${invitation.id}/members`, { members: names });
      const { data } = await http.get(`/invitations/${invitation.id}/members`);
      setMembers(data.members);
      setMemberCount(1);
      setMemberNames(['']);
      setMessage('Guest names saved. Show the QR at the entrance for the entire group check-in.');
    } catch (error) {
      setMessage(error.response?.data?.error || 'Could not save guest names');
    } finally {
      setBusy(false);
    }
  };

  const refreshPass = async () => {
    setBusy(true);
    try {
      const { data } = await http.post(`/invitations/${invitation.id}/pass`);
      setPass(data.pass_token);
      setMessage('QR refreshed. Any previously displayed QR is now invalid.');
    } catch (error) {
      setMessage(error.response?.data?.error || 'Could not refresh QR');
    } finally {
      setBusy(false);
    }
  };

  const remaining = invitation ? invitation.guest_limit - members.length : 0;

  return (
    <main className="app-page py-6 sm:py-10">
      <div className="page-wrap max-w-4xl">
        <header className="dashboard-topbar mb-6">
          <div className="brand-lockup"><span className="brand-mark"><TicketCheck size={18} /></span> Event desk</div>
          {user && <Link to="/events" className="btn-secondary"><ArrowLeft size={15} /> Events</Link>}
        </header>
        <section className="surface overflow-hidden">
          <div className="bg-[var(--pine)] px-6 py-7 text-white sm:px-9 sm:py-9">
            <span className="eyebrow" style={{ color: '#e7c875' }}>You’re on the list</span>
            <h1 className="mt-2 font-serif text-3xl font-medium tracking-tight sm:text-4xl">{invitation?.event?.name || 'Your event invitation'}</h1>
            {invitation?.event?.custom_message && <p className="mt-3 max-w-2xl leading-6 text-white/75">{invitation.event.custom_message}</p>}
          </div>
          <div className="p-6 sm:p-9">
        {!claimToken && !invitationId && <p className="notice notice-error">This invitation link is missing its token.</p>}
        {!user && <div className="max-w-xl"><p className="text-lg font-semibold">Claim your place</p><p className="mt-2 text-sm leading-6 text-slate-600">Sign in using the verified email or phone number the host invited. That confirms this invitation belongs to you.</p><p className="notice mt-4">Phone invitation? Choose Phone verification. Google sign-in works when its email matches the invite.</p><Link className="btn-primary mt-5 w-full sm:w-auto" to="/" state={{ from: location }}>Sign in to continue <ArrowLeft className="rotate-180" size={16} /></Link></div>}
        {user && claimToken && !invitationId && <div className="max-w-xl"><p className="text-sm text-slate-600">Signed in as <strong className="text-[var(--ink)]">{user.email || user.phone}</strong>. This verified contact must match the invitation.</p><button onClick={claim} disabled={busy} className="btn-primary mt-5 w-full sm:w-auto">{busy ? 'Checking invitation…' : 'Confirm and claim'} <ArrowLeft className="rotate-180" size={16} /></button></div>}
        {accountMismatch && <div className="mt-4 max-w-xl"><p role="alert" className="notice notice-error">{message}</p><button onClick={switchAccount} disabled={busy} className="btn-secondary mt-3 w-full disabled:opacity-50">Switch account and keep this invitation</button></div>}

        {invitation && pass && (
          <div className="mt-8 grid gap-8 border-t border-[var(--line)] pt-8 md:grid-cols-[280px_1fr]">
            <div className="flex flex-col items-center gap-4 rounded-2xl bg-[var(--paper)] p-5">
              <span className="eyebrow">Your entry pass</span>
              <div className="rounded-xl bg-white p-3 shadow-sm"><QRCodeSVG value={pass} size={220} level="Q" includeMargin /></div>
              <p className="text-center text-sm leading-5 text-slate-600">One pass for the registered group. It can be checked in once.</p>
              <button onClick={refreshPass} disabled={busy} className="btn-secondary w-full"><RefreshCw size={15} />Refresh QR</button>
            </div>
            <div>
              <span className="eyebrow">Group details</span>
              <h2 className="mt-2 font-serif text-2xl font-medium">Add your guests</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">Add up to {invitation.guest_limit} people. Your group is checked in together.</p>
              {members.length > 0 && <ul className="my-4 space-y-2">{members.map((member) => <li key={member.id} className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm"><span>{member.display_name}</span>{member.checked_in_at && <span className="status-pill">Checked in</span>}</li>)}</ul>}
              {remaining > 0 ? (
                <form onSubmit={registerMembers} className="mt-5 space-y-3">
                  <label className="field-label">People to add now
                    <input type="number" min="1" max={remaining} value={Math.min(memberCount, remaining)} onChange={(event) => { const count = Number(event.target.value); setMemberCount(count); setMemberNames((old) => Array.from({ length: count }, (_, index) => old[index] ?? '')); }} className="field mt-2" />
                  </label>
                  {Array.from({ length: Math.min(memberCount, remaining) }, (_, index) => (
                    <input key={index} required maxLength={120} value={memberNames[index] ?? ''} onChange={(event) => setMemberNames((old) => old.map((name, i) => i === index ? event.target.value : name))} placeholder={`Guest ${members.length + index + 1} name`} className="field" />
                  ))}
                  <button disabled={busy} className="btn-primary w-full"><QrCode size={17} />{busy ? 'Saving…' : 'Save guest list'}</button>
                </form>
              ) : <p className="notice notice-success mt-4">Guest limit reached. Your group is ready.</p>}
            </div>
          </div>
        )}
        {message && !accountMismatch && <p role="status" className={`notice mt-5 ${message.toLowerCase().includes('saved') || message.toLowerCase().includes('refreshed') ? 'notice-success' : ''}`}>{message}</p>}
          </div>
        </section>
      </div>
    </main>
  );
}
