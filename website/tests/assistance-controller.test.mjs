import { test } from "node:test";
import assert from "node:assert/strict";
import { AssistanceController } from "../static/js/assistance-controller.mjs";

const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

function fixture(blockStage = null) {
  const pending = deferred(), entered = deferred();
  const calls = [], states = [];
  let stops = 0, disconnects = 0, audioClosed = 0;
  const media = { getTracks: () => [{ stop() { stops += 1; } }] };
  const stage = async (name, result) => {
    calls.push(name);
    if (blockStage === name) { entered.resolve(); await pending.promise; }
    return result;
  };
  const seats = {
    registerApp: () => stage("register"),
    publishFreshContext: () => stage("context", { revision: 1 }),
    playbackReady: () => stage("playback"),
    closeAudio() { audioClosed += 1; },
    disconnect() { disconnects += 1; },
  };
  let failEnd = false;
  const api = async (name) => {
    if (name === "end") {
      calls.push("end");
      return { state: failEnd ? "cleanup_pending" : "ended" };
    }
    return stage(name, name === "start" ? { generation: "g", state: "preparing" }
      : name === "status" ? { state: "active" } : { state: "waiting_worker" });
  };
  const controller = new AssistanceController({ api, acquireMedia: () => stage("permission", media),
    connectSeats: () => stage("join", seats), onState: (state) => states.push(state),
    newId: () => "request", timeoutMs: 1000, pollMs: 0 });
  return { controller, calls, states, pending, entered, counts: () => ({ stops, disconnects, audioClosed }),
    failEnd() { failEnd = true; } };
}

test("permission, join, registration, fresh context and playback precede activation", async () => {
  const f = fixture();
  const first = f.controller.start();
  assert.equal(f.controller.start(), first);
  assert.equal((await first).state, "active");
  assert.deepEqual(f.calls, ["permission", "start", "join", "register", "context", "playback", "ready", "status"]);
  await f.controller.end();
  assert.ok(f.counts().stops > 0 && f.counts().disconnects > 0 && f.counts().audioClosed > 0);
});

for (const stage of ["permission", "start", "join", "register", "context", "playback", "ready", "status"]) {
  test(`manual selection during ${stage} stops late media/seats and cannot become active`, async () => {
    const f = fixture(stage);
    const starting = f.controller.start();
    const rejected = assert.rejects(starting, /cancelled/);
    await f.entered.promise;
    await f.controller.end();
    if (stage !== "permission") assert.ok(f.counts().stops > 0);
    f.pending.resolve();
    await rejected;
    assert.ok(f.counts().stops > 0);
    assert.equal(f.states.some((s) => s.state === "active"), false);
    if (["register", "context", "playback", "ready", "status", "join"].includes(stage)) {
      assert.ok(f.counts().disconnects > 0);
    }
  });
}

test("server cleanup failure does not leave local microphone/audio active", async () => {
  const f = fixture();
  await f.controller.start();
  f.failEnd();
  const ending = f.controller.end();
  assert.ok(f.counts().stops > 0 && f.counts().audioClosed > 0);
  assert.equal((await ending).state, "cleanup_pending");
  assert.equal(f.states.at(-1).serverCleanupPending, true);
  await assert.rejects(f.controller.start(), /Cleanup/);
});

test("permission denial never prepares or dispatches assistance", async () => {
  const calls = [];
  const controller = new AssistanceController({ acquireMedia: async () => { throw new Error("permission denied"); },
    api: async () => calls.push("api"), connectSeats: async () => calls.push("join"), newId: () => "request" });
  await assert.rejects(controller.start(), /permission denied/);
  assert.deepEqual(calls, []);
});

test("startup deadline settles without waiting for permission and stops late capture", async () => {
  const f = fixture("permission");
  f.controller.timeoutMs = 20;
  const start = f.controller.start();
  await f.entered.promise;
  await assert.rejects(start, /too long/);
  assert.equal(f.calls.includes("start"), false);
  f.pending.resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(f.counts().stops > 0);
});

test("one transient status failure preserves a live conversation; recovery clears the failure budget", async () => {
  const f = fixture();
  f.controller.monitorMs = 5;
  const api = f.controller.api;
  let checks = 0;
  f.controller.api = async (...args) => {
    if (args[0] === "status" && ++checks === 2) throw new Error("temporary network failure");
    return api(...args);
  };
  await f.controller.start();
  try {
    const deadline = Date.now() + 1500;
    while (checks < 3 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(f.controller.current.cancelled, false);
    assert.ok(checks >= 3);
  } finally { await f.controller.end(); }
});

test("repeated status failures stop capture after a bounded retry budget", async () => {
  const f = fixture();
  f.controller.monitorMs = 5;
  await f.controller.start();
  const api = f.controller.api;
  f.controller.api = async (...args) => {
    if (args[0] === "status") throw new Error("offline");
    return api(...args);
  };
  try {
    const deadline = Date.now() + 1500;
    while (!f.controller.current.cancelled && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.equal(f.controller.current.cancelled, true);
    assert.ok(f.counts().stops > 0);
  } finally { await f.controller.end(); }
});

test("late cancelled permission cannot change a newer active generation's state", async () => {
  const late = deferred();
  const states = [];
  let permissionCalls = 0, ids = 0, stopped = 0;
  const media = { getTracks: () => [{ stop() { stopped += 1; } }] };
  const controller = new AssistanceController({ newId: () => `r-${++ids}`,
    acquireMedia: () => ++permissionCalls === 1 ? late.promise : Promise.resolve(media),
    api: async (name) => name === "start" ? { state: "preparing", generation: `g-${ids}` }
      : { state: name === "status" ? "active" : name === "end" ? "ended" : "waiting_worker" },
    connectSeats: async () => ({ registerApp: async () => {}, publishFreshContext: async () => ({ revision: 1 }),
      playbackReady: async () => {}, disconnect() {}, closeAudio() {} }),
    onState: (state) => states.push(state) });
  const old = controller.start();
  const rejected = assert.rejects(old, /cancelled/);
  await controller.end();
  await controller.start();
  late.resolve(media);
  await rejected;
  assert.equal(states.at(-1).state, "active");
  assert.ok(stopped > 0);
  await controller.end();
});

test("overlapping stop, disconnect and restart share cleanup before a fresh generation", async () => {
  const cleanup = deferred();
  let starts = 0, ends = 0, disconnected;
  const controller = new AssistanceController({
    newId: () => `request-${starts + 1}`,
    acquireMedia: async () => ({ getTracks: () => [] }),
    api: async name => {
      if (name === "start") return { state: "preparing", generation: `g-${++starts}` };
      if (name === "end") { ends++; return cleanup.promise; }
      return { state: "active" };
    },
    connectSeats: async () => ({ registerApp() {},
      publishFreshContext: async () => ({ revision: 1 }), playbackReady() {},
      onDisconnected(callback) { disconnected = callback; }, closeAudio() {}, disconnect() {} }),
  });
  await controller.start();
  const first = controller.end();
  disconnected(); // Can arrive while the end HTTP request is still pending.
  const second = controller.end();
  const restarting = controller.start();
  assert.equal(ends, 1);
  assert.equal(starts, 1);
  cleanup.resolve({ state: "ended" });
  await Promise.all([first, second, restarting]);
  assert.equal(starts, 2);
  assert.equal(controller.current.generation, "g-2");
  await controller.end();
});
