import { createClient } from '@supabase/supabase-js';

let authClient;

function getAuthClient() {
  if (authClient) return authClient;

  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return null;

  authClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return authClient;
}

export async function requireAuth(req, res, next) {
  const client = getAuthClient();
  if (!client) {
    return res.status(503).json({ error: 'Supabase is not configured on the server' });
  }

  const authorization = req.get('authorization') ?? '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return res.status(401).json({ error: 'Authentication required' });

  const { data, error } = await client.auth.getUser(match[1]);
  if (error || !data.user) {
    return res.status(401).json({ error: 'Invalid or expired access token' });
  }

  req.user = data.user;
  next();
}
