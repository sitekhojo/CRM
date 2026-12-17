-- Deployment journey: stages after Handover Done, ticked one after the other by the deployment team.
-- A tick is final for the deployment team; only an admin can undo the latest one.

alter type public.app_role add value if not exists 'deployment';

-- The deployment login must not read the pipeline, payments or anything else: every existing policy is
-- built on is_active_user(), so it is false for that role. Deployment data is served by the functions below.
create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active and role::text <> 'deployment');
$$;

create or replace function public.can_see_deployment() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active);
$$;

create or replace function public.can_tick_deployment() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active and role::text in ('admin', 'deployment'));
$$;

-- new users created by an admin may carry the deployment role
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare
  v_role public.app_role;
  v_admin_created boolean := coalesce(new.raw_app_meta_data->>'role', '') in ('admin', 'team', 'deployment');
begin
  if not exists (select 1 from public.profiles where role = 'admin') then
    v_role := 'admin';
    v_admin_created := true;
  elsif v_admin_created then
    v_role := (new.raw_app_meta_data->>'role')::public.app_role;
  else
    v_role := 'team';
  end if;

  insert into public.profiles (id, email, full_name, role, is_active)
  values (new.id, new.email,
          coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1)),
          v_role, v_admin_created)
  on conflict (id) do nothing;
  return new;
end $function$;

drop policy if exists login_events_insert on public.login_events;
create policy login_events_insert on public.login_events for insert to authenticated
  with check (user_id = auth.uid() and public.can_see_deployment());

create table if not exists public.deployment_steps (
  key        text primary key,
  name       text not null,
  sort_order integer not null unique
);
insert into public.deployment_steps (key, name, sort_order) values
  ('survey', 'Site survey', 1), ('layout', 'Layout approved', 2), ('civil_start', 'Civil started', 3), ('civil_done', 'Civil done', 4),
  ('eb_applied', 'EB applied', 5), ('eb_received', 'EB received', 6), ('qis_installed', 'QIS installed', 7), ('energized', 'Energized', 8)
on conflict (key) do nothing;

create table if not exists public.site_deployment (
  id        bigint generated always as identity primary key,
  site_id   uuid not null references public.sites(id) on delete cascade,
  step_key  text not null references public.deployment_steps(key),
  done_on   date not null,
  done_at   timestamptz not null default now(),
  done_by   uuid references public.profiles(id) on delete set null,
  undone_at timestamptz,
  undone_by uuid references public.profiles(id) on delete set null
);
create unique index if not exists site_deployment_one_tick on public.site_deployment (site_id, step_key) where undone_at is null;
create index if not exists site_deployment_done_by on public.site_deployment (done_by);
create index if not exists site_deployment_undone_by on public.site_deployment (undone_by);
create index if not exists site_deployment_step on public.site_deployment (step_key);

alter table public.deployment_steps enable row level security;
alter table public.site_deployment enable row level security;
revoke all on public.deployment_steps, public.site_deployment from anon, authenticated;
grant select on public.deployment_steps, public.site_deployment to authenticated;
drop policy if exists deployment_steps_read on public.deployment_steps;
create policy deployment_steps_read on public.deployment_steps for select to authenticated using (public.can_see_deployment());
drop policy if exists site_deployment_read on public.site_deployment;
create policy site_deployment_read on public.site_deployment for select to authenticated using (public.can_see_deployment());
-- no write policies: ticks only go through the functions below

/** Sites at Handover Done or Energized (QIS tracker copies left out) with their ticks. */
create or replace function public.deployment_board(p_site uuid default null) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.can_see_deployment() then raise exception 'Not allowed'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'site_code', s.site_code, 'name', s.name, 'address', s.address, 'city', s.city,
      'region', (select c.region from cities c where lower(c.name) = lower(s.city) limit 1),
      'site_type', s.site_type, 'owner', s.owner, 'latitude', s.latitude, 'longitude', s.longitude,
      'qis', coalesce(nullif(s.extra->>'qis_count', '')::numeric, 0),
      'ho_date', coalesce(nullif(s.extra->>'ho_date', ''), case when st.key = 'ho_done' then ((s.stage_entered_at at time zone 'Asia/Kolkata')::date)::text end),
      'expected_en', nullif(s.extra->>'expected_en', ''),
      'energized_on', nullif(s.extra->>'energized_on', ''),
      'energized', st.key = 'energized',
      'ticks', coalesce((select jsonb_object_agg(x.step_key, jsonb_build_object('on', x.done_on, 'by', p.full_name))
                           from site_deployment x left join profiles p on p.id = x.done_by
                          where x.site_id = s.id and x.undone_at is null
                            and (x.step_key <> 'energized' or st.key = 'energized')), '{}'::jsonb)
    ) order by s.extra->>'ho_date' nulls last, s.site_code)
    from sites s join stages st on st.id = s.stage_id
    where st.key in ('ho_done', 'energized')
      and coalesce(s.extra->>'source', '') not in ('qis_tracker', 'payment_tracker')
      and (p_site is null or s.id = p_site)
  ), '[]'::jsonb);
end $$;

/** Tick the next stage. The date is today; only an admin may give an earlier one (for work finished before this existed). */
create or replace function public.deployment_tick(p_site uuid, p_step text, p_on date default null) returns void
language plpgsql security definer set search_path to 'public' as $$
declare
  v_site public.sites; v_key text; v_next public.deployment_steps; v_prev date;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_on date := coalesce(p_on, (now() at time zone 'Asia/Kolkata')::date);
begin
  if not public.can_tick_deployment() then raise exception 'Only the deployment team or an admin can tick stages'; end if;
  if v_on <> v_today and not public.is_admin() then raise exception 'Only an admin can enter an earlier date'; end if;
  if v_on > v_today then raise exception 'The date cannot be in the future'; end if;

  select * into v_site from sites where id = p_site for update;
  if not found then raise exception 'Site not found'; end if;
  select key into v_key from stages where id = v_site.stage_id;
  if v_key is distinct from 'ho_done' then raise exception 'This site is not at Handover Done'; end if;

  -- an old Energized tick on a site that was moved back to Handover Done no longer counts
  update site_deployment set undone_at = now(), undone_by = auth.uid()
   where site_id = p_site and step_key = 'energized' and undone_at is null;

  select d.* into v_next from deployment_steps d
   where not exists (select 1 from site_deployment x where x.site_id = p_site and x.step_key = d.key and x.undone_at is null)
   order by d.sort_order limit 1;
  if v_next.key is distinct from p_step then raise exception 'Tick "%" first', v_next.name; end if;

  select greatest(max(x.done_on), nullif(v_site.extra->>'ho_date', '')::date) into v_prev
    from site_deployment x where x.site_id = p_site and x.undone_at is null;
  if v_prev is not null and v_on < v_prev then raise exception 'The date cannot be before the previous stage (%)', to_char(v_prev, 'DD Mon YYYY'); end if;

  insert into site_deployment (site_id, step_key, done_on, done_by) values (p_site, p_step, v_on, auth.uid());

  if p_step = 'energized' then
    update sites set stage_id = (select id from stages where key = 'energized' and is_active limit 1),
           stage_note = 'Energized · ticked in Deployment',
           extra = case when v_on <> v_today then (coalesce(extra, '{}'::jsonb) - 'energized_on') || jsonb_build_object('energized_on', v_on::text)
                        else coalesce(extra, '{}'::jsonb) end
     where id = p_site;
  end if;
end $$;

/** Admin only: undo the latest tick. Undoing Energized moves the site back to Handover Done. */
create or replace function public.deployment_undo(p_site uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_id bigint; v_step text; v_key text;
begin
  if not public.is_admin() then raise exception 'Only an admin can undo a stage'; end if;
  select st.key into v_key from sites s join stages st on st.id = s.stage_id where s.id = p_site for update of s;
  select x.id, x.step_key into v_id, v_step
    from site_deployment x join deployment_steps d on d.key = x.step_key
   where x.site_id = p_site and x.undone_at is null and (x.step_key <> 'energized' or v_key = 'energized')
   order by d.sort_order desc limit 1;
  if v_id is null then raise exception 'Nothing to undo'; end if;
  if v_key = 'energized' and v_step <> 'energized' then raise exception 'This site was energized in the pipeline. Change its stage there first.'; end if;
  update site_deployment set undone_at = now(), undone_by = auth.uid() where id = v_id;
  if v_step = 'energized' then
    update sites set stage_id = (select id from stages where key = 'ho_done' limit 1),
           stage_note = 'Energized tick undone in Deployment', extra = extra - 'energized_on'
     where id = p_site;
  end if;
end $$;

revoke execute on function public.can_see_deployment(), public.can_tick_deployment(), public.deployment_board(uuid),
  public.deployment_tick(uuid, text, date), public.deployment_undo(uuid) from public, anon;
grant execute on function public.can_see_deployment(), public.can_tick_deployment(), public.deployment_board(uuid),
  public.deployment_tick(uuid, text, date), public.deployment_undo(uuid) to authenticated;
