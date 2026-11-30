-- =====================================================================
-- Solar EPC ERP · Phase 1 · 014 Activity log FK, scheduled digests
-- =====================================================================

alter table public.activity_log
  add constraint activity_log_user_id_fkey foreign key (user_id) references public.profiles(id) on delete set null not valid;

-- Daily 9:00 AM: follow-ups due today / overdue → assigned user (spec 4, 14).
create or replace function public.daily_followup_digest()
returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; r record;
begin
  for r in
    select assigned_to, count(*) filter (where follow_up_date < current_date) overdue,
           count(*) filter (where follow_up_date = current_date) today
    from leads
    where not is_deleted and status in ('new','contacted','survey_scheduled','quote_sent','negotiation')
      and follow_up_date <= current_date
    group by assigned_to
  loop
    perform notify_user(r.assigned_to, 'followup_digest',
      format('Follow-ups: %s due today, %s overdue', r.today, r.overdue), null, '/leads?overdue=1&view=list');
    n := n + 1;
  end loop;
  -- Instalments due / overdue → accounts
  perform notify_role('accounts', 'instalment_due',
    format('%s instalment(s) overdue', count(*)), null, '/payments?status=overdue')
  from instalments_v where status = 'overdue' having count(*) > 0;
  -- Deliveries due today / late → purchase and PM
  perform notify_role(c, 'delivery_due', format('%s PO deliveries due or late', x.cnt), null, '/purchase?tab=po')
  from (select count(*) cnt from purchase_orders where status in ('approved','sent','partially_received') and delivery_date <= current_date) x,
       unnest(array['purchase','pm']) c
  where x.cnt > 0;
  return n;
end $$;

-- Weekly: stuck subsidies (default 45 days in one stage) and loans (21 days) → liaison / accounts.
create or replace function public.weekly_stuck_digest()
returns void language plpgsql security definer set search_path = public as $$
declare s int; l int;
begin
  select count(*) into s from subsidies
   where stage not in ('credited','not_applicable','rejected','net_metering_done')
     and stage_changed_at < now() - make_interval(days => public.setting_num('subsidy_stuck_days', 45)::int);
  select count(*) into l from loans
   where status not in ('fully_disbursed','rejected')
     and status_changed_at < now() - make_interval(days => public.setting_num('loan_stuck_days', 21)::int);
  if s > 0 then perform notify_role('liaison', 'subsidy_stuck', s || ' subsidy record(s) stuck', null, '/subsidy?stuck=1'); end if;
  if l > 0 then perform notify_role('accounts', 'loan_stuck', l || ' loan(s) stuck', null, '/payments?tab=loans&stuck=1'); end if;
end $$;

-- Schedule with pg_cron when available (Supabase). 03:30 UTC = 09:00 IST.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('erp-daily-digest', '30 3 * * *', 'select public.daily_followup_digest(); select public.expire_quotations();');
    perform cron.schedule('erp-weekly-stuck', '30 3 * * 1', 'select public.weekly_stuck_digest();');
  end if;
exception when others then
  raise notice 'pg_cron not scheduled: %', sqlerrm;
end $$;
