import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

const otpSecret = process.env.SCAN_OTP_SECRET;

function digest(challengeId, code) {
  if (!otpSecret || otpSecret.length < 32 || otpSecret.includes('replace-with')) {
    const error = new Error('Set SCAN_OTP_SECRET to a unique random value of at least 32 characters in server/.env');
    error.status = 503;
    throw error;
  }
  return createHmac('sha256', otpSecret).update(`${challengeId}:${code}`).digest();
}

export async function sendScanOtp({ challengeId, invitation, supabase }) {
  const mode = process.env.SCAN_OTP_MODE ?? 'console';
  if (mode === 'console') {
    if (process.env.NODE_ENV === 'production') {
      const error = new Error('Console OTP mode is disabled in production');
      error.status = 503;
      throw error;
    }
    const code = String(randomInt(100000, 1000000));
    return { mode, otpHash: digest(challengeId, code), debugCode: code };
  }

  if (mode === 'supabase') {
    const phone = invitation.recipient_phone;
    const email = invitation.recipient_email;
    const channel = process.env.SCAN_OTP_CHANNEL ?? 'sms';
    if (phone) {
      const { error } = await supabase.auth.signInWithOtp({
        phone,
        options: { shouldCreateUser: false, channel },
      });
      if (error) throw error;
    } else if (email) {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false },
      });
      if (error) throw error;
    } else {
      const error = new Error('Invitation has no verified contact for OTP delivery');
      error.status = 400;
      throw error;
    }
    return { mode, otpHash: null };
  }

  const error = new Error('SCAN_OTP_MODE must be console or supabase');
  error.status = 503;
  throw error;
}

export async function verifyScanOtp({ challenge, code, invitation, supabase }) {
  if (challenge.otp_mode === 'console') {
    const actual = digest(challenge.id, code);
    const expected = Buffer.from(challenge.otp_hash, 'hex');
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  const credentials = invitation.recipient_phone
    ? { phone: invitation.recipient_phone, type: 'sms' }
    : { email: invitation.recipient_email, type: 'email' };
  const { data, error } = await supabase.auth.verifyOtp({ ...credentials, token: code });
  if (error) return false;
  return data.user?.id === invitation.claimed_by;
}
