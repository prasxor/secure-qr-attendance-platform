import { createHash } from 'node:crypto';
import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';
import { getSupabase } from '../lib/supabase.js';
import { sendScanOtp, verifyScanOtp } from '../lib/scan-otp.js';

export const scansRouter = Router();
scansRouter.use(requireAuth);

function maskedTarget(invitation) {
  if (invitation.recipient_phone) {
    const phone = invitation.recipient_phone;
    return `${phone.slice(0, 3)}••••${phone.slice(-2)}`;
  }
  const [name, domain] = (invitation.recipient_email ?? '').split('@');
  return name && domain ? `${name.slice(0, 1)}•••@${domain}` : 'verified contact';
}

async function getScannerRole(supabase, eventId, userId) {
  const { data, error } = await supabase
    .from('event_staff')
    .select('role, device_label')
    .eq('event_id', eventId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

scansRouter.post('/:eventId/start', async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { eventId } = req.params;
    const passToken = typeof req.body?.passToken === 'string' ? req.body.passToken : '';
    if (!passToken || passToken.length > 256) {
      return res.status(400).json({ error: 'A valid passToken is required' });
    }

    const staff = await getScannerRole(supabase, eventId, req.user.id);
    if (!staff || !['scanner', 'manager'].includes(staff.role)) {
      return res.status(403).json({ error: 'You are not assigned as a scanner for this event' });
    }

    const { data: event, error: eventError } = await supabase
      .from('events')
      .select('id, status, starts_at, ends_at')
      .eq('id', eventId)
      .maybeSingle();
    if (eventError) throw eventError;
    if (!event) return res.status(404).json({ error: 'Event not found' });
    const now = Date.now();
    if (event.status !== 'active'
      || (event.starts_at && Date.parse(event.starts_at) > now)
      || (event.ends_at && Date.parse(event.ends_at) < now)) {
      return res.status(409).json({ error: 'This event is not accepting scans now' });
    }

    const passHash = createHash('sha256').update(passToken).digest('hex');
    const { data: invitation, error: inviteError } = await supabase
      .from('invitations')
      .select('id, event_id, recipient_phone, recipient_email, claimed_by, guest_limit, status')
      .eq('event_id', eventId)
      .eq('pass_token_hash', passHash)
      .maybeSingle();
    if (inviteError) throw inviteError;
    if (!invitation) return res.status(400).json({ error: 'QR code is not valid for this event' });
    const scannerDevice = staff.device_label || req.body?.deviceLabel || 'Unlabeled scanner';
    if (invitation.status === 'revoked' || invitation.status === 'expired') {
      const { error } = await supabase.from('scans').insert({
        invitation_id: invitation.id,
        event_id: eventId,
        scanner_id: req.user.id,
        device_label: String(scannerDevice).slice(0, 80),
        result: invitation.status === 'revoked' ? 'revoked' : 'expired',
        metadata: { reason: invitation.status },
      });
      if (error) throw error;
      return res.status(409).json({ error: 'This invitation has been revoked or expired' });
    }

    const { data: priorScan, error: priorError } = await supabase
      .from('scans')
      .select('scanned_at, device_label, scanner_id')
      .eq('invitation_id', invitation.id)
      .eq('result', 'accepted')
      .maybeSingle();
    if (priorError) throw priorError;
    if (priorScan || invitation.status === 'completed') {
      const { error } = await supabase.from('scans').insert({
        invitation_id: invitation.id,
        event_id: eventId,
        scanner_id: req.user.id,
        device_label: String(scannerDevice).slice(0, 80),
        result: 'duplicate',
        metadata: { reason: 'pass_already_used' },
      });
      if (error) throw error;
      return res.status(409).json({
        error: 'This QR has already been used',
        previous_scan: priorScan ? {
          scanned_at: priorScan.scanned_at,
          device_label: priorScan.device_label,
          scanner_id: priorScan.scanner_id,
        } : null,
      });
    }
    if (invitation.status !== 'claimed') {
      return res.status(409).json({ error: 'The guest must claim this invitation before scanning' });
    }

    const { count: guestCount, error: guestCountError } = await supabase
      .from('invitation_members')
      .select('id', { count: 'exact', head: true })
      .eq('invitation_id', invitation.id);
    if (guestCountError) throw guestCountError;
    if (!guestCount) return res.status(409).json({ error: 'Register the family members before scanning this pass' });

    const since = new Date(Date.now() - 60_000).toISOString();
    const { count, error: limitError } = await supabase
      .from('scan_challenges')
      .select('id', { count: 'exact', head: true })
      .eq('scanner_id', req.user.id)
      .gt('created_at', since);
    if (limitError) throw limitError;
    if (count >= 30) return res.status(429).json({ error: 'Scanner is temporarily rate limited; wait one minute' });

    const invitationSince = new Date(Date.now() - 10 * 60_000).toISOString();
    const { count: inviteAttempts, error: inviteLimitError } = await supabase
      .from('scan_challenges')
      .select('id', { count: 'exact', head: true })
      .eq('invitation_id', invitation.id)
      .gt('created_at', invitationSince);
    if (inviteLimitError) throw inviteLimitError;
    if (inviteAttempts >= 5) {
      return res.status(429).json({ error: 'This invitation has reached its OTP limit. Wait ten minutes or contact the host.' });
    }

    const deviceLabel = String(scannerDevice).trim().slice(0, 80) || 'Unlabeled scanner';
    const { data: scan, error: scanError } = await supabase
      .from('scans')
      .insert({
        invitation_id: invitation.id,
        event_id: eventId,
        scanner_id: req.user.id,
        device_label: deviceLabel,
        result: 'pending_otp',
      })
      .select('id')
      .single();
    if (scanError) throw scanError;

    const { data: guestMembers, error: membersError } = await supabase
      .from('invitation_members')
      .select('display_name')
      .eq('invitation_id', invitation.id)
      .order('created_at');
    if (membersError) throw membersError;

    const { data: visitorProfile, error: profileError } = await supabase
      .from('profiles')
      .select('display_name, bio, photo_url')
      .eq('id', invitation.claimed_by)
      .maybeSingle();
    if (profileError) throw profileError;

    const mode = process.env.SCAN_OTP_MODE ?? 'console';
    const { data: challenge, error: challengeError } = await supabase
      .from('scan_challenges')
      .insert({
        scan_id: scan.id,
        invitation_id: invitation.id,
        event_id: eventId,
        scanner_id: req.user.id,
        otp_mode: mode,
      })
      .select('id, expires_at')
      .single();
    if (challengeError) throw challengeError;

    try {
      const otp = await sendScanOtp({ challengeId: challenge.id, invitation, supabase });
      if (otp.otpHash) {
        const { error } = await supabase
          .from('scan_challenges')
          .update({ otp_hash: otp.otpHash.toString('hex') })
          .eq('id', challenge.id);
        if (error) throw error;
      }
      if (otp.debugCode) {
        console.info(`[local scan OTP] challenge=${challenge.id} code=${otp.debugCode}`);
      }
    } catch (error) {
      await supabase.from('scan_challenges').update({ status: 'failed' }).eq('id', challenge.id);
      await supabase.from('scans').update({ result: 'invalid' }).eq('id', scan.id);
      throw error;
    }

    res.status(202).json({
      challengeId: challenge.id,
      expiresAt: challenge.expires_at,
      target: maskedTarget(invitation),
      scannerDevice: deviceLabel,
      guests: guestMembers.map((member) => member.display_name),
      visitorProfile,
      message: `A confirmation code was sent to ${maskedTarget(invitation)}`,
    });
  } catch (error) {
    next(error);
  }
});

scansRouter.post('/:eventId/:challengeId/verify', async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { eventId, challengeId } = req.params;
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Enter the six-digit confirmation code' });

    const { data: challenge, error: challengeError } = await supabase
      .from('scan_challenges')
      .select('id, invitation_id, scan_id, otp_mode, otp_hash, attempts, status, expires_at')
      .eq('id', challengeId)
      .eq('event_id', eventId)
      .eq('scanner_id', req.user.id)
      .maybeSingle();
    if (challengeError) throw challengeError;
    if (!challenge) return res.status(404).json({ error: 'Scan confirmation not found' });
    if (challenge.status !== 'pending' || Date.parse(challenge.expires_at) <= Date.now()) {
      if (challenge.status === 'pending' && Date.parse(challenge.expires_at) <= Date.now()) {
        await supabase.from('scan_challenges').update({ status: 'expired' }).eq('id', challenge.id);
        await supabase.from('scans').update({ result: 'expired' }).eq('id', challenge.scan_id);
      }
      return res.status(410).json({ error: 'Confirmation code expired; scan the QR again' });
    }
    if (challenge.attempts >= 5) return res.status(429).json({ error: 'Too many wrong codes; scan the QR again later' });

    const { data: invitation, error: inviteError } = await supabase
      .from('invitations')
      .select('id, recipient_phone, recipient_email, claimed_by, status')
      .eq('id', challenge.invitation_id)
      .single();
    if (inviteError) throw inviteError;

    const valid = await verifyScanOtp({ challenge, code, invitation, supabase });
    if (!valid) {
      const nextAttempts = challenge.attempts + 1;
      await supabase.from('scan_challenges')
        .update({ attempts: nextAttempts, ...(nextAttempts >= 5 ? { status: 'failed' } : {}) })
        .eq('id', challenge.id)
        .eq('status', 'pending');
      if (nextAttempts >= 5) {
        await supabase.from('scans').update({ result: 'invalid' }).eq('id', challenge.scan_id);
      }
      return res.status(nextAttempts >= 5 ? 429 : 401).json({ error: 'Incorrect confirmation code' });
    }

    const { error: markError } = await supabase
      .from('scan_challenges')
      .update({ verified_at: new Date().toISOString() })
      .eq('id', challenge.id)
      .eq('status', 'pending');
    if (markError) throw markError;

    const { data, error } = await supabase.rpc('complete_invitation_scan', {
      p_challenge_id: challenge.id,
    });
    if (error) {
      if (error.message?.includes('register at least one guest')) {
        return res.status(409).json({ error: 'Register the family members before completing check-in' });
      }
      if (error.message?.includes('expired or already used')) {
        return res.status(410).json({ error: 'This scan confirmation has expired or already been used' });
      }
      throw error;
    }
    const status = data.result === 'accepted' ? 200 : 409;
    res.status(status).json(data);
  } catch (error) {
    next(error);
  }
});
