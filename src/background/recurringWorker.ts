import { db } from '../db/db';
import { runDueRules } from '../db/recurring';

declare global {
  interface Window {
    runRecurringWorker: () => Promise<void>;
    RecurringWorkerBridge?: {
      complete: (success: boolean, message: string) => void;
    };
  }
}

window.runRecurringWorker = async () => {
  let success = false;
  let message = '';
  try {
    await runDueRules();
    success = true;
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  } finally {
    db.close();
    window.RecurringWorkerBridge?.complete(success, message);
  }
};
