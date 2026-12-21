-- =====================================================================
-- Solar EPC ERP · 019 Installation completion report
-- The installer uploads proof photos (panels, meter, inverter...) and a note
-- when the installation is finished. The Owner reviews it: approve, or send
-- it back with feedback. Both sides are notified.
-- =====================================================================

-- Installer role: sees projects, submits completion reports, punches attendance.
insert into public.roles (code, name, description)
values ('installer', 'Installer', 'Installs systems at site and submits completion proof')
on conflict (code) do nothing;

with m(role_code, module, v, c, e, a, scope) as (values
  ('installer', 'projects',     true, false, false, false, 'all'),
  ('installer', 'installation', true, true,  true,  false, 'own'),
  ('installer', 'attendance',   true, true,  false, false, 'own'),
  ('pm',        'installation', true, true,  true,  false, 'all'),
  ('survey',    'installation', true, true,  true,  false, 'own')
)
insert into public.role_permissions (role_id, module, can_view, can_create, can_edit, can_approve, scope)
select r.id, m.module, m.v, m.c, m.e, m.a, m.scope from m join public.roles r on r.code = m.role_code
on conflict (role_id, module) do nothing;

create table public.installation_reports (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects(id) on delete cascade,
  status        text not null default 'draft'
                  check (status in ('draft','submitted','approved','changes_requested')),
  installer_note text,
  admin_feedback text,
  submitted_at  timestamptz,
  submitted_by  uuid references public.profiles(id),
  reviewed_at   timestamptz,
  reviewed_by   uuid references public.profiles(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id)
);
create unique index installation_reports_one_open on public.installation_reports (project_id)
  where status in ('draft','submitted','changes_requested');
select public.attach_std_triggers('installation_reports');

create table public.installation_photos (
  id          uuid primary key default gen_random_uuid(),
  report_id   uuid not null references public.installation_reports(id) on delete cascade,
  kind        text not null check (kind in ('panels','structure','inverter','meter','acdb_dcdb','earthing','wiring','site','other')),
  file_path   text not null,
  caption     text,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id) default auth.uid()
);

-- Rules: a report needs photos of panels, inverter and meter before submitting;
-- only the Owner can approve or send back; approved reports are locked.
create or replace function public.tg_installation_report_rules()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_code text; v_missing text;
begin
  select project_code into v_code from projects where id = new.project_id;
  if old.status = 'approved' then
    raise exception 'This installation report is already approved and locked.';
  end if;
  if new.status is distinct from old.status then
    if new.status = 'submitted' then
      select string_agg(k, ', ') into v_missing
      from unnest(array['panels','inverter','meter']) k
      where not exists (select 1 from installation_photos p where p.report_id = new.id and p.kind = k);
      if v_missing is not null then
        raise exception 'Add photos of: % before submitting.', v_missing;
      end if;
      new.submitted_at := now();
      new.submitted_by := auth.uid();
      perform notify_role('admin', 'installation_submitted', 'Installation proof submitted: ' || v_code,
                          left(coalesce(new.installer_note, ''), 120), '/installation-approvals/' || new.id);
    elsif new.status in ('approved','changes_requested') then
      if not public.is_admin() then
        raise exception 'Only the Owner can approve or send back an installation report.';
      end if;
      if old.status <> 'submitted' then
        raise exception 'Only a submitted report can be reviewed.';
      end if;
      if new.status = 'changes_requested' and nullif(btrim(new.admin_feedback), '') is null then
        raise exception 'Write feedback for the installer when sending the report back.';
      end if;
      new.reviewed_at := now();
      new.reviewed_by := auth.uid();
      if new.submitted_by is not null then
        perform notify_user(new.submitted_by, 'installation_reviewed',
          case when new.status = 'approved' then 'Installation approved: ' else 'Changes needed: ' end || v_code,
          left(coalesce(new.admin_feedback, ''), 120), '/projects/' || new.project_id || '?tab=installation');
      end if;
    elsif new.status = 'draft' and old.status <> 'changes_requested' then
      raise exception 'A submitted report can only be reviewed by the Owner.';
    end if;
  elsif old.status = 'submitted' and not public.is_admin()
        and (new.installer_note is distinct from old.installer_note) then
    raise exception 'The report is waiting for Owner review and cannot be changed now.';
  end if;
  return new;
end $$;
create trigger installation_reports_rules before update on public.installation_reports
  for each row execute function public.tg_installation_report_rules();

-- Photos can only be added or removed while the report is a draft or sent back.
create or replace function public.tg_installation_photo_rules()
returns trigger language plpgsql as $$
declare v_status text;
begin
  select status into v_status from public.installation_reports where id = coalesce(new.report_id, old.report_id);
  if v_status not in ('draft','changes_requested') then
    raise exception 'Photos cannot be changed while the report is %.', replace(v_status, '_', ' ');
  end if;
  return coalesce(new, old);
end $$;
create trigger installation_photos_rules before insert or delete on public.installation_photos
  for each row execute function public.tg_installation_photo_rules();

alter table public.installation_reports enable row level security;
alter table public.installation_photos enable row level security;

create policy installation_reports_select on public.installation_reports for select to authenticated
  using (public.is_admin() or public.has_perm('installation','view'));
create policy installation_reports_insert on public.installation_reports for insert to authenticated
  with check (public.has_perm('installation','create'));
create policy installation_reports_update on public.installation_reports for update to authenticated
  using (public.is_admin() or public.has_perm('installation','edit'))
  with check (public.is_admin() or public.has_perm('installation','edit'));

create policy installation_photos_select on public.installation_photos for select to authenticated
  using (public.is_admin() or public.has_perm('installation','view'));
create policy installation_photos_insert on public.installation_photos for insert to authenticated
  with check (public.has_perm('installation','create'));
create policy installation_photos_delete on public.installation_photos for delete to authenticated
  using (public.is_admin() or public.has_perm('installation','edit'));
