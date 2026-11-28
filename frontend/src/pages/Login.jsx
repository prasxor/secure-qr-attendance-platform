import { useContext, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';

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
    <main className="min-h-screen bg-gradient-to-br from-indigo-100 to-purple-100 flex items-center justify-center p-4">
      <section className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
        <h1 className="text-3xl font-bold text-center">Sign in to continue</h1>
        <p className="mt-2 text-center text-gray-600">Hosts and guests can use the same account.</p>

        <button onClick={googleLogin} disabled={busy} className="mt-7 w-full rounded-lg border px-4 py-3 font-semibold hover:bg-gray-50 disabled:opacity-50">
          Continue with Google
        </button>

        <div className="my-5 flex items-center gap-3 text-sm text-gray-400"><span className="h-px flex-1 bg-gray-200" />or verify with a code<span className="h-px flex-1 bg-gray-200" /></div>

        <div className="mb-4 grid grid-cols-2 rounded-lg bg-gray-100 p-1">
          <button onClick={() => { setMethod('email'); setCodeSent(false); setMessage(''); }} className={`rounded-md py-2 ${method === 'email' ? 'bg-white shadow' : ''}`}>Email</button>
          <button onClick={() => { setMethod('phone'); setCodeSent(false); setMessage(''); }} className={`rounded-md py-2 ${method === 'phone' ? 'bg-white shadow' : ''}`}>Phone</button>
        </div>

        {!codeSent ? (
          <form onSubmit={sendCode} className="space-y-4">
            <label className="block text-sm font-medium text-gray-700">
              {method === 'email' ? 'Email address' : 'Phone number with country code'}
              <input required type={method === 'email' ? 'email' : 'tel'} value={destination} onChange={(event) => setDestination(event.target.value)} placeholder={method === 'email' ? 'you@example.com' : '+14155550123'} className="mt-1 w-full rounded-lg border px-4 py-3" />
            </label>
            {method === 'phone' && (
              <label className="block text-sm font-medium text-gray-700">Send code by
                <select value={channel} onChange={(event) => setChannel(event.target.value)} className="mt-1 w-full rounded-lg border px-4 py-3">
                  <option value="sms">SMS</option><option value="whatsapp">WhatsApp</option>
                </select>
              </label>
            )}
            <button disabled={busy} className="w-full rounded-lg bg-indigo-600 py-3 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{busy ? 'Sending…' : 'Send verification code'}</button>
          </form>
        ) : (
          <form onSubmit={verify} className="space-y-4">
            <label className="block text-sm font-medium text-gray-700">Verification code sent to {destination}
              <input required inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} className="mt-1 w-full rounded-lg border px-4 py-3 tracking-widest" />
            </label>
            <button disabled={busy} className="w-full rounded-lg bg-indigo-600 py-3 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{busy ? 'Verifying…' : 'Verify and continue'}</button>
            <button type="button" onClick={() => { setCodeSent(false); setCode(''); }} className="w-full py-2 text-sm text-indigo-700">Use a different address</button>
          </form>
        )}

        {message && <p role="status" className="mt-4 text-center text-sm text-gray-700">{message}</p>}
      </section>
    </main>
  );
}
