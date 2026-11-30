import { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, LogOut, UserRoundPen } from 'lucide-react';
import http from '../api/http';
import { AuthContext } from '../context/auth-context';

export default function Profile() {
  const { user, logout } = useContext(AuthContext);
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    http.get('/profile').then(({ data }) => setProfile(data)).catch(() => setProfile(null));
  }, []);

  return (
    <main className="app-page py-8 sm:py-12">
      <div className="page-wrap max-w-2xl">
      <header className="dashboard-topbar mb-8"><div className="brand-lockup"><span className="brand-mark"><UserRoundPen size={18} /></span> Event desk</div><Link to="/events" className="btn-secondary"><ArrowLeft size={15} /> Events</Link></header>
      <section className="surface p-7 sm:p-10">
        <div className="mx-auto flex h-24 w-24 items-center justify-center overflow-hidden rounded-full bg-[var(--pine-soft)] text-3xl font-bold text-[var(--pine)]">
          {profile?.photo_url ? <img src={profile.photo_url} alt="Profile" className="h-full w-full object-cover" /> : (profile?.name || user?.email || user?.phone || 'G').slice(0, 1).toUpperCase()}
        </div>
        <h1 className="mt-4 text-center text-2xl font-bold">{profile?.name || user?.user_metadata?.full_name || 'Your profile'}</h1>
        <p className="mt-1 text-center text-sm text-slate-500">{profile?.email || user?.email || profile?.phone || user?.phone || 'Verified account'}</p>
        <p className="mt-5 min-h-12 rounded-xl bg-[var(--paper)] p-4 text-sm leading-6 text-slate-700">{profile?.bio || 'Add a short profile description.'}</p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Link to="/edit-profile" className="btn-primary"><UserRoundPen size={16} />Edit profile</Link>
          <Link to="/events" className="btn-secondary">Events</Link>
        </div>
        <button onClick={logout} className="btn-secondary mt-3 w-full"><LogOut size={16} />Sign out</button>
      </section>
      </div>
    </main>
  );
}
