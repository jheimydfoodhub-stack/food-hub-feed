create table if not exists public.manage_link_rate_limits (
  id uuid primary key default gen_random_uuid(),
  email_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists manage_link_rate_limits_email_created_idx
  on public.manage_link_rate_limits (email_hash, created_at desc);
alter table public.manage_link_rate_limits enable row level security;
revoke all on public.manage_link_rate_limits from anon, authenticated;
grant all on public.manage_link_rate_limits to service_role;

create or replace function public.consume_manage_link_rate_limit(p_email_hash text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare request_count integer;
begin
  if p_email_hash is null or length(p_email_hash) <> 64 then return false; end if;
  perform pg_advisory_xact_lock(hashtext(p_email_hash));
  delete from public.manage_link_rate_limits where email_hash=p_email_hash and created_at<now()-interval '15 minutes';
  select count(*) into request_count from public.manage_link_rate_limits where email_hash=p_email_hash and created_at>=now()-interval '15 minutes';
  if request_count>=3 then return false; end if;
  insert into public.manage_link_rate_limits(email_hash) values(p_email_hash);
  return true;
end; $$;
revoke all on function public.consume_manage_link_rate_limit(text) from public, anon, authenticated;
grant execute on function public.consume_manage_link_rate_limit(text) to service_role;