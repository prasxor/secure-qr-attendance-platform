import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import http from '../api/http';

export default function EditProfile() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', bio: '', photo_url: '' });
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    http.get('/profile').then(({ data }) => {
      setForm({ name: data.name || '', bio: data.bio || '', photo_url: data.photo_url || '' });
    }).catch((error) => {
      setMessage(error.response?.data?.error || 'Could not load profile');
    }).finally(() => setLoading(false));
  }, []);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      await http.post('/profile', form);
      navigate('/profile');
    } catch (error) {
      setMessage(error.response?.data?.error || 'Could not save profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <main className="p-8 text-center">Loading profile…</main>;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <section className="w-full max-w-xl rounded-2xl bg-white p-7 shadow-sm">
        <h1 className="text-2xl font-bold">Edit profile</h1>
        <p className="mt-2 text-sm text-slate-600">Your phone and email come from verified sign-in and cannot be changed here.</p>
        <form onSubmit={save} className="mt-6 space-y-4">
          <label className="block text-sm font-medium">Display name
            <input required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2" />
          </label>
          <label className="block text-sm font-medium">Bio
            <textarea maxLength={500} rows={4} value={form.bio} onChange={(event) => setForm({ ...form, bio: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2" />
          </label>
          <label className="block text-sm font-medium">Photo URL
            <input type="url" value={form.photo_url} onChange={(event) => setForm({ ...form, photo_url: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2" placeholder="https://…" />
          </label>
          <button disabled={saving} className="w-full rounded-lg bg-indigo-600 px-4 py-3 font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save profile'}</button>
        </form>
        {message && <p role="status" className="mt-4 text-sm text-red-700">{message}</p>}
        <Link to="/profile" className="mt-4 block text-center text-sm text-indigo-700 underline">Cancel</Link>
      </section>
    </main>
  );
}
