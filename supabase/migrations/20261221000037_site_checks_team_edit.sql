-- Team can undo EB / tech / document ticks and enter an earlier date, same as admin.
-- Undone ticks stay in site_checks with who undid them and when. Deployment login still has no access.

create or replace function public.site_check_tick(p_site uuid, p_check text, p_step text, p_on date default null) returns void
language plpgsql security definer set search_path to 'public' as $$
declare
  v_type text; v_applied date; v_received date;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_on date := coalesce(p_on, (now() at time zone 'Asia/Kolkata')::date);
begin
  if not public.is_active_user() then raise exception 'Not allowed'; end if;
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

-- Admin and Team: undo the latest tick of one check (Received first, then the first box).
create or replace function public.site_check_undo(p_site uuid, p_check text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_id bigint;
begin
  if not public.is_active_user() then raise exception 'Not allowed'; end if;
  perform 1 from sites where id = p_site for update;
  select id into v_id from site_checks where site_id = p_site and check_key = p_check and undone_at is null
   order by (step = 'received') desc limit 1;
  if v_id is null then raise exception 'Nothing to undo'; end if;
  update site_checks set undone_at = now(), undone_by = auth.uid() where id = v_id;
end $$;
