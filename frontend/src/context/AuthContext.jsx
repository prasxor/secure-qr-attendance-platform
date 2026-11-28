import { createContext, useEffect, useState } from 'react';
import { requireSupabase, supabase } from '../lib/supabase';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return undefined;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    }).catch(() => setLoading(false));

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => subscription.unsubscribe();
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
