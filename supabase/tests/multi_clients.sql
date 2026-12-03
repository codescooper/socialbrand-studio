-- Lot 6A — tests d'isolation multi-clients. Tout est annulé en fin de script.
begin;

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-4000-8000-000000000001', 'owner-a@example.test', '{}', '{}', now(), now()),
  ('a0000000-0000-4000-8000-000000000002', 'editor-a1@example.test', '{}', '{}', now(), now()),
  ('a0000000-0000-4000-8000-000000000003', 'viewer-a1@example.test', '{}', '{}', now(), now()),
  ('a0000000-0000-4000-8000-000000000004', 'intrus@example.test', '{}', '{}', now(), now()),
  ('b0000000-0000-4000-8000-000000000001', 'owner-b@example.test', '{}', '{}', now(), now());

create temporary table test_ids (key text primary key, value text not null) on commit drop;
grant all on test_ids to authenticated;

-- Propriétaire A : espace, deux clients, une marque et un Brand Kit chacun.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-000000000001', true);
do $$
declare
  ws uuid := public.create_business_workspace('Agence A');
  c1 uuid;
  c2 uuid;
  b1 uuid;
  b2 uuid;
  k1 uuid;
  k2 uuid;
begin
  insert into public.clients(workspace_id, name) values (ws, 'Client A1') returning id into c1;
  insert into public.clients(workspace_id, name) values (ws, 'Client A2') returning id into c2;
  insert into public.brands(workspace_id, client_id, name) values (ws, c1, 'Marque A1') returning id into b1;
  insert into public.brands(workspace_id, client_id, name) values (ws, c2, 'Marque A2') returning id into b2;
  insert into public.brand_kits(workspace_id, client_id, brand_id, name, content) values (ws, c1, b1, 'Kit A1', '{"primary":"#FFD600"}') returning id into k1;
  insert into public.brand_kits(workspace_id, client_id, brand_id, name, content) values (ws, c2, b2, 'Kit A2', '{"primary":"#0D0D0D"}') returning id into k2;
  insert into test_ids values ('ws', ws), ('c1', c1), ('c2', c2), ('b1', b1), ('b2', b2), ('k1', k1), ('k2', k2);

  -- Invitations : éditeur et lecteur limités au client A1.
  insert into test_ids select 'token_editor', invitation_token from public.create_workspace_invitation(ws, ' Editor-A1@Example.test ', 'editor', array[c1]);
  insert into test_ids select 'token_viewer', invitation_token from public.create_workspace_invitation(ws, 'viewer-a1@example.test', 'viewer', array[c1]);

  if (select count(*) from public.clients) <> 2 then raise exception 'owner_should_see_two_clients'; end if;
  if (select version from public.brand_kits where id = k1) <> 1 then raise exception 'initial_version_should_be_1'; end if;
  if (select created_by from public.clients where id = c1) <> 'a0000000-0000-4000-8000-000000000001' then raise exception 'created_by_not_forced'; end if;

  begin
    perform public.create_workspace_invitation(ws, 'pas-un-email', 'editor', '{}');
    raise exception 'invalid_email_accepted';
  exception when others then
    if sqlerrm <> 'invalid_email' then raise; end if;
  end;
  begin
    perform public.create_workspace_invitation(ws, 'x@example.test', 'owner', '{}');
    raise exception 'owner_invitation_accepted';
  exception when others then
    if sqlerrm <> 'invalid_role' then raise; end if;
  end;
  begin
    perform public.create_workspace_invitation(ws, 'x@example.test', 'editor', array['00000000-0000-4000-8000-000000000000'::uuid]);
    raise exception 'foreign_client_accepted';
  exception when others then
    if sqlerrm <> 'client_not_in_workspace' then raise; end if;
  end;
end;
$$;
reset role;

-- Propriétaire B : son propre espace.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000001', true);
do $$
declare
  ws_b uuid := public.create_business_workspace('Agence B');
begin
  insert into public.clients(workspace_id, name) values (ws_b, 'Client B1');
  if (select count(*) from public.clients) <> 1 then raise exception 'owner_b_sees_other_workspace'; end if;
  if (select count(*) from public.brand_kits) <> 0 then raise exception 'owner_b_sees_foreign_brand_kits'; end if;
  begin
    insert into public.clients(workspace_id, name) select value::uuid, 'Pirate' from test_ids where key = 'ws';
    raise exception 'owner_b_inserted_into_workspace_a';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

-- Intrus : ne peut pas utiliser l'invitation d'un autre e-mail.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-000000000004', true);
do $$
begin
  perform public.accept_workspace_invitation((select value from test_ids where key = 'token_editor'));
  raise exception 'intruder_accepted_invitation';
exception when others then
  if sqlerrm <> 'invitation_email_mismatch' then raise; end if;
end;
$$;
reset role;

-- Éditeur A1 : accepte l'invitation, voit et modifie seulement A1.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-000000000002', true);
do $$
declare
  ws uuid := (select value::uuid from test_ids where key = 'ws');
  c1 uuid := (select value::uuid from test_ids where key = 'c1');
  c2 uuid := (select value::uuid from test_ids where key = 'c2');
  b1 uuid := (select value::uuid from test_ids where key = 'b1');
  b2 uuid := (select value::uuid from test_ids where key = 'b2');
  k1 uuid := (select value::uuid from test_ids where key = 'k1');
  k2 uuid := (select value::uuid from test_ids where key = 'k2');
  affected integer;
begin
  if public.accept_workspace_invitation((select value from test_ids where key = 'token_editor')) <> ws then raise exception 'accept_returned_wrong_workspace'; end if;
  begin
    perform public.accept_workspace_invitation((select value from test_ids where key = 'token_editor'));
    raise exception 'invitation_reused';
  exception when others then
    if sqlerrm <> 'invitation_invalid' then raise; end if;
  end;

  if (select count(*) from public.clients) <> 1 or not exists (select 1 from public.clients where id = c1) then raise exception 'editor_client_isolation_failed'; end if;
  if exists (select 1 from public.brands where id = b2) then raise exception 'editor_sees_foreign_brand'; end if;
  if exists (select 1 from public.brand_kits where id = k2) then raise exception 'editor_sees_foreign_brand_kit'; end if;
  if (select count(*) from public.activity_log) <> 0 then raise exception 'editor_sees_activity_log'; end if;
  if (select count(*) from public.workspace_invitations) <> 0 then raise exception 'editor_sees_invitations'; end if;

  update public.brand_kits set content = '{"primary":"#FFC400"}' where id = k1 and version = 1;
  get diagnostics affected = row_count;
  if affected <> 1 or (select version from public.brand_kits where id = k1) <> 2 then raise exception 'version_not_incremented'; end if;
  update public.brand_kits set content = '{"primary":"#000000"}' where id = k1 and version = 1;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'stale_version_overwrote_brand_kit'; end if;

  update public.brand_kits set name = 'Piraté' where id = k2;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'editor_updated_foreign_brand_kit'; end if;
  delete from public.brand_kits where id = k1;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'editor_deleted_brand_kit'; end if;

  insert into public.brands(workspace_id, client_id, name) values (ws, c1, 'Nouvelle marque A1') returning id into b1;
  begin
    insert into public.brands(workspace_id, client_id, name) values (ws, c2, 'Marque pirate');
    raise exception 'editor_inserted_foreign_brand';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.clients(workspace_id, name) values (ws, 'Client pirate');
    raise exception 'editor_created_client';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.brand_kits set brand_id = b1 where id = k1;
    raise exception 'scope_change_allowed';
  exception when others then
    if sqlerrm <> 'scope_change_forbidden' then raise; end if;
  end;
  begin
    perform public.create_workspace_invitation(ws, 'autre@example.test', 'viewer', '{}');
    raise exception 'editor_created_invitation';
  exception when others then
    if sqlerrm <> 'workspace_permission_denied' then raise; end if;
  end;
  begin
    perform public.grant_client_access(c2, 'a0000000-0000-4000-8000-000000000002');
    raise exception 'editor_granted_self_access';
  exception when others then
    if sqlerrm <> 'workspace_permission_denied' then raise; end if;
  end;

  insert into storage.objects(bucket_id, name) values ('brand-assets', ws || '/' || c1 || '/logo.png');
  begin
    insert into storage.objects(bucket_id, name) values ('brand-assets', ws || '/' || c2 || '/logo.png');
    raise exception 'editor_foreign_asset_allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects(bucket_id, name) values ('brand-assets', ws || '/' || c1 || '/../x/logo.png');
    raise exception 'nested_asset_path_allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects(bucket_id, name) values ('brand-assets', 'pas-un-uuid/' || c1 || '/logo.png');
    raise exception 'malformed_asset_path_allowed';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

-- Lecteur A1 : lecture seule.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-000000000003', true);
do $$
declare
  ws uuid := (select value::uuid from test_ids where key = 'ws');
  c1 uuid := (select value::uuid from test_ids where key = 'c1');
  k1 uuid := (select value::uuid from test_ids where key = 'k1');
  affected integer;
begin
  perform public.accept_workspace_invitation((select value from test_ids where key = 'token_viewer'));
  if not exists (select 1 from public.brand_kits where id = k1) then raise exception 'viewer_cannot_read'; end if;
  update public.brand_kits set name = 'Modifié' where id = k1;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'viewer_updated_brand_kit'; end if;
  begin
    insert into public.brands(workspace_id, client_id, name) values (ws, c1, 'Marque lecteur');
    raise exception 'viewer_inserted_brand';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from storage.objects where bucket_id = 'brand-assets') <> 1 then raise exception 'viewer_cannot_read_asset'; end if;
  begin
    insert into storage.objects(bucket_id, name) values ('brand-assets', ws || '/' || c1 || '/viewer.png');
    raise exception 'viewer_can_upload_asset';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

-- Propriétaire A : gestion des membres et journal.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-000000000001', true);
do $$
declare
  ws uuid := (select value::uuid from test_ids where key = 'ws');
  c2 uuid := (select value::uuid from test_ids where key = 'c2');
begin
  perform public.grant_client_access(c2, 'a0000000-0000-4000-8000-000000000003');
  if (select count(*) from public.client_access where user_id = 'a0000000-0000-4000-8000-000000000003') <> 2 then raise exception 'grant_access_failed'; end if;
  perform public.revoke_client_access(c2, 'a0000000-0000-4000-8000-000000000003');
  perform public.set_workspace_member_role(ws, 'a0000000-0000-4000-8000-000000000003', 'editor');
  begin
    perform public.set_workspace_member_role(ws, 'a0000000-0000-4000-8000-000000000001', 'viewer');
    raise exception 'owner_changed_own_role';
  exception when others then
    if sqlerrm <> 'cannot_change_own_role' then raise; end if;
  end;
  perform public.remove_workspace_member(ws, 'a0000000-0000-4000-8000-000000000002');
  if exists (select 1 from public.client_access where user_id = 'a0000000-0000-4000-8000-000000000002') then raise exception 'access_not_removed_with_member'; end if;
  if (select count(*) from public.activity_log where workspace_id = ws) < 5 then raise exception 'activity_not_logged'; end if;
  delete from public.clients where id = c2;
  if not exists (select 1 from public.activity_log where action = 'deleted' and target_type = 'brand_kit') then raise exception 'cascade_deletion_not_logged'; end if;
end;
$$;
reset role;

-- Propriétaire B : ne voit toujours rien de l'agence A, logos compris.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000001', true);
do $$
begin
  if (select count(*) from storage.objects) <> 0 then raise exception 'owner_b_sees_foreign_assets'; end if;
  if (select count(*) from public.brands) <> 0 then raise exception 'owner_b_sees_foreign_brands'; end if;
  if (select count(*) from public.activity_log) <> 0 then raise exception 'owner_b_sees_foreign_activity'; end if;
end;
$$;
reset role;

-- Contrôles de privilèges.
do $$
begin
  if has_column_privilege('authenticated', 'public.workspace_invitations', 'token_hash', 'select') then raise exception 'token_hash_readable'; end if;
  if has_table_privilege('anon', 'public.clients', 'select') then raise exception 'clients_visible_to_anon'; end if;
  if has_table_privilege('authenticated', 'public.activity_log', 'insert') then raise exception 'activity_log_writable'; end if;
  if has_table_privilege('authenticated', 'public.client_access', 'insert') then raise exception 'client_access_writable'; end if;
  if (select public from storage.buckets where id = 'brand-assets') then raise exception 'brand_assets_bucket_public'; end if;
end;
$$;

select 'multi_clients: OK' as result;
rollback;
