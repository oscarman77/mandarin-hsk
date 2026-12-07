import { DefaultScheduler, Rating, type Grade } from "ts-fsrs";

/**
 * FSRS-6 with explicit learning steps. FSRS-7 lets the model override the steps
 * and sends a fresh card straight to a multi-day interval, which is too sparse
 * for a first pass through new vocabulary.
 */
function createScheduler() {
  return DefaultScheduler({
    version: "FSRS-6",
    desiredRetention: 0.9,
    enableShortTerm: true,
    learningSteps: ["1m", "10m"],
    relearningSteps: ["10m"],
    enableFuzz: true,
    maximumInterval: 36_500,
    allowModelOverride: false,
  });
}

export type Scheduler = Awaited<ReturnType<typeof createScheduler>>;
export type SchedulerCard = ReturnType<Scheduler["newCard"]>;

let schedulerPromise: ReturnType<typeof createScheduler> | null = null;

/** The scheduler is async to construct, so share one promise for the page's lifetime. */
export function getScheduler(): ReturnType<typeof createScheduler> {
  schedulerPromise ??= createScheduler();
  return schedulerPromise;
}

export { Rating };
export type { Grade };
