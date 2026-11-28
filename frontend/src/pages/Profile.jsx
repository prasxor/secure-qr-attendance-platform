import { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import http from '../api/http';
import { AuthContext } from '../context/AuthContext';

export default function Profile() {
  const { user, logout } = useContext(AuthContext);
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    http.get('/profile').then(({ data }) => setProfile(data)).catch(() => setProfile(null));
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-indigo-100 to-purple-100 p-4">
      <section className="w-full max-w-xl rounded-2xl bg-white p-7 shadow-xl">
        <div className="mx-auto flex h-24 w-24 items-center justify-center overflow-hidden rounded-full bg-indigo-100 text-3xl font-bold text-indigo-700">
          {profile?.photo_url ? <img src={profile.photo_url} alt="Profile" className="h-full w-full object-cover" /> : (profile?.name || user?.email || user?.phone || 'G').slice(0, 1).toUpperCase()}
        </div>
        <h1 className="mt-4 text-center text-2xl font-bold">{profile?.name || user?.user_metadata?.full_name || 'Your profile'}</h1>
        <p className="mt-1 text-center text-sm text-slate-500">{profile?.email || user?.email || profile?.phone || user?.phone || 'Verified account'}</p>
        <p className="mt-5 min-h-12 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{profile?.bio || 'Add a short profile description.'}</p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Link to="/edit-profile" className="rounded-lg bg-indigo-600 px-4 py-3 text-center font-semibold text-white">Edit profile</Link>
          <Link to="/events" className="rounded-lg border px-4 py-3 text-center font-semibold">Events</Link>
        </div>
        <button onClick={logout} className="mt-3 w-full rounded-lg border border-red-200 px-4 py-3 text-red-700">Sign out</button>
      </section>
    </main>
  );
}
