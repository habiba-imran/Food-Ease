// Offline lifecycle timings only. No RTC, microphone or provider calls.
import { execFileSync } from 'node:child_process';
import { AssistanceController } from '../website/static/js/assistance-controller.mjs';
const oldSource = execFileSync('git', ['show', 'HEAD:website/static/js/assistance-controller.mjs'], { encoding: 'utf8' });
const { AssistanceController: Before } = await import(`data:text/javascript;base64,${Buffer.from(oldSource).toString('base64')}`);
async function probe(Controller) {
  const create = acquireMedia => new Controller({ timeoutMs: 25, monitorMs: 10000, newId: () => 'offline-probe',
    acquireMedia,
    api: async name => ({ state: name === 'start' ? 'preparing' : name === 'end' ? 'ended' : 'active', generation: 'fixture' }),
    connectSeats: async () => ({ registerApp() {}, publishFreshContext: async () => ({ revision: 1 }), playbackReady() {}, disconnect() {} }) });
  const pending = create(() => new Promise(() => {}));
  const began = performance.now();
  const outcome = await Promise.race([pending.start().then(() => 'active', () => 'rejected'),
    new Promise(resolve => setTimeout(() => resolve('pending_at_250ms'), 250))]);
  const permissionMs = performance.now() - began;
  await pending.end();
  const starts = [];
  for (let index = 0; index < 10; index++) {
    const controller = create(async () => ({ getTracks: () => [] }));
    const began = performance.now();
    await controller.start(); starts.push(Number((performance.now() - began).toFixed(3)));
    await controller.end();
  }
  return { permission_outcome: outcome, permission_observed_ms: Number(permissionMs.toFixed(3)),
    mocked_warm_start_ms: starts, mocked_warm_starts: starts.length };
}
console.log(JSON.stringify({ evidence_kind: 'offline_mocked_lifecycle', before: await probe(Before), after: await probe(AssistanceController) }, null, 2));
