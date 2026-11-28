import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import http from '../api/http';
import { AuthContext } from '../context/AuthContext';

export default function ClaimInvitation() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const claimToken = searchParams.get('token');
  const invitationId = searchParams.get('invitation');
  const { user } = useContext(AuthContext);
  const [pass, setPass] = useState(null);
  const [invitation, setInvitation] = useState(null);
  const [members, setMembers] = useState([]);
  const [memberCount, setMemberCount] = useState(1);
  const [memberNames, setMemberNames] = useState(['']);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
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
    try {
      const { data } = await http.post('/invitations/claim', { claimToken });
      navigate(`/claim?invitation=${encodeURIComponent(data.invitation.id)}`, { replace: true });
    } catch (error) {
      setMessage(error.response?.data?.error || 'Could not claim invitation');
    } finally {
      setBusy(false);
    }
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
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <section className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-center text-2xl font-bold">{invitation?.event?.name || 'Your event invitation'}</h1>
        {invitation?.event?.custom_message && <p className="mt-2 text-center text-slate-600">{invitation.event.custom_message}</p>}
        {!claimToken && !invitationId && <p className="mt-4 text-center text-red-700">This invitation link is missing its token.</p>}
        {!user && <p className="mt-4 text-center">Please <Link className="text-indigo-700 underline" to="/">sign in with the invited verified phone or email</Link> first.</p>}
        {user && claimToken && !invitationId && <button onClick={claim} disabled={busy} className="mt-6 w-full rounded-lg bg-indigo-600 px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? 'Claiming…' : 'Verify and claim invitation'}</button>}

        {invitation && pass && (
          <div className="mt-6 grid gap-8 md:grid-cols-[260px_1fr]">
            <div className="flex flex-col items-center gap-3">
              <QRCodeSVG value={pass} size={240} level="Q" includeMargin />
              <p className="text-center text-sm text-slate-600">This QR represents the group and can be checked in once.</p>
              <button onClick={refreshPass} disabled={busy} className="text-sm text-indigo-700 underline disabled:opacity-50">Refresh my QR</button>
            </div>
            <div>
              <h2 className="text-lg font-semibold">Register your group</h2>
              <p className="mt-1 text-sm text-slate-600">Up to {invitation.guest_limit} people total. The scanner checks in the registered group together.</p>
              {members.length > 0 && <ul className="my-3 list-inside list-disc text-sm">{members.map((member) => <li key={member.id}>{member.display_name}{member.checked_in_at ? ' · checked in' : ''}</li>)}</ul>}
              {remaining > 0 ? (
                <form onSubmit={registerMembers} className="mt-4 space-y-3">
                  <label className="block text-sm font-medium">People to add now
                    <input type="number" min="1" max={remaining} value={Math.min(memberCount, remaining)} onChange={(event) => { const count = Number(event.target.value); setMemberCount(count); setMemberNames((old) => Array.from({ length: count }, (_, index) => old[index] ?? '')); }} className="mt-1 w-full rounded-lg border px-3 py-2" />
                  </label>
                  {Array.from({ length: Math.min(memberCount, remaining) }, (_, index) => (
                    <input key={index} required maxLength={120} value={memberNames[index] ?? ''} onChange={(event) => setMemberNames((old) => old.map((name, i) => i === index ? event.target.value : name))} placeholder={`Guest ${members.length + index + 1} name`} className="w-full rounded-lg border px-3 py-2" />
                  ))}
                  <button disabled={busy} className="w-full rounded-lg bg-slate-900 px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save group members'}</button>
                </form>
              ) : <p className="mt-3 rounded bg-green-50 p-3 text-sm text-green-800">Guest limit reached. Your group is ready.</p>}
            </div>
          </div>
        )}
        {message && <p role="status" className="mt-5 text-center text-sm text-slate-700">{message}</p>}
      </section>
    </main>
  );
}
