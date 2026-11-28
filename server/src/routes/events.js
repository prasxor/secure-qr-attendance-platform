import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';
import { getSupabase } from '../lib/supabase.js';
import { createHash, randomBytes } from 'node:crypto';

export const eventsRouter = Router();
eventsRouter.use(requireAuth);

eventsRouter.post('/', async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const customMessage = typeof req.body?.customMessage === 'string'
      ? req.body.customMessage.trim()
      : null;
    const startsAt = req.body?.startsAt || null;
    const endsAt = req.body?.endsAt || null;

    if (!name || name.length > 160) {
      return res.status(400).json({ error: 'Event name is required (maximum 160 characters)' });
    }
    if (customMessage && customMessage.length > 2000) {
      return res.status(400).json({ error: 'Custom message is too long (maximum 2000 characters)' });
    }
    if (startsAt && Number.isNaN(Date.parse(startsAt))) {
      return res.status(400).json({ error: 'startsAt must be a valid date' });
    }
    if (endsAt && Number.isNaN(Date.parse(endsAt))) {
      return res.status(400).json({ error: 'endsAt must be a valid date' });
    }
    if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) {
      return res.status(400).json({ error: 'endsAt must be after startsAt' });
    }

    const { error: profileError } = await supabase
      .from('profiles')
      .upsert({
        id: req.user.id,
        display_name: req.user.user_metadata?.full_name
          ?? req.user.user_metadata?.name
          ?? req.user.email
          ?? 'Host',
        email: req.user.email ?? null,
        phone: req.user.phone ?? null,
      }, { onConflict: 'id', ignoreDuplicates: true });
    if (profileError) throw profileError;

    const { data, error } = await supabase
      .from('events')
      .insert({
        host_id: req.user.id,
        name,
        custom_message: customMessage,
        starts_at: startsAt,
        ends_at: endsAt,
      })
      .select('id, name, custom_message, starts_at, ends_at, status, created_at')
      .single();
    if (error) throw error;

    res.status(201).json({ event: data });
  } catch (error) {
    next(error);
  }
});

eventsRouter.get('/', async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { data: hosted, error: hostError } = await supabase
      .from('events')
      .select('id, name, custom_message, starts_at, ends_at, status, created_at')
      .eq('host_id', req.user.id)
      .order('created_at', { ascending: false });
    if (hostError) throw hostError;

    const { data: staffRows, error: staffError } = await supabase
      .from('event_staff')
      .select('role, device_label, events(id, name, custom_message, starts_at, ends_at, status, created_at)')
      .eq('user_id', req.user.id);
    if (staffError) throw staffError;

    const staffEvents = (staffRows ?? [])
      .filter((row) => row.events)
      .map(({ events, role, device_label }) => ({ ...events, my_role: role, assigned_role: role, device_label }));
    const hostedEvents = (hosted ?? []).map((event) => ({ ...event, my_role: 'host' }));
    const byId = new Map(staffEvents.map((event) => [event.id, event]));
    for (const event of hostedEvents) {
      byId.set(event.id, { ...byId.get(event.id), ...event, my_role: 'host' });
    }

    res.json({ events: [...byId.values()] });
  } catch (error) {
    next(error);
  }
});

eventsRouter.patch('/:eventId/status', async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const status = req.body?.status;
    if (!['active', 'closed', 'cancelled'].includes(status)) {
      return res.status(400).json({ error: 'status must be active, closed, or cancelled' });
    }
    const { data, error } = await supabase
      .from('events')
      .update({ status })
      .eq('id', req.params.eventId)
      .eq('host_id', req.user.id)
      .select('id, name, status')
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ error: 'Event not found or you are not its host' });
    res.json({ event: data });
  } catch (error) {
    next(error);
  }
});

eventsRouter.post('/:eventId/invitations', async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { eventId } = req.params;
    const phoneInput = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const phone = phoneInput ? phoneInput.replace(/[\s()-]/g, '') : null;
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : null;
    const guestLimit = Number(req.body?.guestLimit ?? 1);

    if ((!phone && !email) || !Number.isInteger(guestLimit) || guestLimit < 1 || guestLimit > 100) {
      return res.status(400).json({ error: 'Provide a phone or email and a guestLimit from 1 to 100' });
    }
    if (phone && !/^\+[1-9]\d{7,14}$/.test(phone)) {
      return res.status(400).json({ error: 'Phone must include country code, for example +14155550123' });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Enter a valid email address' });
    }

    const { data: event, error: eventError } = await supabase
      .from('events')
      .select('id, host_id, status')
      .eq('id', eventId)
      .maybeSingle();
    if (eventError) throw eventError;
    if (!event) return res.status(404).json({ error: 'Event not found' });
    if (event.host_id !== req.user.id) {
      const { data: staff, error: staffError } = await supabase
        .from('event_staff')
        .select('role')
        .eq('event_id', eventId)
        .eq('user_id', req.user.id)
        .maybeSingle();
      if (staffError) throw staffError;
      if (staff?.role !== 'manager') {
        return res.status(403).json({ error: 'Host or event manager role required' });
      }
    }
    if (!['draft', 'active'].includes(event.status)) {
      return res.status(409).json({ error: 'Invitations cannot be created for this event' });
    }

    const claimToken = randomBytes(32).toString('base64url');
    const claimTokenHash = createHash('sha256').update(claimToken).digest('hex');
    const { data, error } = await supabase
      .from('invitations')
      .insert({
        event_id: eventId,
        recipient_phone: phone,
        recipient_email: email,
        guest_limit: guestLimit,
        claim_token_hash: claimTokenHash,
      })
      .select('id, event_id, recipient_phone, recipient_email, guest_limit, status, created_at')
      .single();
    if (error) throw error;

    // The raw claim token is returned once. Only its hash is stored in Postgres.
    res.status(201).json({ invitation: data, claim_token: claimToken });
  } catch (error) {
    next(error);
  }
});

eventsRouter.get('/:eventId/invitations', async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { eventId } = req.params;
    const { data: event, error: eventError } = await supabase
      .from('events')
      .select('id, host_id')
      .eq('id', eventId)
      .maybeSingle();
    if (eventError) throw eventError;
    if (!event) return res.status(404).json({ error: 'Event not found' });

    let canManage = event.host_id === req.user.id;
    if (!canManage) {
      const { data: staff, error: staffError } = await supabase
        .from('event_staff')
        .select('role')
        .eq('event_id', eventId)
        .eq('user_id', req.user.id)
        .maybeSingle();
      if (staffError) throw staffError;
      canManage = staff?.role === 'manager';
    }
    if (!canManage) return res.status(403).json({ error: 'Host or event manager role required' });

    const { data, error } = await supabase
      .from('invitations')
      .select('id, recipient_phone, recipient_email, guest_limit, status, claimed_at, created_at, invitation_members(id, display_name, phone, checked_in_at)')
      .eq('event_id', eventId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json({ invitations: data });
  } catch (error) {
    next(error);
  }
});

eventsRouter.get('/:eventId/scans', async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { data: event, error: eventError } = await supabase
      .from('events')
      .select('id, host_id')
      .eq('id', req.params.eventId)
      .maybeSingle();
    if (eventError) throw eventError;
    if (!event) return res.status(404).json({ error: 'Event not found' });

    let canManage = event.host_id === req.user.id;
    if (!canManage) {
      const { data: staff, error: staffError } = await supabase
        .from('event_staff')
        .select('role')
        .eq('event_id', event.id)
        .eq('user_id', req.user.id)
        .maybeSingle();
      if (staffError) throw staffError;
      canManage = staff?.role === 'manager';
    }
    if (!canManage) return res.status(403).json({ error: 'Host or event manager role required' });

    const { data, error } = await supabase
      .from('scans')
      .select('id, invitation_id, scanner_id, device_label, result, scanned_at')
      .eq('event_id', event.id)
      .order('scanned_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    res.json({ scans: data });
  } catch (error) {
    next(error);
  }
});

eventsRouter.post('/:eventId/staff', async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { eventId } = req.params;
    const userId = typeof req.body?.userId === 'string' ? req.body.userId : '';
    const role = req.body?.role;
    const deviceLabel = typeof req.body?.deviceLabel === 'string'
      ? req.body.deviceLabel.trim().slice(0, 80)
      : null;

    if (!userId || !['scanner', 'manager'].includes(role)) {
      return res.status(400).json({ error: 'userId and role (scanner or manager) are required' });
    }

    const { data: event, error: eventError } = await supabase
      .from('events')
      .select('id, host_id')
      .eq('id', eventId)
      .maybeSingle();
    if (eventError) throw eventError;
    if (!event) return res.status(404).json({ error: 'Event not found' });
    if (event.host_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the event host can manage event staff' });
    }

    const { data: targetResult, error: targetError } = await supabase.auth.admin.getUserById(userId);
    if (targetError) throw targetError;
    const target = targetResult.user;
    if (!target) return res.status(404).json({ error: 'Staff account not found' });

    const { error: profileError } = await supabase
      .from('profiles')
      .upsert({
        id: target.id,
        display_name: target.user_metadata?.full_name
          ?? target.user_metadata?.name
          ?? target.email
          ?? target.phone
          ?? 'Staff',
        email: target.email ?? null,
        phone: target.phone ?? null,
      }, { onConflict: 'id', ignoreDuplicates: true });
    if (profileError) throw profileError;

    const { data, error } = await supabase
      .from('event_staff')
      .upsert({ event_id: eventId, user_id: target.id, role, device_label: deviceLabel })
      .select('event_id, user_id, role, device_label, created_at')
      .single();
    if (error) throw error;

    res.status(201).json({ staff: data });
  } catch (error) {
    next(error);
  }
});
