-- =====================================================================
-- Solar EPC ERP · Phase 1 · 010 Login helpers
-- Lets staff sign in with their 10-digit mobile number instead of email.
-- =====================================================================

create or replace function public.email_for_mobile(p_mobile text)
returns text language sql stable security definer set search_path = public as $$
  select email from profiles where mobile = p_mobile and is_active limit 1
$$;

revoke all on function public.email_for_mobile(text) from public;
grant execute on function public.email_for_mobile(text) to anon, authenticated;

create unique index if not exists profiles_mobile_unique on public.profiles (mobile) where mobile is not null;
