import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';
import { getSupabase } from '../lib/supabase.js';

export const profileRouter = Router();
profileRouter.use(requireAuth);

function nameFromUser(user) {
  return user.user_metadata?.full_name
    ?? user.user_metadata?.name
    ?? user.email
    ?? user.phone
    ?? 'Guest';
}

async function ensureProfile(supabase, user) {
  const { error } = await supabase.from('profiles').upsert({
    id: user.id,
    display_name: nameFromUser(user),
    email: user.email ?? null,
    phone: user.phone ?? null,
  }, { onConflict: 'id', ignoreDuplicates: true });
  if (error) throw error;
}

profileRouter.get('/', async (req, res, next) => {
  try {
    const supabase = getSupabase();
    await ensureProfile(supabase, req.user);
    const { data, error } = await supabase
      .from('profiles')
      .select('display_name, bio, photo_url')
      .eq('id', req.user.id)
      .single();
    if (error) throw error;
    res.json({
      id: req.user.id,
      name: data.display_name,
      email: req.user.email ?? null,
      phone: req.user.phone ?? null,
      bio: data.bio,
      photo_url: data.photo_url,
    });
  } catch (error) {
    next(error);
  }
});

profileRouter.post('/', async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : nameFromUser(req.user);
    const bio = typeof req.body?.bio === 'string' ? req.body.bio.trim() : '';
    const photoUrl = typeof req.body?.photo_url === 'string' ? req.body.photo_url.trim() : '';
    if (!name || name.length > 100) return res.status(400).json({ error: 'Name is required (maximum 100 characters)' });
    if (bio.length > 500) return res.status(400).json({ error: 'Bio must be 500 characters or fewer' });
    if (photoUrl) {
      try {
        const parsed = new URL(photoUrl);
        if (!['https:', 'http:'].includes(parsed.protocol)) throw new Error('Invalid protocol');
      } catch {
        return res.status(400).json({ error: 'Photo URL must be a valid HTTP or HTTPS link' });
      }
    }

    const { data, error } = await supabase.from('profiles').upsert({
      id: req.user.id,
      display_name: name,
      email: req.user.email ?? null,
      phone: req.user.phone ?? null,
      bio: bio || null,
      photo_url: photoUrl || null,
    }, { onConflict: 'id' })
      .select('display_name, bio, photo_url')
      .single();
    if (error) throw error;
    res.json({ message: 'Profile saved', name: data.display_name, bio: data.bio, photo_url: data.photo_url });
  } catch (error) {
    next(error);
  }
});
