import { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Link } from 'react-router-dom';
import http from '../api/http';

function beep(times = 1) {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    const context = new AudioContextClass();
    for (let i = 0; i < times; i += 1) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = i === 0 ? 880 : 1100;
      gain.gain.value = 0.12;
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(context.currentTime + i * 0.18);
      oscillator.stop(context.currentTime + i * 0.18 + 0.12);
    }
    window.setTimeout(() => context.close(), times * 250 + 200);
  } catch {
    // Audio can be unavailable until the operator interacts with the page.
  }
}

export default function AdminScanner() {
  const scannerRef = useRef(null);
  const restartRef = useRef(null);
  const busyRef = useRef(false);
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [otp, setOtp] = useState('');
  const [guests, setGuests] = useState([]);
  const [visitorProfile, setVisitorProfile] = useState(null);
  const [message, setMessage] = useState('Loading assigned events…');
  const [busy, setBusy] = useState(false);

  const selectedEvent = events.find((event) => event.id === selectedEventId);

  useEffect(() => {
    let mounted = true;
    http.get('/events').then(({ data }) => {
      if (!mounted) return;
      const assigned = data.events.filter((event) => ['scanner', 'manager'].includes(event.assigned_role || event.my_role));
      setEvents(assigned);
      if (assigned.length) {
        setSelectedEventId(assigned[0].id);
        setMessage('');
      } else {
        setMessage('No scanner role is assigned to your account yet. Ask the event host to add you.');
      }
    }).catch((error) => {
      if (mounted) setMessage(error.response?.data?.error || 'Could not load assigned events');
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!selectedEventId) return undefined;
    let cancelled = false;
    let running = false;
    const scanner = new Html5Qrcode('reader');
    scannerRef.current = scanner;

    const start = async () => {
      if (cancelled || running || busyRef.current) return;
      try {
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 250, height: 250 } },
          async (passToken) => {
            if (busyRef.current || cancelled) return;
            busyRef.current = true;
            setBusy(true);
            setVisitorProfile(null);
            setGuests([]);
            beep();
            try { await scanner.stop(); } catch { /* camera may already be stopping */ }
            running = false;
            try {
              const { data } = await http.post(`/scans/${selectedEventId}/start`, {
                passToken,
                deviceLabel: localStorage.getItem('scannerDeviceLabel') || 'Browser scanner',
              });
              setChallenge(data);
              setGuests(data.guests ?? []);
              setVisitorProfile(data.visitorProfile ?? null);
              setOtp('');
              setMessage(data.message);
              busyRef.current = false;
              setBusy(false);
            } catch (error) {
              const detail = error.response?.data;
              const text = detail?.error || 'Could not check this QR';
              setMessage(text);
              setVisitorProfile(null);
              setGuests([]);
              if (error.response?.status === 409 && detail?.previous_scan) {
                beep(2);
                const previousDevice = detail.previous_scan.device_label || 'unknown device';
                const currentDevice = selectedEvent?.device_label || 'Browser scanner';
                const sameDevice = previousDevice === currentDevice;
                window.alert(`DUPLICATE QR\nPreviously scanned at ${new Date(detail.previous_scan.scanned_at).toLocaleString()}\nPrevious scanner: ${previousDevice}\nCurrent scanner: ${currentDevice}\nConfigured device label matches: ${sameDevice ? 'yes' : 'no'}`);
              }
              window.setTimeout(() => {
                busyRef.current = false;
                setBusy(false);
                start();
              }, 5000);
            }
          },
          () => {},
        );
        running = true;
      } catch (error) {
        if (!cancelled) setMessage(error?.message || 'Camera permission is required to scan QR codes');
      }
    };
    restartRef.current = start;
    start();

    return () => {
      cancelled = true;
      restartRef.current = null;
      if (running) scanner.stop().catch(() => {});
      try { scanner.clear(); } catch { /* scanner may not have mounted */ }
      scannerRef.current = null;
    };
  }, [selectedEvent, selectedEventId]);

  const verifyOtp = useCallback(async (event) => {
    event.preventDefault();
    if (!challenge || !selectedEventId) return;
    setBusy(true);
    setMessage('Confirming admission…');
    try {
      const { data } = await http.post(`/scans/${selectedEventId}/${challenge.challengeId}/verify`, { code: otp });
      if (data.result === 'accepted') {
        const count = data.checked_in_count ?? data.guest_count ?? guests.length;
        setMessage(`Verified. ${count} guest(s) checked in on ${challenge.scannerDevice}.`);
        beep(2);
      } else {
        setMessage('This QR was already used. Ask a manager to review the scan history.');
        beep(2);
        window.alert('This QR was already checked in. Do not admit again without manager approval.');
      }
      setChallenge(null);
      setOtp('');
      window.setTimeout(() => {
        busyRef.current = false;
        setBusy(false);
        restartRef.current?.();
      }, 5000);
    } catch (error) {
      const text = error.response?.data?.error || 'Could not confirm OTP';
      setMessage(text);
      if ([410, 429].includes(error.response?.status)) {
        setChallenge(null);
        window.setTimeout(() => {
          busyRef.current = false;
          setBusy(false);
          restartRef.current?.();
        }, 5000);
      } else {
        setBusy(false);
      }
    }
  }, [challenge, guests.length, otp, selectedEvent, selectedEventId]);

  return (
    <main className="min-h-screen bg-slate-100 p-3 sm:p-6">
      <div className="mx-auto max-w-6xl">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4 shadow-sm">
          <div><h1 className="text-2xl font-bold">Visitor check-in</h1><p className="text-sm text-slate-500">Scan one group QR; confirm the recipient OTP to admit its registered guests.</p></div>
          <Link to="/events" className="rounded-lg border px-4 py-2">Events</Link>
        </header>

        {events.length > 0 && <label className="mb-4 block rounded-xl bg-white p-4 text-sm font-medium shadow-sm">Event
          <select value={selectedEventId} onChange={(event) => { setSelectedEventId(event.target.value); setChallenge(null); setMessage(''); }} className="mt-1 w-full rounded-lg border px-3 py-2">
            {events.map((event) => <option key={event.id} value={event.id}>{event.name} · {event.status}</option>)}
          </select>
        </label>}

        <div className="grid gap-4 md:grid-cols-[minmax(0,1.1fr)_minmax(300px,0.9fr)]">
          <section className="rounded-2xl bg-white p-4 shadow-sm sm:p-6">
            <h2 className="mb-3 font-semibold">Camera scanner</h2>
            <div id="reader" className="mx-auto min-h-64 w-full max-w-xl overflow-hidden rounded-xl border-2 border-indigo-400 bg-slate-950" />
            {!selectedEvent && <p className="mt-3 text-sm text-slate-600">{message}</p>}
          </section>

          <section className="min-h-64 rounded-2xl bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-lg font-semibold">Scan result</h2>
            <p role="status" className="mt-2 rounded-lg bg-slate-50 p-3 text-sm">{message || (busy ? 'Processing…' : 'Waiting for a QR code')}</p>
            {visitorProfile && <div className="mt-4 flex items-start gap-3 rounded-lg border p-3">
              {visitorProfile.photo_url ? <img src={visitorProfile.photo_url} alt="Guest profile" className="h-16 w-16 rounded-full object-cover" /> : <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xl font-bold text-indigo-700">{visitorProfile.display_name?.slice(0, 1)?.toUpperCase() || '?'}</div>}
              <div><p className="font-semibold">{visitorProfile.display_name}</p><p className="text-sm text-slate-600">{visitorProfile.bio || 'No profile bio provided.'}</p></div>
            </div>}
            {guests.length > 0 && <div className="mt-3 rounded-lg border p-3"><p className="mb-1 text-sm font-semibold">Registered group</p><ul className="list-inside list-disc text-sm">{guests.map((guest, index) => <li key={`${guest}-${index}`}>{guest}</li>)}</ul></div>}
            {challenge && <form onSubmit={verifyOtp} className="mt-4 space-y-3">
              <p className="text-sm">Enter the six-digit code sent to <strong>{challenge.target}</strong>. It expires in five minutes.</p>
              <input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={(event) => setOtp(event.target.value)} placeholder="6-digit OTP" className="w-full rounded-lg border px-4 py-3 text-center text-xl tracking-[0.4em]" />
              <button disabled={busy} className="w-full rounded-lg bg-indigo-600 px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? 'Verifying…' : 'Confirm and admit group'}</button>
              {import.meta.env.DEV && <p className="text-xs text-slate-500">Local trial: the OTP is printed in the server terminal.</p>}
            </form>}
          </section>
        </div>
      </div>
    </main>
  );
}
