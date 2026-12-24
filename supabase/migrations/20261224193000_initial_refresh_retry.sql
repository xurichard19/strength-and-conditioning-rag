-- Publication advances from scheduled_for. A delayed first plan must use the
-- current local cadence, even if the schedule changed while the job was stopped.
create or replace function public.retry_replan_job(p_user_id uuid, p_job_id uuid)
returns public.replan_jobs language plpgsql security invoker set search_path = pg_catalog, public as $$
declare v_schedule public.planning_schedules; v_job public.replan_jobs;
begin
  select * into v_schedule from public.planning_schedules where user_id = p_user_id for update;
  select * into v_job from public.replan_jobs where id = p_job_id and user_id = p_user_id for update;
  if not found then raise sqlstate 'PT404' using message = 'job not found'; end if;
  if v_job.status not in ('failed', 'cancelled') then return v_job; end if;

  if v_job.kind = 'refresh' then
    if v_schedule.horizon_end is null then
      select public.latest_refresh_occurrence(v_schedule.next_refresh_at,
        v_schedule.refresh_interval_days, timezone, clock_timestamp())
      into v_job.scheduled_for from public.profiles where id = p_user_id;
      v_job.deduplication_key := 'refresh:' || extract(epoch from v_job.scheduled_for)::text;
    elsif v_job.scheduled_for < v_schedule.next_refresh_at then
      raise sqlstate 'PT409' using message = 'refresh occurrence is obsolete';
    end if;
  end if;

  update public.replan_jobs set status = 'pending', attempts = 0, completed_at = null,
    available_at = clock_timestamp(), error = null, expected_revision = null,
    scheduled_for = v_job.scheduled_for, deduplication_key = v_job.deduplication_key
  where id = p_job_id and user_id = p_user_id returning * into v_job;
  return v_job;
end;
$$;
