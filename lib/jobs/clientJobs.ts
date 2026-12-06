import { registerJob } from '../scheduler.ts';
import { runWindowJob } from '../clientWindows.ts';
import { runDueNotifications } from '../clientNotifications.ts';

/** Client-app jobs: free-window notifications (every 3 min) and scheduled manual notifications (every minute). */
export function registerClientJobs() {
  registerJob('client-app:free-windows', 3 * 60_000, runWindowJob);
  registerJob('client-app:scheduled-notifications', 60_000, () => runDueNotifications());
}
