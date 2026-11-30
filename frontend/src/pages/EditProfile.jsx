import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Save, UserRoundPen } from 'lucide-react';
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

  if (loading) return <main className="app-page p-8 text-center">Loading profile…</main>;

  return (
    <main className="app-page py-8 sm:py-12">
      <div className="page-wrap max-w-2xl">
      <header className="dashboard-topbar mb-8"><div className="brand-lockup"><span className="brand-mark"><UserRoundPen size={18} /></span> Event desk</div><Link to="/profile" className="btn-secondary"><ArrowLeft size={15} /> Profile</Link></header>
      <section className="surface p-6 sm:p-9">
        <span className="eyebrow">Your account</span><h1 className="mt-2 font-serif text-3xl font-medium">Edit profile</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">Your phone and email come from verified sign-in and cannot be changed here.</p>
        <form onSubmit={save} className="mt-6 space-y-4">
          <label className="field-label">Display name
            <input required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="field mt-2" />
          </label>
          <label className="field-label">Bio
            <textarea maxLength={500} rows={4} value={form.bio} onChange={(event) => setForm({ ...form, bio: event.target.value })} className="field mt-2" />
          </label>
          <label className="field-label">Photo URL
            <input type="url" value={form.photo_url} onChange={(event) => setForm({ ...form, photo_url: event.target.value })} className="field mt-2" placeholder="https://…" />
          </label>
          <button disabled={saving} className="btn-primary w-full disabled:opacity-50"><Save size={16} />{saving ? 'Saving…' : 'Save profile'}</button>
        </form>
        {message && <p role="status" className="notice notice-error mt-4">{message}</p>}
        <Link to="/profile" className="text-link mt-4 block text-center text-sm">Cancel</Link>
      </section>
      </div>
    </main>
  );
}
