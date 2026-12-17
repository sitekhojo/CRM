-- Parallel processes tracked next to the pipeline stage on Franchise and Private sites:
-- EB feasibility, tech feasibility and documents, each ticked twice (applied / received).
-- A tick records today's date and is final; only an admin can undo it or enter an earlier date.

create table if not exists public.site_checks (
  id        bigint generated always as identity primary key,
  site_id   uuid not null references public.sites(id) on delete cascade,
  check_key text not null check (check_key in ('eb', 'tech', 'docs')),
  step      text not null check (step in ('applied', 'received')),
  done_on   date not null,
  done_at   timestamptz not null default now(),
  done_by   uuid references public.profiles(id) on delete set null,
  undone_at timestamptz,
  undone_by uuid references public.profiles(id) on delete set null
);
create unique index if not exists site_checks_one_tick on public.site_checks (site_id, check_key, step) where undone_at is null;
create index if not exists site_checks_done_by on public.site_checks (done_by);
create index if not exists site_checks_undone_by on public.site_checks (undone_by);

alter table public.site_checks enable row level security;
revoke all on public.site_checks from anon, authenticated;
grant select on public.site_checks to authenticated;
drop policy if exists site_checks_read on public.site_checks;
create policy site_checks_read on public.site_checks for select to authenticated using (public.is_active_user());
-- no write policies: ticks only go through the functions below

create or replace function public.site_check_tick(p_site uuid, p_check text, p_step text, p_on date default null) returns void
language plpgsql security definer set search_path to 'public' as $$
declare
  v_type text; v_applied date; v_received date;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_on date := coalesce(p_on, (now() at time zone 'Asia/Kolkata')::date);
begin
  if not public.is_active_user() then raise exception 'Not allowed'; end if;
  if v_on <> v_today and not public.is_admin() then raise exception 'Only an admin can enter an earlier date'; end if;
  if v_on > v_today then raise exception 'The date cannot be in the future'; end if;

  select site_type into v_type from sites where id = p_site for update;
  if not found then raise exception 'Site not found'; end if;
  if v_type is null or v_type not in ('Franchise', 'Private') then raise exception 'Only Franchise and Private sites have these checks'; end if;

  select max(done_on) filter (where step = 'applied'), max(done_on) filter (where step = 'received') into v_applied, v_received
    from site_checks where site_id = p_site and check_key = p_check and undone_at is null;
  if (p_step = 'applied' and v_applied is not null) or (p_step = 'received' and v_received is not null) then raise exception 'This is already ticked'; end if;
  if p_step = 'received' and v_applied is null then raise exception 'Tick the first box before Received'; end if;
  if p_step = 'received' and v_on < v_applied then raise exception 'Received cannot be before %', to_char(v_applied, 'DD Mon YYYY'); end if;

  insert into site_checks (site_id, check_key, step, done_on, done_by) values (p_site, p_check, p_step, v_on, auth.uid());
end $$;

/** Admin only: undo the latest tick of one check (Received first, then the first box). */
create or replace function public.site_check_undo(p_site uuid, p_check text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_id bigint;
begin
  if not public.is_admin() then raise exception 'Only an admin can undo a tick'; end if;
  perform 1 from sites where id = p_site for update;
  select id into v_id from site_checks where site_id = p_site and check_key = p_check and undone_at is null
   order by (step = 'received') desc limit 1;
  if v_id is null then raise exception 'Nothing to undo'; end if;
  update site_checks set undone_at = now(), undone_by = auth.uid() where id = v_id;
end $$;

revoke execute on function public.site_check_tick(uuid, text, text, date), public.site_check_undo(uuid, text) from public, anon;
grant execute on function public.site_check_tick(uuid, text, text, date), public.site_check_undo(uuid, text) to authenticated;
