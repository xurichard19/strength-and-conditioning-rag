import type { PlanningJob, PlanningSchedule } from '@/services/backend';

export function initialPlanPending(schedule: PlanningSchedule | null) {
  return schedule?.initial_plan_status === 'queued' || schedule?.initial_plan_status === 'running'
    || schedule?.initial_plan_status === 'deferred';
}

/** Keep polling an accepted retry until a schedule read confirms publication. */
export function afterInitialPlanRetry(schedule: PlanningSchedule, job: PlanningJob): PlanningSchedule {
  if (job.status === 'failed' || job.status === 'cancelled') return schedule;
  return { ...schedule, initial_plan_job: job, initial_plan_status: job.status === 'running' ? 'running' : 'queued' };
}
