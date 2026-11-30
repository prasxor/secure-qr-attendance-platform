import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';
import { getSupabase } from '../lib/supabase.js';

export const invitationsRouter = Router();

invitationsRouter.patch('/:invitationId/revoke', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { data: invitation, error: lookupError } = await supabase
      .from('invitations')
      .select('id, event_id, status, events(host_id)')
      .eq('id', req.params.invitationId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!invitation) return res.status(404).json({ error: 'Invitation not found' });

    const eventHostId = invitation.events?.host_id;
    let allowed = eventHostId === req.user.id;
    if (!allowed) {
      const { data: staff, error: staffError } = await supabase
        .from('event_staff')
        .select('role')
        .eq('event_id', invitation.event_id)
        .eq('user_id', req.user.id)
        .maybeSingle();
      if (staffError) throw staffError;
      allowed = staff?.role === 'manager';
    }
    if (!allowed) return res.status(403).json({ error: 'Host or event manager role required' });
    if (!['pending', 'claimed'].includes(invitation.status)) {
      return res.status(409).json({ error: 'This invitation can no longer be revoked' });
    }

    const { data, error } = await supabase
      .from('invitations')
      .update({ status: 'revoked', claim_token_hash: null })
      .eq('id', invitation.id)
      .in('status', ['pending', 'claimed'])
      .select('id, status')
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(409).json({ error: 'Invitation changed before it could be revoked' });
    res.json({ invitation: data });
  } catch (error) {
    next(error);
  }
});

invitationsRouter.post('/:invitationId/pass', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { data: invitation, error: inviteError } = await supabase
      .from('invitations')
      .select('id, event_id, claimed_by, guest_limit, status, events(name, custom_message)')
      .eq('id', req.params.invitationId)
      .maybeSingle();
    if (inviteError) throw inviteError;
    if (!invitation) return res.status(404).json({ error: 'Invitation not found' });
    if (invitation.claimed_by !== req.user.id) return res.status(403).json({ error: 'You do not own this invitation' });
    if (invitation.status !== 'claimed') return res.status(409).json({ error: 'This invitation can no longer be used' });

    const passToken = randomBytes(32).toString('base64url');
    const passTokenHash = createHash('sha256').update(passToken).digest('hex');
    const { data: updated, error } = await supabase
      .from('invitations')
      .update({ pass_token_hash: passTokenHash })
      .eq('id', invitation.id)
      .eq('claimed_by', req.user.id)
      .eq('status', 'claimed')
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!updated) return res.status(409).json({ error: 'This invitation was checked in or revoked; its QR cannot be refreshed' });
    res.json({ invitation: { id: invitation.id, event_id: invitation.event_id, guest_limit: invitation.guest_limit, event: invitation.events }, pass_token: passToken });
  } catch (error) {
    next(error);
  }
});

invitationsRouter.get('/:invitationId/members', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { data: invitation, error: inviteError } = await supabase
      .from('invitations')
      .select('id, claimed_by, guest_limit, status')
      .eq('id', req.params.invitationId)
      .maybeSingle();
    if (inviteError) throw inviteError;
    if (!invitation) return res.status(404).json({ error: 'Invitation not found' });
    if (invitation.claimed_by !== req.user.id) return res.status(403).json({ error: 'You do not own this invitation' });

    const { data, error } = await supabase
      .from('invitation_members')
      .select('id, display_name, phone, checked_in_at')
      .eq('invitation_id', invitation.id)
      .order('created_at');
    if (error) throw error;
    res.json({ guest_limit: invitation.guest_limit, members: data });
  } catch (error) {
    next(error);
  }
});

invitationsRouter.post('/claim', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const token = typeof req.body?.claimToken === 'string' ? req.body.claimToken : '';
    if (!token || token.length > 256) {
      return res.status(400).json({ error: 'A valid claimToken is required' });
    }

    const tokenHash = createHash('sha256').update(token).digest('hex');
    const { data: invitation, error: lookupError } = await supabase
      .from('invitations')
      .select('id, event_id, recipient_phone, recipient_email, guest_limit, status')
      .eq('claim_token_hash', tokenHash)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!invitation || invitation.status !== 'pending') {
      return res.status(404).json({ error: 'Invitation is invalid, expired, or already claimed' });
    }

    const emailMatches = invitation.recipient_email
      && req.user.email_confirmed_at
      && invitation.recipient_email.toLowerCase() === req.user.email?.toLowerCase();
    const phoneMatches = invitation.recipient_phone
      && req.user.phone_confirmed_at
      && invitation.recipient_phone === req.user.phone;
    if (!emailMatches && !phoneMatches) {
      return res.status(403).json({ error: 'Sign in with the verified email or phone this invitation was sent to' });
    }

    const { error: profileError } = await supabase
      .from('profiles')
      .upsert({
        id: req.user.id,
        display_name: req.user.user_metadata?.full_name
          ?? req.user.user_metadata?.name
          ?? req.user.email
          ?? req.user.phone
          ?? 'Guest',
        email: req.user.email ?? null,
        phone: req.user.phone ?? null,
      }, { onConflict: 'id', ignoreDuplicates: true });
    if (profileError) throw profileError;

    const { data: claimed, error: claimError } = await supabase
      .from('invitations')
      .update({
        claimed_by: req.user.id,
        claimed_at: new Date().toISOString(),
        status: 'claimed',
        claim_token_hash: null,
      })
      .eq('id', invitation.id)
      .eq('status', 'pending')
      .select('id, event_id, guest_limit, status')
      .maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) return res.status(409).json({ error: 'This invitation has already been claimed' });

    res.status(200).json({ invitation: claimed });
  } catch (error) {
    next(error);
  }
});

invitationsRouter.post('/:invitationId/members', requireAuth, async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const names = req.body?.members;
    if (!Array.isArray(names) || names.length < 1 || names.length > 100
      || names.some((name) => typeof name !== 'string' || !name.trim() || name.trim().length > 120)) {
      return res.status(400).json({ error: 'members must be an array of 1 to 100 names (maximum 120 characters each)' });
    }

    const { data, error } = await supabase.rpc('register_invitation_members', {
      p_invitation_id: req.params.invitationId,
      p_claimed_by: req.user.id,
      p_names: names.map((name) => name.trim()),
    });
    if (error) {
      if (error.message?.includes('guest limit')) {
        return res.status(409).json({ error: 'This invitation does not have enough guest places remaining' });
      }
      if (error.message?.includes('not claimed by this user')) {
        return res.status(403).json({ error: 'You do not own this invitation' });
      }
      if (error.message?.includes('not found')) {
        return res.status(404).json({ error: 'Invitation not found' });
      }
      throw error;
    }
    res.status(201).json({ members: data });
  } catch (error) {
    next(error);
  }
});
