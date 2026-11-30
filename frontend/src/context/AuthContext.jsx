import { useEffect, useState } from 'react';
import { requireSupabase, supabase } from '../lib/supabase';
import { AuthContext } from './auth-context';

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(Boolean(supabase));

  useEffect(() => {
    if (!supabase) return undefined;

    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setLoading(false);
    }).catch(() => {
      if (active) setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const signInWithGoogle = async (redirectPath = '/events') => {
    const client = requireSupabase();
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}${redirectPath}` },
    });
    if (error) throw error;
  };

  const sendEmailCode = async (email) => {
    const client = requireSupabase();
    const { error } = await client.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: true },
    });
    if (error) throw error;
  };

  const sendPhoneCode = async (phone, channel = 'sms') => {
    const client = requireSupabase();
    const { error } = await client.auth.signInWithOtp({
      phone: phone.trim(),
      options: { shouldCreateUser: true, channel },
    });
    if (error) throw error;
  };

  const verifyCode = async ({ email, phone, token }) => {
    const client = requireSupabase();
    const type = email ? 'email' : 'sms';
    const { data, error } = await client.auth.verifyOtp({
      ...(email ? { email: email.trim().toLowerCase() } : { phone: phone.trim() }),
      token: token.trim(),
      type,
    });
    if (error) throw error;
    setSession(data.session);
    return data;
  };

  const logout = async () => {
    if (supabase) await supabase.auth.signOut();
    setSession(null);
  };

  return (
    <AuthContext.Provider value={{
      user: session?.user ?? null,
      session,
      loading,
      signInWithGoogle,
      sendEmailCode,
      sendPhoneCode,
      verifyCode,
      logout,
    }}>
      {children}
    </AuthContext.Provider>
  );
}
