-- =====================================================================
-- Solar EPC ERP · Phase 1 · 001 Core
-- Users, roles & permissions, settings, numbering, audit log, helpers.
-- Money columns are numeric(12,2) everywhere (never float).
-- =====================================================================

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------

-- Sets updated_at / updated_by on every update.
create or replace function public.tg_set_updated()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;

-- Sets created_by / updated_by on insert when not supplied.
create or replace function public.tg_set_created()
returns trigger language plpgsql as $$
begin
  new.created_by := coalesce(new.created_by, auth.uid());
  new.updated_by := coalesce(new.updated_by, auth.uid());
  return new;
end $$;

-- Financial year label for a date. April–March.
-- fy_start_year('2026-05-10') = 2026 ; fy_start_year('2027-02-01') = 2026
create or replace function public.fy_start_year(d date default current_date)
returns int language sql immutable as $$
  select case when extract(month from d) >= 4
              then extract(year from d)::int
              else extract(year from d)::int - 1 end
$$;

-- ---------------------------------------------------------------------
-- Profiles (one row per auth user)
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  email       text,
  mobile      text check (mobile is null or mobile ~ '^[6-9][0-9]{9}$'),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid,
  updated_by  uuid
);

-- ---------------------------------------------------------------------
-- Roles & permissions (admin-configurable, multi-role per user)
-- ---------------------------------------------------------------------
-- scope: 'all' = every record, 'own' = records created by / assigned to the user,
--        'assigned' = records where the user is assigned (engineer, manager...),
--        'none' = no access.
create table public.roles (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,          -- stable key used in code: admin, sales, ...
  name        text not null,                 -- display name (admin can rename)
  description text,
  is_system   boolean not null default false, -- admin role cannot be deleted
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid,
  updated_by  uuid
);

create table public.role_permissions (
  role_id     uuid not null references public.roles(id) on delete cascade,
  module      text not null,  -- leads, survey, quotation, projects, procurement, grn,
                              -- subsidy, payments, vendor_bills, closure, settings, reports
  can_view    boolean not null default false,
  can_create  boolean not null default false,
  can_edit    boolean not null default false,
  can_approve boolean not null default false,
  scope       text not null default 'all' check (scope in ('all','own','assigned','none')),
  primary key (role_id, module)
);

create table public.user_roles (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  role_id    uuid not null references public.roles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

-- Is the current user an Owner/Admin?
create or replace function public.is_admin(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from user_roles ur join roles r on r.id = ur.role_id
    where ur.user_id = uid and r.code = 'admin'
  )
$$;

-- Combined permission check across all of the user's roles.
-- action: view | create | edit | approve
create or replace function public.has_perm(p_module text, p_action text, uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin(uid) or exists (
    select 1
    from user_roles ur
    join role_permissions rp on rp.role_id = ur.role_id
    join profiles p on p.id = ur.user_id and p.is_active
    where ur.user_id = uid
      and rp.module = p_module
      and rp.scope <> 'none'
      and case p_action
            when 'view'    then rp.can_view
            when 'create'  then rp.can_create
            when 'edit'    then rp.can_edit
            when 'approve' then rp.can_approve
            else false end
  )
$$;

-- Widest scope the user has for a module: all > own > assigned > none.
create or replace function public.perm_scope(p_module text, uid uuid default auth.uid())
returns text language sql stable security definer set search_path = public as $$
  select case
    when public.is_admin(uid) then 'all'
    else coalesce((
      select rp.scope
      from user_roles ur
      join role_permissions rp on rp.role_id = ur.role_id
      where ur.user_id = uid and rp.module = p_module and rp.can_view
      order by case rp.scope when 'all' then 1 when 'own' then 2 when 'assigned' then 3 else 4 end
      limit 1
    ), 'none') end
$$;

-- New auth user -> profile. The very first user becomes Owner/Admin.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  admin_role uuid;
begin
  insert into profiles (id, full_name, email, mobile)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email,''), '@', 1)),
    new.email,
    nullif(new.raw_user_meta_data->>'mobile', '')
  );

  if not exists (select 1 from user_roles) then
    select id into admin_role from roles where code = 'admin';
    if admin_role is not null then
      insert into user_roles (user_id, role_id) values (new.id, admin_role);
    end if;
  end if;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Settings: company profile + configurable thresholds (single rows)
-- ---------------------------------------------------------------------
create table public.company_profile (
  id            int primary key default 1 check (id = 1),
  name          text not null default 'Solar EPC Company',
  gstin         text,
  pan           text,
  address       text,
  city          text,
  state_code    text,
  pin           text,
  phone         text,
  email         text,
  logo_path     text,
  bank_name     text,
  bank_account  text,
  bank_ifsc     text,
  bank_branch   text,
  updated_at    timestamptz not null default now(),
  updated_by    uuid
);

create table public.app_settings (
  key         text primary key,
  value       jsonb not null,
  description text,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

-- Read a numeric setting with a fallback.
create or replace function public.setting_num(p_key text, p_default numeric)
returns numeric language sql stable as $$
  select coalesce((select (value #>> '{}')::numeric from public.app_settings where key = p_key), p_default)
$$;

-- ---------------------------------------------------------------------
-- Document numbering: unique, gap-free per financial year, server only.
-- ---------------------------------------------------------------------
create table public.doc_sequences (
  doc_type text not null,   -- PRJ, QT, PR, PO, GRN, INV, RCT
  fy       int  not null,   -- FY start year, e.g. 2026 for 2026-27
  last_no  int  not null default 0,
  primary key (doc_type, fy)
);

-- Returns e.g. PRJ-26-0001, QT-26-0004, INV/26-27/0001.
-- Uses a row lock (upsert ... returning) so concurrent callers never get the same number.
create or replace function public.next_doc_number(p_doc_type text, p_date date default current_date)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_fy int := public.fy_start_year(p_date);
  v_no int;
  yy   text := lpad((v_fy % 100)::text, 2, '0');
  yy2  text := lpad(((v_fy + 1) % 100)::text, 2, '0');
begin
  insert into doc_sequences (doc_type, fy, last_no) values (p_doc_type, v_fy, 1)
  on conflict (doc_type, fy) do update set last_no = doc_sequences.last_no + 1
  returning last_no into v_no;

  if p_doc_type = 'INV' then
    return format('INV/%s-%s/%s', yy, yy2, lpad(v_no::text, 4, '0'));
  end if;
  return format('%s-%s-%s', p_doc_type, yy, lpad(v_no::text, 4, '0'));
end $$;

-- ---------------------------------------------------------------------
-- Activity log: field-level old/new values on every audited table.
-- ---------------------------------------------------------------------
create table public.activity_log (
  id          bigint generated always as identity primary key,
  entity      text not null,
  entity_id   text not null,
  action      text not null,          -- insert | update | delete | status | note | custom
  old_values  jsonb,
  new_values  jsonb,
  reason      text,
  user_id     uuid,
  created_at  timestamptz not null default now()
);
create index activity_log_entity_idx on public.activity_log (entity, entity_id, created_at desc);

create or replace function public.tg_audit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  o jsonb; n jsonb; diff_old jsonb := '{}'; diff_new jsonb := '{}'; k text; rid text;
begin
  o := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  rid := coalesce(coalesce(n, o)->>'id',
                  concat_ws(':', coalesce(n, o)->>'role_id', coalesce(n, o)->>'user_id', coalesce(n, o)->>'module'));
  if tg_op = 'INSERT' then
    insert into activity_log (entity, entity_id, action, new_values, user_id)
    values (tg_table_name, rid, 'insert', n, auth.uid());
    return new;
  elsif tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if k in ('updated_at','updated_by','search') then continue; end if;
      if (o->k) is distinct from (n->k) then
        diff_old := diff_old || jsonb_build_object(k, o->k);
        diff_new := diff_new || jsonb_build_object(k, n->k);
      end if;
    end loop;
    if diff_new <> '{}'::jsonb then
      insert into activity_log (entity, entity_id, action, old_values, new_values, user_id)
      values (tg_table_name, rid, 'update', diff_old, diff_new, auth.uid());
    end if;
    return new;
  else
    insert into activity_log (entity, entity_id, action, old_values, user_id)
    values (tg_table_name, rid, 'delete', o, auth.uid());
    return old;
  end if;
end $$;

-- Attach created/updated/audit triggers to a table in one call.
create or replace function public.attach_std_triggers(p_table text, p_audit boolean default true)
returns void language plpgsql as $$
begin
  execute format('create trigger %I before insert on public.%I for each row execute function public.tg_set_created()', p_table || '_created', p_table);
  execute format('create trigger %I before update on public.%I for each row execute function public.tg_set_updated()', p_table || '_updated', p_table);
  if p_audit then
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.tg_audit()', p_table || '_audit', p_table);
  end if;
end $$;

select public.attach_std_triggers('profiles');
select public.attach_std_triggers('roles');

create trigger role_permissions_audit after insert or update or delete on public.role_permissions
  for each row execute function public.tg_audit();
create trigger user_roles_audit after insert or update or delete on public.user_roles
  for each row execute function public.tg_audit();
