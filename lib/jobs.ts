import { registerClientJobs } from './jobs/clientJobs.ts';
import { registerWorkerJobs } from './jobs/workerJobs.ts';

/** All background jobs. Each module calls registerJob(name, intervalMs, fn) from lib/scheduler.ts. */
export function registerAllJobs() {
  registerWorkerJobs();
  registerClientJobs();
}
