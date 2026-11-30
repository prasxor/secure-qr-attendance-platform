import { useContext, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Check, ScanLine } from 'lucide-react';
import { AuthContext } from '../context/auth-context';

export default function Login() {
  const { user, sendEmailCode, sendPhoneCode, verifyCode, signInWithGoogle } = useContext(AuthContext);
  const [method, setMethod] = useState('email');
  const [channel, setChannel] = useState('sms');
  const [destination, setDestination] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const location = useLocation();
  const navigate = useNavigate();
  const destinationPath = `${location.state?.from?.pathname ?? '/events'}${location.state?.from?.search ?? ''}`;
  const openingInvitation = location.state?.from?.pathname === '/claim';

  useEffect(() => {
    if (user) navigate(destinationPath, { replace: true });
  }, [user, destinationPath, navigate]);

  const sendCode = async (event) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      if (method === 'email') await sendEmailCode(destination);
      else await sendPhoneCode(destination, channel);
      setCodeSent(true);
      setMessage(`Verification code sent to ${destination}`);
    } catch (error) {
      setMessage(error.message || 'Could not send a verification code');
    } finally {
      setBusy(false);
    }
  };

  const verify = async (event) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await verifyCode({
        ...(method === 'email' ? { email: destination } : { phone: destination }),
        token: code,
      });
      navigate(destinationPath, { replace: true });
    } catch (error) {
      setMessage(error.message || 'That code could not be verified');
    } finally {
      setBusy(false);
    }
  };

  const googleLogin = async () => {
    setBusy(true);
    setMessage('');
    try {
      await signInWithGoogle(destinationPath);
    } catch (error) {
      setMessage(error.message || 'Google sign-in could not start');
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-frame">
        <section className="auth-story">
          <div className="brand-lockup"><span className="brand-mark"><ScanLine size={19} /></span> Event desk</div>
          <div className="auth-story-copy">
            <span className="eyebrow" style={{ color: '#e7c875' }}>A better kind of check-in</span>
            <h2>Make every arrival feel easy.</h2>
            <p>One guest list, clear entry, and a calmer door for everyone hosting the day.</p>
          </div>
          <div className="auth-ticket">
            <div><strong>INVITED · VERIFIED · WELCOME</strong><span>Thoughtful access for real-world events.</span></div>
            <span className="ticket-stamp"><Check size={20} /></span>
          </div>
        </section>

        <section className="auth-form-side">
          <div className="auth-form">
            <span className="eyebrow">Secure sign in</span>
            <h1>Welcome in.</h1>
            <p className="mt-0 text-sm">Hosts and guests use the same account.</p>
            {openingInvitation && <p className="notice mt-5">You’re opening an invitation. Sign in with the verified email or phone the host invited. For phone invitations, choose Phone. Google works only when its email matches.</p>}

            <button onClick={googleLogin} disabled={busy} className="google-button mt-6 disabled:opacity-50">
              <span aria-hidden="true" className="text-lg font-bold">G</span> Continue with Google <ArrowUpRight size={16} />
            </button>

            <div className="divider my-5">or use a verification code</div>

            <div className="auth-methods mb-5">
              <button onClick={() => { setMethod('email'); setCodeSent(false); setMessage(''); }} className={`auth-method ${method === 'email' ? 'active' : ''}`}>Email</button>
              <button onClick={() => { setMethod('phone'); setCodeSent(false); setMessage(''); }} className={`auth-method ${method === 'phone' ? 'active' : ''}`}>Phone</button>
            </div>

            {!codeSent ? (
              <form onSubmit={sendCode} className="space-y-4">
                <label className="field-label">
                  {method === 'email' ? 'Email address' : 'Phone number with country code'}
                  <input required type={method === 'email' ? 'email' : 'tel'} value={destination} onChange={(event) => setDestination(event.target.value)} placeholder={method === 'email' ? 'you@example.com' : '+14155550123'} className="field mt-2" />
                </label>
                {method === 'phone' && (
                  <label className="field-label">Send code by
                    <select value={channel} onChange={(event) => setChannel(event.target.value)} className="field mt-2">
                      <option value="sms">SMS</option><option value="whatsapp">WhatsApp</option>
                    </select>
                  </label>
                )}
                <button disabled={busy} className="btn-primary w-full">{busy ? 'Sending…' : 'Send verification code'}</button>
              </form>
            ) : (
              <form onSubmit={verify} className="space-y-4">
                <label className="field-label">Verification code sent to {destination}
                  <input required inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} className="field mt-2 text-center text-lg tracking-[0.35em]" />
                </label>
                <button disabled={busy} className="btn-primary w-full">{busy ? 'Verifying…' : 'Verify and continue'}</button>
                <button type="button" onClick={() => { setCodeSent(false); setCode(''); }} className="text-link w-full py-2 text-sm">Use a different address</button>
              </form>
            )}

            {message && <p role="status" className="notice mt-4">{message}</p>}
            <p className="mt-6 text-center text-xs text-slate-500">Your sign-in method verifies the account used for event access.</p>
          </div>
        </section>
      </div>
    </main>
  );
}
