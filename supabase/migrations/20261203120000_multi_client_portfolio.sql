-- Lot 6A — Portefeuille multi-clients : clients, marques, Brand Kits cloud,
-- accès par client, invitations internes, journal d'activité et stockage des logos.
-- Règles : les propriétaires et administrateurs voient tous les clients de l'espace ;
-- les éditeurs et lecteurs ne voient que les clients qui leur sont affectés.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.business_workspaces(id) on delete cascade,
  name text not null,
  status text not null default 'active',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  constraint clients_name_length check (char_length(btrim(name)) between 1 and 100),
  constraint clients_status check (status in ('active', 'archived'))
);

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  client_id uuid not null,
  name text not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, client_id, workspace_id),
  foreign key (client_id, workspace_id) references public.clients(id, workspace_id) on delete cascade,
  constraint brands_name_length check (char_length(btrim(name)) between 1 and 100)
);

create table public.brand_kits (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  client_id uuid not null,
  brand_id uuid not null,
  name text not null,
  content jsonb not null default '{}',
  logo_path text,
  local_brand_kit_id text,
  version integer not null default 1,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (brand_id, client_id, workspace_id) references public.brands(id, client_id, workspace_id) on delete cascade,
  constraint brand_kits_name_length check (char_length(btrim(name)) between 1 and 100),
  constraint brand_kits_content_object check (jsonb_typeof(content) = 'object'),
  constraint brand_kits_content_size check (pg_column_size(content) <= 262144),
  constraint brand_kits_version_positive check (version > 0),
  constraint brand_kits_local_id_length check (local_brand_kit_id is null or char_length(local_brand_kit_id) between 1 and 200),
  constraint brand_kits_logo_path_length check (logo_path is null or char_length(logo_path) between 1 and 500)
);

create table public.client_access (
  workspace_id uuid not null,
  client_id uuid not null,
  user_id uuid not null,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (client_id, user_id),
  foreign key (client_id, workspace_id) references public.clients(id, workspace_id) on delete cascade,
  foreign key (workspace_id, user_id) references public.business_memberships(workspace_id, user_id) on delete cascade
);

create table public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.business_workspaces(id) on delete cascade,
  email text not null,
  role text not null,
  client_ids uuid[] not null default '{}',
  token_hash text not null unique,
  invited_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint workspace_invitations_role check (role in ('admin', 'editor', 'viewer')),
  constraint workspace_invitations_email_format check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  constraint workspace_invitations_client_count check (cardinality(client_ids) <= 200)
);

create table public.activity_log (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.business_workspaces(id) on delete cascade,
  client_id uuid,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id uuid,
  safe_metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  constraint activity_log_action_length check (char_length(action) between 1 and 80),
  constraint activity_log_target_type check (target_type in ('client', 'brand', 'brand_kit', 'member', 'client_access', 'invitation'))
);

create index clients_workspace_id_idx on public.clients(workspace_id);
create index clients_created_by_idx on public.clients(created_by);
create index brands_client_id_idx on public.brands(client_id);
create index brands_workspace_id_idx on public.brands(workspace_id);
create index brands_created_by_idx on public.brands(created_by);
create index brand_kits_brand_id_idx on public.brand_kits(brand_id);
create index brand_kits_client_id_idx on public.brand_kits(client_id);
create index brand_kits_workspace_updated_idx on public.brand_kits(workspace_id, updated_at desc);
create index brand_kits_created_by_idx on public.brand_kits(created_by);
create index brand_kits_updated_by_idx on public.brand_kits(updated_by);
create unique index brand_kits_local_id_unique on public.brand_kits(workspace_id, local_brand_kit_id) where local_brand_kit_id is not null;
create index client_access_user_id_idx on public.client_access(user_id);
create index client_access_workspace_user_idx on public.client_access(workspace_id, user_id);
create index client_access_granted_by_idx on public.client_access(granted_by);
create index workspace_invitations_workspace_idx on public.workspace_invitations(workspace_id, created_at desc);
create index workspace_invitations_invited_by_idx on public.workspace_invitations(invited_by);
create index workspace_invitations_accepted_by_idx on public.workspace_invitations(accepted_by);
create unique index workspace_invitations_pending_email_unique on public.workspace_invitations(workspace_id, email)
  where accepted_at is null and revoked_at is null;
create index activity_log_workspace_created_idx on public.activity_log(workspace_id, created_at desc);
create index activity_log_client_id_idx on public.activity_log(client_id);
create index activity_log_actor_user_id_idx on public.activity_log(actor_user_id);

-- ---------------------------------------------------------------------------
-- Fonctions privées d'autorisation
-- ---------------------------------------------------------------------------

create or replace function private.can_access_client(target_workspace_id uuid, target_client_id uuid, allowed_roles text[] default array['owner', 'admin', 'editor', 'viewer'])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1
    from public.business_memberships m
    where m.workspace_id = target_workspace_id
      and m.user_id = (select auth.uid())
      and m.role = any(allowed_roles)
      and (
        m.role in ('owner', 'admin')
        or exists (
          select 1 from public.client_access a
          where a.workspace_id = target_workspace_id
            and a.client_id = target_client_id
            and a.user_id = m.user_id
        )
      )
  );
$$;
revoke execute on function private.can_access_client(uuid, uuid, text[]) from public, anon;
grant execute on function private.can_access_client(uuid, uuid, text[]) to authenticated;

create or replace function private.try_uuid(value text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return value::uuid;
exception when others then
  return null;
end;
$$;
revoke execute on function private.try_uuid(text) from public, anon;
grant execute on function private.try_uuid(text) to authenticated;

-- Chemin attendu dans le bucket : <workspace_id>/<client_id>/<fichier>
create or replace function private.can_access_brand_asset(object_name text, allowed_roles text[] default array['owner', 'admin', 'editor', 'viewer'])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.clients c
    where c.workspace_id = private.try_uuid(split_part(object_name, '/', 1))
      and c.id = private.try_uuid(split_part(object_name, '/', 2))
      and split_part(object_name, '/', 3) <> ''
      and split_part(object_name, '/', 4) = ''
      and private.can_access_client(c.workspace_id, c.id, allowed_roles)
  );
$$;
revoke execute on function private.can_access_brand_asset(text, text[]) from public, anon;
grant execute on function private.can_access_brand_asset(text, text[]) to authenticated;

create or replace function private.log_activity(
  target_workspace_id uuid,
  target_client_id uuid,
  activity_action text,
  activity_target_type text,
  activity_target_id uuid,
  metadata jsonb default '{}'
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.activity_log(workspace_id, client_id, actor_user_id, action, target_type, target_id, safe_metadata)
  values (target_workspace_id, target_client_id, (select auth.uid()), activity_action, activity_target_type, activity_target_id, coalesce(metadata, '{}'));
$$;
revoke execute on function private.log_activity(uuid, uuid, text, text, uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Déclencheurs : identité de l'auteur, version, immutabilité du rattachement
-- ---------------------------------------------------------------------------

create or replace function private.prepare_scoped_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by = (select auth.uid());
    new.created_at = now();
    if tg_table_name = 'brand_kits' then
      new.version = 1;
      new.updated_by = (select auth.uid());
    end if;
  else
    if new.workspace_id is distinct from old.workspace_id
      or to_jsonb(new) ->> 'client_id' is distinct from to_jsonb(old) ->> 'client_id'
      or to_jsonb(new) ->> 'brand_id' is distinct from to_jsonb(old) ->> 'brand_id'
      or new.created_by is distinct from old.created_by
      or new.created_at is distinct from old.created_at then
      raise exception 'scope_change_forbidden';
    end if;
    if tg_table_name = 'brand_kits' then
      new.version = old.version + 1;
      new.updated_by = (select auth.uid());
    end if;
  end if;
  new.updated_at = now();
  return new;
end;
$$;
revoke execute on function private.prepare_scoped_row() from public, anon, authenticated;

create or replace function private.log_scoped_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.business_workspaces where id = old.workspace_id) then
    return old;
  end if;
  perform private.log_activity(
    old.workspace_id,
    (to_jsonb(old) ->> 'client_id')::uuid,
    'deleted',
    case tg_table_name when 'clients' then 'client' when 'brands' then 'brand' else 'brand_kit' end,
    old.id,
    jsonb_build_object('name', old.name)
  );
  return old;
end;
$$;
revoke execute on function private.log_scoped_deletion() from public, anon, authenticated;

create trigger clients_prepare before insert or update on public.clients for each row execute function private.prepare_scoped_row();
create trigger brands_prepare before insert or update on public.brands for each row execute function private.prepare_scoped_row();
create trigger brand_kits_prepare before insert or update on public.brand_kits for each row execute function private.prepare_scoped_row();
create trigger clients_log_delete after delete on public.clients for each row execute function private.log_scoped_deletion();
create trigger brands_log_delete after delete on public.brands for each row execute function private.log_scoped_deletion();
create trigger brand_kits_log_delete after delete on public.brand_kits for each row execute function private.log_scoped_deletion();

-- ---------------------------------------------------------------------------
-- Fonctions publiques (RPC) : membres, accès par client, invitations
-- ---------------------------------------------------------------------------

create or replace function public.grant_client_access(target_client_id uuid, target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_workspace_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'authentication_required'; end if;
  select workspace_id into target_workspace_id from public.clients where id = target_client_id;
  if target_workspace_id is null or not private.is_workspace_member(target_workspace_id, array['owner', 'admin']) then
    raise exception 'workspace_permission_denied';
  end if;
  if not exists (select 1 from public.business_memberships where workspace_id = target_workspace_id and user_id = target_user_id) then
    raise exception 'member_not_found';
  end if;
  insert into public.client_access(workspace_id, client_id, user_id, granted_by)
  values (target_workspace_id, target_client_id, target_user_id, (select auth.uid()))
  on conflict (client_id, user_id) do nothing;
  perform private.log_activity(target_workspace_id, target_client_id, 'access_granted', 'client_access', target_user_id);
end;
$$;
revoke execute on function public.grant_client_access(uuid, uuid) from public, anon;
grant execute on function public.grant_client_access(uuid, uuid) to authenticated;

create or replace function public.revoke_client_access(target_client_id uuid, target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_workspace_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'authentication_required'; end if;
  select workspace_id into target_workspace_id from public.clients where id = target_client_id;
  if target_workspace_id is null or not private.is_workspace_member(target_workspace_id, array['owner', 'admin']) then
    raise exception 'workspace_permission_denied';
  end if;
  delete from public.client_access where client_id = target_client_id and user_id = target_user_id;
  perform private.log_activity(target_workspace_id, target_client_id, 'access_revoked', 'client_access', target_user_id);
end;
$$;
revoke execute on function public.revoke_client_access(uuid, uuid) from public, anon;
grant execute on function public.revoke_client_access(uuid, uuid) to authenticated;

create or replace function public.set_workspace_member_role(target_workspace_id uuid, target_user_id uuid, new_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  member_role text;
begin
  if caller_id is null then raise exception 'authentication_required'; end if;
  if not private.is_workspace_member(target_workspace_id, array['owner', 'admin']) then raise exception 'workspace_permission_denied'; end if;
  if new_role not in ('admin', 'editor', 'viewer') then raise exception 'invalid_role'; end if;
  if target_user_id = caller_id then raise exception 'cannot_change_own_role'; end if;
  select role into member_role from public.business_memberships where workspace_id = target_workspace_id and user_id = target_user_id;
  if member_role is null then raise exception 'member_not_found'; end if;
  if member_role = 'owner' then raise exception 'owner_role_locked'; end if;
  if member_role = 'admin' and not private.is_workspace_member(target_workspace_id, array['owner']) then raise exception 'workspace_permission_denied'; end if;
  if new_role = 'admin' and not private.is_workspace_member(target_workspace_id, array['owner']) then raise exception 'workspace_permission_denied'; end if;
  update public.business_memberships set role = new_role where workspace_id = target_workspace_id and user_id = target_user_id;
  perform private.log_activity(target_workspace_id, null, 'role_changed', 'member', target_user_id, jsonb_build_object('from', member_role, 'to', new_role));
end;
$$;
revoke execute on function public.set_workspace_member_role(uuid, uuid, text) from public, anon;
grant execute on function public.set_workspace_member_role(uuid, uuid, text) to authenticated;

create or replace function public.remove_workspace_member(target_workspace_id uuid, target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  member_role text;
begin
  if caller_id is null then raise exception 'authentication_required'; end if;
  select role into member_role from public.business_memberships where workspace_id = target_workspace_id and user_id = target_user_id;
  if member_role is null then raise exception 'member_not_found'; end if;
  if member_role = 'owner' then raise exception 'owner_role_locked'; end if;
  if target_user_id <> caller_id then
    if not private.is_workspace_member(target_workspace_id, array['owner', 'admin']) then raise exception 'workspace_permission_denied'; end if;
    if member_role = 'admin' and not private.is_workspace_member(target_workspace_id, array['owner']) then raise exception 'workspace_permission_denied'; end if;
  end if;
  delete from public.business_memberships where workspace_id = target_workspace_id and user_id = target_user_id;
  perform private.log_activity(target_workspace_id, null, 'member_removed', 'member', target_user_id, jsonb_build_object('role', member_role));
end;
$$;
revoke execute on function public.remove_workspace_member(uuid, uuid) from public, anon;
grant execute on function public.remove_workspace_member(uuid, uuid) to authenticated;

-- Retourne le jeton en clair une seule fois ; seul son empreinte SHA-256 est conservée.
create or replace function public.create_workspace_invitation(target_workspace_id uuid, invitee_email text, invitee_role text, target_client_ids uuid[] default '{}')
returns table (invitation_id uuid, invitation_token text, invitation_expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  caller_id uuid := (select auth.uid());
  clean_email text := lower(btrim(invitee_email));
  clean_client_ids uuid[] := coalesce(target_client_ids, '{}');
  raw_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  new_id uuid;
  new_expiry timestamptz := now() + interval '7 days';
begin
  if caller_id is null then raise exception 'authentication_required'; end if;
  if not private.is_workspace_member(target_workspace_id, array['owner', 'admin']) then raise exception 'workspace_permission_denied'; end if;
  if invitee_role not in ('admin', 'editor', 'viewer') then raise exception 'invalid_role'; end if;
  if invitee_role = 'admin' and not private.is_workspace_member(target_workspace_id, array['owner']) then raise exception 'workspace_permission_denied'; end if;
  if clean_email is null or clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(clean_email) > 254 then raise exception 'invalid_email'; end if;
  if exists (
    select 1 from unnest(clean_client_ids) as requested(id)
    where not exists (select 1 from public.clients c where c.id = requested.id and c.workspace_id = target_workspace_id)
  ) then
    raise exception 'client_not_in_workspace';
  end if;
  if exists (
    select 1 from public.business_memberships m join auth.users u on u.id = m.user_id
    where m.workspace_id = target_workspace_id and lower(u.email) = clean_email
  ) then
    raise exception 'already_member';
  end if;
  update public.workspace_invitations
     set revoked_at = now()
   where workspace_id = target_workspace_id and email = clean_email and accepted_at is null and revoked_at is null;
  insert into public.workspace_invitations(workspace_id, email, role, client_ids, token_hash, invited_by, expires_at)
  values (target_workspace_id, clean_email, invitee_role, clean_client_ids, encode(sha256(convert_to(raw_token, 'UTF8')), 'hex'), caller_id, new_expiry)
  returning id into new_id;
  perform private.log_activity(target_workspace_id, null, 'invitation_created', 'invitation', new_id, jsonb_build_object('role', invitee_role, 'client_count', cardinality(clean_client_ids)));
  return query select new_id, raw_token, new_expiry;
end;
$$;
revoke execute on function public.create_workspace_invitation(uuid, text, text, uuid[]) from public, anon;
grant execute on function public.create_workspace_invitation(uuid, text, text, uuid[]) to authenticated;

create or replace function public.accept_workspace_invitation(invitation_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  caller_email text;
  invitation public.workspace_invitations%rowtype;
begin
  if caller_id is null then raise exception 'authentication_required'; end if;
  if invitation_token is null or char_length(invitation_token) <> 64 then raise exception 'invitation_invalid'; end if;
  select lower(email) into caller_email from auth.users where id = caller_id;
  select * into invitation from public.workspace_invitations
   where token_hash = encode(sha256(convert_to(invitation_token, 'UTF8')), 'hex')
   for update;
  if invitation.id is null or invitation.revoked_at is not null or invitation.accepted_at is not null or invitation.expires_at <= now() then
    raise exception 'invitation_invalid';
  end if;
  if caller_email is distinct from invitation.email then raise exception 'invitation_email_mismatch'; end if;
  if exists (select 1 from public.business_memberships where workspace_id = invitation.workspace_id and user_id = caller_id) then
    raise exception 'already_member';
  end if;
  insert into public.business_memberships(workspace_id, user_id, role) values (invitation.workspace_id, caller_id, invitation.role);
  insert into public.client_access(workspace_id, client_id, user_id, granted_by)
  select invitation.workspace_id, c.id, caller_id, invitation.invited_by
    from public.clients c
   where c.workspace_id = invitation.workspace_id and c.id = any(invitation.client_ids)
  on conflict (client_id, user_id) do nothing;
  update public.workspace_invitations set accepted_at = now(), accepted_by = caller_id where id = invitation.id;
  perform private.log_activity(invitation.workspace_id, null, 'invitation_accepted', 'invitation', invitation.id, jsonb_build_object('role', invitation.role));
  return invitation.workspace_id;
end;
$$;
revoke execute on function public.accept_workspace_invitation(text) from public, anon;
grant execute on function public.accept_workspace_invitation(text) to authenticated;

create or replace function public.revoke_workspace_invitation(target_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_workspace_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'authentication_required'; end if;
  select workspace_id into target_workspace_id from public.workspace_invitations where id = target_invitation_id;
  if target_workspace_id is null or not private.is_workspace_member(target_workspace_id, array['owner', 'admin']) then
    raise exception 'workspace_permission_denied';
  end if;
  update public.workspace_invitations set revoked_at = now()
   where id = target_invitation_id and accepted_at is null and revoked_at is null;
  perform private.log_activity(target_workspace_id, null, 'invitation_revoked', 'invitation', target_invitation_id);
end;
$$;
revoke execute on function public.revoke_workspace_invitation(uuid) from public, anon;
grant execute on function public.revoke_workspace_invitation(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.clients enable row level security;
alter table public.brands enable row level security;
alter table public.brand_kits enable row level security;
alter table public.client_access enable row level security;
alter table public.workspace_invitations enable row level security;
alter table public.activity_log enable row level security;

create policy clients_select_access on public.clients for select to authenticated
  using ((select private.can_access_client(workspace_id, id)));
create policy clients_insert_admin on public.clients for insert to authenticated
  with check ((select private.is_workspace_member(workspace_id, array['owner', 'admin'])));
create policy clients_update_admin on public.clients for update to authenticated
  using ((select private.is_workspace_member(workspace_id, array['owner', 'admin'])))
  with check ((select private.is_workspace_member(workspace_id, array['owner', 'admin'])));
create policy clients_delete_admin on public.clients for delete to authenticated
  using ((select private.is_workspace_member(workspace_id, array['owner', 'admin'])));

create policy brands_select_access on public.brands for select to authenticated
  using ((select private.can_access_client(workspace_id, client_id)));
create policy brands_insert_editor on public.brands for insert to authenticated
  with check ((select private.can_access_client(workspace_id, client_id, array['owner', 'admin', 'editor'])));
create policy brands_update_editor on public.brands for update to authenticated
  using ((select private.can_access_client(workspace_id, client_id, array['owner', 'admin', 'editor'])))
  with check ((select private.can_access_client(workspace_id, client_id, array['owner', 'admin', 'editor'])));
create policy brands_delete_admin on public.brands for delete to authenticated
  using ((select private.can_access_client(workspace_id, client_id, array['owner', 'admin'])));

create policy brand_kits_select_access on public.brand_kits for select to authenticated
  using ((select private.can_access_client(workspace_id, client_id)));
create policy brand_kits_insert_editor on public.brand_kits for insert to authenticated
  with check ((select private.can_access_client(workspace_id, client_id, array['owner', 'admin', 'editor'])));
create policy brand_kits_update_editor on public.brand_kits for update to authenticated
  using ((select private.can_access_client(workspace_id, client_id, array['owner', 'admin', 'editor'])))
  with check ((select private.can_access_client(workspace_id, client_id, array['owner', 'admin', 'editor'])));
create policy brand_kits_delete_admin on public.brand_kits for delete to authenticated
  using ((select private.can_access_client(workspace_id, client_id, array['owner', 'admin'])));

create policy client_access_select on public.client_access for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_workspace_member(workspace_id, array['owner', 'admin'])));

create policy workspace_invitations_select_admin on public.workspace_invitations for select to authenticated
  using ((select private.is_workspace_member(workspace_id, array['owner', 'admin'])));

create policy activity_log_select_admin on public.activity_log for select to authenticated
  using ((select private.is_workspace_member(workspace_id, array['owner', 'admin'])));

revoke all on public.clients, public.brands, public.brand_kits, public.client_access, public.workspace_invitations, public.activity_log from anon, authenticated;
grant select, insert, update, delete on public.clients, public.brands, public.brand_kits to authenticated;
grant select on public.client_access to authenticated;
grant select (id, workspace_id, email, role, client_ids, invited_by, expires_at, accepted_at, accepted_by, revoked_at, created_at)
  on public.workspace_invitations to authenticated;
grant select on public.activity_log to authenticated;

-- ---------------------------------------------------------------------------
-- Stockage privé des logos : brand-assets/<workspace_id>/<client_id>/<fichier>
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brand-assets', 'brand-assets', false, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy brand_assets_select on storage.objects for select to authenticated
  using (bucket_id = 'brand-assets' and (select private.can_access_brand_asset(name)));
create policy brand_assets_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'brand-assets' and (select private.can_access_brand_asset(name, array['owner', 'admin', 'editor'])));
create policy brand_assets_update on storage.objects for update to authenticated
  using (bucket_id = 'brand-assets' and (select private.can_access_brand_asset(name, array['owner', 'admin', 'editor'])))
  with check (bucket_id = 'brand-assets' and (select private.can_access_brand_asset(name, array['owner', 'admin', 'editor'])));
create policy brand_assets_delete on storage.objects for delete to authenticated
  using (bucket_id = 'brand-assets' and (select private.can_access_brand_asset(name, array['owner', 'admin', 'editor'])));
