-- Prototype schema for events, invitation passes, family members, and scan history.
-- Run in the Supabase SQL Editor. Authentication identities are Supabase Auth UUIDs.

create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  phone text unique,
  email text,
  bio text check (bio is null or length(bio) <= 500),
  photo_url text,
  created_at timestamptz not null default now()
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id),
  name text not null,
  custom_message text,
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'active', 'closed', 'cancelled')),
  created_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create table public.event_staff (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('scanner', 'manager')),
  device_label text,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  recipient_phone text,
  recipient_email text,
  guest_limit integer not null default 1 check (guest_limit > 0),
  claimed_by uuid references public.profiles(id),
  status text not null default 'pending' check (status in ('pending', 'claimed', 'completed', 'revoked', 'expired')),
  claim_token_hash text unique,
  pass_token_hash text unique,
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  check (recipient_phone is not null or recipient_email is not null)
);

create table public.invitation_members (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.invitations(id) on delete cascade,
  display_name text not null,
  phone text,
  checked_in_at timestamptz,
  checked_in_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.scans (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.invitations(id),
  event_id uuid not null references public.events(id),
  scanner_id uuid not null references public.profiles(id),
  device_label text,
  result text not null check (result in ('pending_otp', 'accepted', 'duplicate', 'invalid', 'revoked', 'expired', 'capacity_reached')),
  scanned_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);

create index invitations_event_id_idx on public.invitations(event_id);
create index invitation_members_invitation_id_idx on public.invitation_members(invitation_id);
create index scans_invitation_scanned_at_idx on public.scans(invitation_id, scanned_at desc);
create index scans_event_scanned_at_idx on public.scans(event_id, scanned_at desc);

create unique index one_successful_scan_per_invitation_idx
  on public.scans(invitation_id) where result = 'accepted';

create table public.scan_challenges (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null unique references public.scans(id) on delete cascade,
  invitation_id uuid not null references public.invitations(id),
  event_id uuid not null references public.events(id),
  scanner_id uuid not null references public.profiles(id),
  otp_mode text not null check (otp_mode in ('console', 'supabase')),
  otp_hash text,
  attempts integer not null default 0 check (attempts >= 0),
  status text not null default 'pending' check (status in ('pending', 'completed', 'failed', 'expired')),
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

create index scan_challenges_invitation_created_idx on public.scan_challenges(invitation_id, created_at desc);

-- Complete one family pass check-in atomically after the OTP has been verified.
create or replace function public.complete_invitation_scan(p_challenge_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  challenge public.scan_challenges%rowtype;
  invitation public.invitations%rowtype;
  event_status text;
  total_guests integer;
  checked_in integer;
  prior_scan timestamptz;
begin
  select * into challenge
    from public.scan_challenges
    where id = p_challenge_id
    for update;
  if not found then raise exception 'scan challenge not found'; end if;
  if challenge.status <> 'pending' or challenge.expires_at <= now() then
    raise exception 'scan challenge expired or already used';
  end if;
  if challenge.verified_at is null then raise exception 'scan OTP has not been verified'; end if;

  select * into invitation
    from public.invitations
    where id = challenge.invitation_id
    for update;
  if not found then raise exception 'invitation not found'; end if;
  if invitation.status = 'completed' then
    select scanned_at into prior_scan
      from public.scans
      where invitation_id = invitation.id and result = 'accepted'
      limit 1;
    update public.scans set result = 'duplicate' where id = challenge.scan_id;
    update public.scan_challenges set status = 'completed' where id = challenge.id;
    return jsonb_build_object('result', 'duplicate', 'previous_scan_at', prior_scan);
  end if;
  if invitation.status <> 'claimed' then raise exception 'invitation is not active'; end if;

  select status into event_status from public.events where id = invitation.event_id;
  if event_status <> 'active' then raise exception 'event is not active'; end if;

  select count(*) into total_guests
    from public.invitation_members where invitation_id = invitation.id;
  if total_guests = 0 then raise exception 'register at least one guest before scanning'; end if;
  if total_guests > invitation.guest_limit then raise exception 'guest limit exceeded'; end if;

  update public.invitation_members
    set checked_in_at = now(), checked_in_by = challenge.scanner_id
    where invitation_id = invitation.id and checked_in_at is null;
  get diagnostics checked_in = row_count;

  update public.scans set result = 'accepted' where id = challenge.scan_id;
  update public.scan_challenges set status = 'completed' where id = challenge.id;
  update public.invitations set status = 'completed' where id = invitation.id;

  return jsonb_build_object('result', 'accepted', 'checked_in_count', checked_in, 'guest_count', total_guests);
end;
$$;

revoke all on function public.complete_invitation_scan(uuid) from public, anon, authenticated;
grant execute on function public.complete_invitation_scan(uuid) to service_role;

-- Serialize group-member registration per invitation so two concurrent requests
-- cannot exceed its guest_limit. This function is called only by the Express API
-- using the server-only service-role credential after checking the user's JWT.
create or replace function public.register_invitation_members(
  p_invitation_id uuid,
  p_claimed_by uuid,
  p_names text[]
)
returns setof public.invitation_members
language plpgsql
security definer
set search_path = public
as $$
declare
  target public.invitations%rowtype;
  current_count integer;
begin
  select * into target
    from public.invitations
    where id = p_invitation_id
    for update;

  if not found then
    raise exception 'invitation not found';
  end if;
  if target.claimed_by is distinct from p_claimed_by then
    raise exception 'invitation not claimed by this user';
  end if;
  if target.status <> 'claimed' then
    raise exception 'invitation is not active';
  end if;
  if p_names is null or cardinality(p_names) = 0 then
    raise exception 'at least one member name is required';
  end if;

  select count(*) into current_count
    from public.invitation_members
    where invitation_id = p_invitation_id;

  if current_count + cardinality(p_names) > target.guest_limit then
    raise exception 'guest limit exceeded';
  end if;

  return query
    insert into public.invitation_members (invitation_id, display_name)
    select p_invitation_id, names.member_name
      from unnest(p_names) as names(member_name)
    returning *;
end;
$$;

revoke all on function public.register_invitation_members(uuid, uuid, text[]) from public, anon, authenticated;
grant execute on function public.register_invitation_members(uuid, uuid, text[]) to service_role;

-- Keep RLS enabled. Add narrow policies or route privileged writes through
-- Express after verifying the caller's Supabase Auth access token.
alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.event_staff enable row level security;
alter table public.invitations enable row level security;
alter table public.invitation_members enable row level security;
alter table public.scans enable row level security;
alter table public.scan_challenges enable row level security;
