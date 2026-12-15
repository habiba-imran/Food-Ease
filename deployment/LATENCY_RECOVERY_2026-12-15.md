# Startup and shopping-response latency

The user reported a four-to-five-minute startup and slow replies after the retry
recovery deployment. This maintenance change removes unnecessary sequential work;
it does not establish a measured caller-heard speedup or guarantee warm hosting.

## Changes

- Load the catalog and shopping attachment concurrently. Bound these setup fetches
  to 20 seconds, report preparation immediately, and retain the existing explicit
  retry and expired-cart handling. No automatic cart mutation retry is added.
- Preload the existing browser RTC module and join the independent app/user seats
  concurrently. Wait for both joins before publishing the microphone, validating
  bindings or completing teardown after cancellation.
- Reuse the worker factory's freshly correlated startup context receipt. If a
  newer bound revision arrived, fetch again; foreign attachment context is rejected.
- Negotiate an action-plus-context response with
  `Accept: application/vnd.foodease.action-context+json`. The existing route and
  original result envelope/identity remain unchanged for ordinary clients. The
  browser validates the optional snapshot and falls back to a fresh read when it
  is absent, foreign, older or invalid. A newer authoritative snapshot does not
  change the earlier action receipt. This removes one HTTP round trip on the
  normal shopping-action path while retaining render/publication before RPC reply.
- Log worker startup stage durations without transcripts, tokens or provider keys.

No provider/model, voice, interruption threshold, speculative tool execution,
recording policy, hosting plan or subscription is changed.

## Verification

- JavaScript: **93 passed** with test concurrency 1. Tests exercise concurrent
  startup/cancellation, attachment recovery, bundled context validation, original
  action correlation and unresolved outcome ownership. An earlier parallel run
  hit the existing short-timer wake test; the serial suite passed unchanged.
- Website authority/proxy/application checks: **37 passed**. After adding Accept
  negotiation, the affected authority/proxy subset passed again: **34 passed**.
- Worker startup/runtime/output/opening/recovery/manual/Urdu-barge-in subset:
  **123 passed**. Covers exactly one normal startup authority read, newer-state
  revalidation and foreign attachment rejection.
- Scoped Python lint and JavaScript syntax checks passed.
- Browser rendering tests were not run: the workspace has no Playwright dependency
  installed. This change preserves the existing route patterns used by fixtures.

## Live evidence and limits

The deployed worker was Running at inspection. Direct DNS checks succeeded in
344–438 ms; independent HTTP checks returned backend health in 2,172 ms and Vercel
HTML in 3,828 ms from this machine. These are individual samples, not percentiles.

The approved synthetic RTC probe prepared a hosted session in **5,286.36 ms**, but
then encountered RTC ping/reconnect failures and an HTTP connection timeout while
fetching app context. It stopped before dispatching the worker or synthesizing
speech. Session-end confirmation also timed out; both local RTC seats disconnected,
and the server's normal startup-expiry policy remains responsible for its prepared
generation. No microphone, recording, cart change or order was used.

The user's full multi-minute delay was not reproduced as a provider/model bottleneck.
Network reliability and free-plan cold starts remain separate possibilities; they
are not claimed as a proven cause. The synthetic probe is diagnostic tooling, not
human listening evidence.

## Deployment

Source **e5c887ae** was pushed to the existing production branch. Vercel and
Render both serve `zara-36`; negotiated action/context responses were verified
through both origins. A read returned in **188.11 ms** directly from Render and
**761.19 ms** through Vercel in individual checks. These numbers describe that
HTTP read, not full voice replies or comparative percentiles.

The existing LiveKit agent's code-only deployment completed. Version
**xopsH3gQW22e** was observed **Running** in `ap-south`. Production provider
secrets/settings were preserved. Build and status output are retained locally in
`deployment/evidence/latency-2026-12-15/`.

A further synthetic setup attempt during the worker rollout prepared a session
in 3,691.82 ms and seats/context in 8,656.63 ms, but reached its one-minute deadline
before worker activation. Its server generation was successfully cleaned up.
This is a rollout observation, not a normal warm-start or spoken-latency result.

## Final hosted voice result

After the new worker was confirmed Running, the approved synthetic Urdu test
completed successfully against the actual Vercel/Render/LiveKit/STT/LLM/TTS path:

| Stage | Observed time |
| --- | --- |
| Hosted session prepared | 2,631.94 ms after test start |
| Both seats and initial context ready | 5,574.93 ms after test start |
| Worker active | 10,308.16 ms after test start |
| First incoming intro audio above the probe threshold | 10,753.63 ms after test start |
| User transcription received | 1,342.38 ms after synthetic speech ended |
| First incoming reply audio above the probe threshold | **3,036.21 ms after synthetic speech ended** |

The tested utterance asked for menu categories. The test completed and the hosted
generation was confirmed ended. No microphone, recording, cart change or order
was used. Raw allowlisted timing data is in
[`voice-probe-final.json`](evidence/latency-2026-12-15/voice-probe-final.json).

This is one synthetic client measurement after deployment, not p50/p95, a cold-start
guarantee, physical-device/acoustic validation or a human listening score. The
native RTC diagnostic process emitted FFI-handle destructor assertions after its
successful result/cleanup; no browser or worker failure is inferred from that
process-exit diagnostic.

## Documentation consulted

- https://docs.livekit.io/deploy/admin/quotas-and-limits/
- https://docs.livekit.io/agents/server/options/
- https://docs.livekit.io/agents/models/tts/cartesia/
- Installed SDK source for RTC joins, RPC registration, audio streams and the
  provider HTTP context; installed CLI deploy/status/logs help.
