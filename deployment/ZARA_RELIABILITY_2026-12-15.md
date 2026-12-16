# Zara reliability investigation and implementation — 15 December 2026

## Result and release status

Implemented local reliability fixes across the browser, session authority and
worker. No commit, push, deployment, infrastructure purchase, provider change or
secret change was performed. This is **not a production acceptance certificate**.
The exact cause of a particular reported hosted one-sentence failure remains
unconfirmed without a correlated failing production session and physical audio.

## Architecture and versions inspected

- Vercel serves the website and checked-in `website/public/static` assets. Its
  FastAPI proxy forwards assistance calls to the existing backend. The Render
  image is `deployment/backend.Dockerfile`, with one Uvicorn worker. The session
  service owns consent, generations, role tokens, dispatch and cleanup.
- Browser RTC has two independently authenticated seats: app RPC/context and user
  microphone/playback. The agent joins with a third, server-bound identity.
- Installed/locked LiveKit Agents/plugins: **1.8.4**; Python RTC **1.1.20**;
  API **1.2.1**; browser client **2.15.4**; Playwright **1.64.1**.
- Urdu uses Groq Whisper (`whisper-large-v3-turbo` default), Silero VAD and VAD
  turn detection. English supports Deepgram Flux/STT or Nova-3/VAD. LLM selection
  is configurable between Gemini and the capacity-governed Groq transport.
  Cartesia supplies TTS. Existing Gemini thinking compatibility and mutation
  retry protections were preserved. Urdu does not use English semantic turn detection.
- The previous repository deployment report records Gemini 3.5 Flash-Lite and
  Cartesia Sonic 3.6 in production. This investigation did not read `.env` or
  retrieve deployed secrets, so those historical settings are not asserted as a
  fresh account inspection. No provider/model identifiers were changed.

Flow traced: gesture/wake handoff → microphone permission → prepared generation
and tokens → concurrent app/user RTC joins → mic publication → RPC registration,
authoritative context and playback readiness → backend ready/one dispatch → worker
room/context binding → prepared runtime → authenticated worker-ready acknowledgement
→ buffered activation → greeting → SDK STT/LLM/TTS/playout → listening.
Existing backend idempotency and generation tombstones remain authoritative.

## Evidence-backed defects and corrections

### 1. A startup deadline could leave activation pending indefinitely

`AssistanceController._start` awaited `getUserMedia` directly. Its deadline stopped
local resources but did not settle that pending promise; browsers can leave a
permission prompt unanswered indefinitely. The old implementation reproduces this
in `reliability_probe.mjs`: with a 25 ms test deadline, activation remained pending
at the 250 ms observation boundary. Duplicate activation shared that stuck promise.

`_step` now races owned setup operations against cancellation and disposes late
media, leases and seats. Every meaningful startup await checks cancellation. An
old permission result cannot activate a replacement generation. Error feedback
retains the deadline reason. Production's existing 90-second overall startup budget
was not increased. HTTP assistance calls now have a 12-second request bound,
including monitoring and cleanup, using the existing operation identity.

### 2. One failed HTTP health read destroyed an otherwise connected conversation

The browser monitor previously stopped mic/RTC on its first status-request error.
The backend also closed generations on an authority 503 and on the first failed
sweep. These control-plane failures are independent of the media connection and
can explain an assistant disappearing after startup; no captured hosted failure
is attributed conclusively to them.

Browser monitoring now tolerates up to three consecutive transient errors with
bounded exponential delays, resetting its budget on success. Terminal HTTP
401/403/404/410 and a positively non-active server state still stop immediately.
Backend status propagates authority 5xx without cancelling the generation; sweep
allows three failed checks, resetting on success. Authorization/binding failures
still revoke immediately. No dispatch or shopping write is retried by these checks.

### 3. Provider degradation disagreed with the voice-only website

On unrecoverable STT/TTS error the worker deliberately changes to silent typing.
The website previously replied with a switch-back-to-voice command, although the
worker refuses voice re-entry once `speech_failed` is set. That is a concrete
connected-but-silent state mismatch.

The voice-only website now ends the generation, stops capture and tells the user
to restart Zara or continue manually. The worker's typed fallback remains available
to clients that support it. A new voice attempt must pass normal admission/cleanup.

### 4. Urdu false interruptions permanently cut speech

Both session configurations explicitly set `resume_false_interruption=False` for
Urdu. Installed 1.8.4 source shows that disabling it removes the SDK's pausable
playout/resumption path. Background activity that passes the 350 ms gate could
therefore discard the remaining answer even when no transcript follows.

Enabled SDK-managed resumption while preserving VAD mode, the shared 350 ms
speech/interruption gate, genuine interruptions, consent, scope invalidation and
submitted-action ownership. A real-SDK synthetic-sink regression pauses and resumes
the **same handle** without another LLM call. This proves lifecycle mechanics,
not that echo occurred on the user's speakers. Browser AEC, suppression and AGC
were already enabled and remain enabled. There is no claim that all one-sentence
failures were acoustic or that STT/TTS authentication is currently healthy.

## Startup performance findings

VAD prewarming, reuse of its loaded instance, concurrent browser seat joins,
catalog/attachment parallelism and exact fresh startup-receipt reuse already
exist from earlier maintenance; they were retained rather than reimplemented.
The entrypoint returning after runtime start is not by itself evidence that the
SDK session shuts down. No evidence justified replacing providers or raising all
timeouts. A 1-second dispatch-status poll remains bounded by the overall deadline.

The current changes mainly prevent stuck activation and unnecessary session
destruction. They do not demonstrate the requested 2–3 second hosted startup or
1–2 second real response-audio target.

## Measurements

Raw current measurements: `evidence/reliability-2026-12-15/lifecycle-timings.json`.
The probe imports the original controller from `git show HEAD:...` and the working
controller and uses the same offline fixtures for both. It does not call LiveKit,
providers or the microphone. These numbers are not cold/warm infrastructure timings.

| Measurement | Before | After | Evidence class |
| --- | ---: | ---: | --- |
| Unanswered permission, configured 25 ms deadline | Still pending at 276.249 ms | Rejected at 63.737 ms | Current offline controlled probe; scheduling overshoot included |
| Independent mocked activations completed | 10/10 | 10/10 | Current offline controller probe |
| Mocked activation duration range | 0.180–1.149 ms | 0.181–1.567 ms | No RTC/provider work; no startup-speed claim |
| JS regression suite | 95 passed | 98 passed | Current local Node tests |
| Hosted intro audio | 10,753.63 ms | Not measured | Earlier repository synthetic RTC report, not a new baseline |
| Hosted reply audio after synthetic speech | 3,036.21 ms | Not measured | Earlier repository report, no physical listening |

The earlier hosted sample is documented in `LATENCY_RECOVERY_2026-12-15.md`.
There is no paired deployed before/after measurement for this patch.

## Observability

- Browser logs allowlisted request/generation/stage and elapsed activation time;
  successful HTTP response status/duration; remote `playing` events correlated to
  session/generation/track. `playing` means an HTML media event, not proof of
  physical audibility, nonzero audio or an unmuted system speaker.
- Mic-track `ended` now stops the session with an actionable device error rather
  than leaving a dead capture lane looking ready.
- Worker observations include session correlation, recoverable provider-error
  metadata, speech completion/interruption/failure, false interruption/resumption,
  transcription timeout and session-close reason. Existing message metrics record
  STT/end-of-turn, model first-token and TTS first-byte timings.
- Existing worker startup stage logs and backend lifecycle correlation remain.
  No new logs contain transcripts, cart arguments, credentials or tokens.
- This does not implement a centralized metrics collector or claim complete
  end-to-end speech-ID correlation across the browser's long-lived RTC track.

## Files and safeguards

| Files | Purpose |
| --- | --- |
| `website/static/js/assistance-controller.mjs` and matching public copy | Cancellation-safe setup, transient health budget, stage diagnostics |
| `website/static/js/app.js` and matching public copy | HTTP bounds/status classification and honest voice-provider failure handling |
| `website/static/js/livekit-bridge.mjs` and matching public copy | Device-end handling and actual media-element event observation |
| `orchestration/src/foodease_session/lifecycle.py` | Preserve active generation through bounded control-plane outages |
| `voice-agent/src/foodease_agent/session.py` | Resume false Urdu interruptions using existing SDK capability |
| `voice-agent/src/foodease_agent/integrated/{runtime,recovery}.py`, `production_metrics.py` | Correlated lifecycle/provider/close/latency metadata |
| Changed Node, browser, lifecycle and worker tests | Pin cancellation, health recovery, provider fallback and continuous playout |
| `website/tools/browser-test.mjs`, `website/playwright.config.mjs` | Allow an explicit test interpreter and installed Chrome/Edge selection |
| `deployment/reliability_probe.mjs` | Reproducible original-versus-working offline timing probe |
| `voice-agent/docs/{STATUS,decisions}.md` and this report | Record the maintenance decision and evidence limits |

The production factory fixture was corrected to supply a correlated startup
binding instead of bypassing the production attachment check with `None`.
Cart action IDs, context revision checks, result correlation, unresolved write
ownership, explicit checkout confirmation, manual-speech coexistence and wake
ownership were not relaxed. UI design and dependencies were not changed.

## Verification and outstanding acceptance

- **98/98 Node tests passed** serially, including cancellation at every setup
  stage, duplicate activation, permission denial, transient/terminal monitoring,
  reconnection, wake handoff and uncertain action ownership.
- **37/37 focused Python tests passed**, including 20 consecutive Urdu
  two-sentence replies through the real SDK with synthetic PCM, same-handle false
  interruption resumption, provider construction, correlated factory initialization
  and backend transient recovery. Authored replies are not 20 real spoken exchanges.
- **16/16 Chromium browser tests passed**: active/paused refresh, BFCache reset,
  pending cleanup, desktop/tablet/mobile manual ordering, keyboard flow, quantity
  limits, confirmation and duplicate-click prevention. Native fake media and a
  scripted provider were used. The server emitted a Windows connection-reset
  diagnostic during a navigation; the checks still passed.
- `npm run build`, changed-file Ruff checks and JavaScript syntax checks passed.
- Full final Python run: **695 passed, 5 failed**. Four concern untouched
  infrastructure: the known mock import in `integration/scenarios.py`, and three
  acceptance checks requiring the absent root requirements-spec Markdown file.
  The fifth is a short child-process startup deadline in the unchanged website
  bringup test. Earlier execution passed that child check; it remains a recorded
  timing failure, not silently waived. Raw output is `python-final.txt`.
- An additional sandboxed full run produced 16 temp-directory permission errors;
  those were rerun outside the sandbox. The original virtual environment points
  to a missing uv-managed Python. Verification used the local cached CPython 3.12
  interpreter with the existing site-packages; the production SDK was not upgraded.
- Provider-failure browser checks and installed-browser outcomes are recorded in
  the evidence files and the final addendum below.

| Requested scenario | Current evidence / remaining work |
| --- | --- |
| Ten warm starts | Ten independent offline fixture activations; ten real hosted starts still required |
| Five genuinely cold starts | Not run: infrastructure was not restarted or deployed |
| Twenty spoken exchanges | Twenty SDK reply lifecycles passed; real STT/model/user exchanges remain required |
| Long replies and silence | Multiple sentence segments complete in synthetic sink; physical long-response/silence testing remains required |
| Immediate speech, genuine barge-in, false interruptions | Existing deterministic VAD/SDK gates and action ownership tests; simulated pause/resume; physical overlap/echo testing remains required |
| Manual cart changes and voice actions | Existing worker/authority tests plus manual browser checks; no live paid voice cart operation was submitted |
| Repeated activation, duplicate activation, permission denial/retry | Local controller/browser regression evidence; no extra Cloud workers created |
| Temporary disconnection | Simulated SDK room recovery and health failures; no physical network throttling campaign |
| Page refresh/navigation | Real Chromium browser lifecycle fixture passed |
| Chrome/Edge | Installed binaries detected; channel-specific results in evidence/addendum |

Real microphones, headphones/speakers, ordinary background noise, provider quotas,
deployed room logs and genuine cold starts were not tested. No recorded personal
conversation or human listening score was created. The SDK pause/resume test uses
private SDK hooks only in tests to inject its decision; production uses public
session configuration/events.

## Release procedure (requires authorization; not executed)

1. Review `git diff --check`, this report and the recorded failing regression
   checks. Preserve unrelated pre-existing untracked files. Restore the missing
   acceptance-spec source if the full final-delivery gate is required.
2. In a functioning Python 3.12 development environment, run the three Python
   suites and `cd website; npm install; npm test; npm run build`.
   Run `node tools/browser-test.mjs tests/browser/lifecycle-edge-cases.spec.mjs
   tests/browser/manual-ordering.spec.mjs` from `website`. The optional
   `FOODEASE_TEST_PYTHON` selects the interpreter; its imports must resolve the
   workspace packages. `FOODEASE_BROWSER_CHANNEL=chrome` or `msedge` selects an
   installed browser. These variables are test-only.
3. Commit the reviewed changes, including the three matching public JS copies,
   and push the approved production branch. The existing linked Vercel and Render
   projects must deploy the **same commit**. In Render, select Manual Deploy →
   Deploy latest commit for the existing backend if automatic deployment is off.
   In Vercel, redeploy the production Git commit with the existing `website` root.
   Do not create replacement projects or change environment secrets.
4. From repository root, with existing approved project credentials configured:
   `python deployment/cloud.py deploy --code-only`, then
   `python deployment/cloud.py status`. These existing helper commands preserve
   Cloud provider settings and use the agent recorded in `livekit.toml`.
   Restore/install the existing LiveKit CLI if `lk` is not on PATH; this session's
   PATH did not expose it. Wait for the matching worker to be Running before testing.
5. Verify one generation/dispatch per activation, ready only after the worker
   acknowledges, correct public assets, no startup/provider/close errors and
   cleanup after end. Then run the requested ten warm/five genuine cold starts,
   twenty spoken Urdu exchanges, speaker/headphone interruptions and network/
   permission/device scenarios. Capture actual first nonzero incoming audio and
   physical listening evidence separately. The existing hosted probe is
   `python deployment/latency_probe.py --help`; it uses real paid providers and
   requires explicit cost authorization before execution.
6. Roll back all three services to the previously approved matching commit if
   spoken acceptance fails. Do not blindly replay any uncertain shopping action.

No new production environment variable, model, subscription or minimum instance
is required by this patch. Free-host cold starts, network conditions and provider
quota remain possible limitations, not established explanations for every failure.
If maintaining minimum warm capacity is later chosen, review the platform's
current account cost and measured cold-start benefit separately. No artificial
keepalive traffic was introduced.

## Documentation consulted

- [LiveKit turn handling and false interruptions](https://docs.livekit.io/agents/logic/turns/)
- [LiveKit turn options](https://docs.livekit.io/reference/agents/turn-handling-options/)
- [LiveKit lifecycle events](https://docs.livekit.io/reference/agents/events/)
- Installed 1.8.4 `agent_activity.py`, `voice/io.py`, `voice/events.py`, and
  provider/session constructors; these pin behavior where rolling docs may differ.

## Final addendum

The final serial Node rerun passed **98/98**. Scoped worker Pyright returned
**0 errors / 0 warnings**. Ruff, build, JavaScript syntax and `git diff --check`
passed. The three static/public script pairs have matching SHA-256 hashes.

Both new provider-degradation checks passed in Chromium, bringing Chromium coverage
to **18 distinct passing checks**. Their first attempt reached the expected stopped
microphone and preserved cart but failed on an ambiguous three-element status
locator; the locator was corrected to the actual dialog status. The failing
attempt remains in `provider-browser-initial.txt`.

The unchanged child-process checks passed **2/2** when isolated (`child-recheck.txt`).
The full run's 695-pass/5-failure result remains recorded; it is not rewritten as
an all-green suite. Four persistent inherited checks still need the mock-boundary
cleanup and original missing requirements-spec file.

Reproduction commands, with installed workspace dependencies on Python's import path:

```powershell
python -m pytest voice-agent/tests website/tests orchestration/tests -q --tb=short
python -m pytest voice-agent/tests/test_manual_native.py voice-agent/tests/test_urdu_assistant.py orchestration/tests/test_lifecycle.py -q
node deployment/reliability_probe.mjs
cd website
node --test --test-concurrency=1 --test-timeout=10000 tests/*.test.mjs tests/*.test.cjs
npm run build
node tools/browser-test.mjs tests/browser/lifecycle-edge-cases.spec.mjs tests/browser/manual-ordering.spec.mjs
$env:FOODEASE_BROWSER_CHANNEL='chrome'
node tools/browser-test.mjs tests/browser/lifecycle-edge-cases.spec.mjs --grep 'failure stops'
$env:FOODEASE_BROWSER_CHANNEL='msedge'
node tools/browser-test.mjs tests/browser/lifecycle-edge-cases.spec.mjs --grep 'failure stops'
```

Tracked implementation/test/docs diff: **22 files, 428 insertions, 58 deletions**,
plus this new report, the new probe and new allowlisted evidence. Detailed tracked
summary is `evidence/reliability-2026-12-15/diff-summary.txt`. Browser-generated
screenshots were restored to their initial tracked contents. Pre-existing
untracked work was preserved.

Installed **Chrome: 2/2 passed; Edge: 2/2 passed** for the STT/TTS failure checks,
using headless browsers, native fake microphone media and local scripted provider
events. These establish browser shutdown/UI/cart compatibility, not real provider
or acoustic correctness. An earlier overlapping channel launch was refused by
the helper's port-ownership guard; the successful channel runs were sequential.
The combined PowerShell orchestration returned exit status 1 despite each of the
three Playwright reports ending in `2 passed`. Its stderr includes PowerShell
`NativeCommandError` wrappers around Node warnings. The wrapper discrepancy was
not conclusively diagnosed; individual assertion results and aggregate runner
status are kept distinct. The earlier 16-check Chromium invocation returned 0.
