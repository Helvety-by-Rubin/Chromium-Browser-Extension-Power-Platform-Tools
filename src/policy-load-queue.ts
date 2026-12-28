/**
 * Chains storage-backed reconcile work so navigation handlers can await a stable tail
 * (Chrome extension storage preload pattern for MV3 service workers).
 */
type ReconcileFn = () => Promise<void>;

export function createPolicyLoadQueue(reconcile: ReconcileFn): {
  scheduleReconcile: () => void;
  awaitReconcileCaughtUp: () => Promise<void>;
} {
  let policyReady: Promise<void> = Promise.resolve();

  /** Keeps the tail settled when `reconcile` rejects (`.then(fn)` alone does not absorb a rejected return). */
  const safeReconcile = (): Promise<void> =>
    reconcile().catch(() => {
      /* reconcile implementation is responsible for logging */
    });

  function scheduleReconcile(): void {
    policyReady = policyReady.then(safeReconcile, safeReconcile);
  }

  async function awaitReconcileCaughtUp(): Promise<void> {
    for (;;) {
      const tail = policyReady;
      await tail;
      if (policyReady === tail) {
        return;
      }
    }
  }

  scheduleReconcile();

  return { scheduleReconcile, awaitReconcileCaughtUp };
}
