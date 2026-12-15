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

Consequently, the user's full multi-minute delay and live conversational latency
have not been reproduced as a provider/model bottleneck. Network reliability and
free-plan cold starts remain separate possibilities; they are not claimed as a
proven cause. The synthetic probe is diagnostic tooling, not human listening evidence.

## Deployment

Pending matched Git/Vercel/Render publication and a code-only deployment of the
existing LiveKit agent, preserving its production secrets. Update this section
after observing the actual rollout.

## Documentation consulted

- https://docs.livekit.io/deploy/admin/quotas-and-limits/
- https://docs.livekit.io/agents/server/options/
- https://docs.livekit.io/agents/models/tts/cartesia/
- Installed SDK source for RTC joins, RPC registration, audio streams and the
  provider HTTP context; installed CLI deploy/status/logs help.
