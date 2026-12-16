"""Dependency degradation and fresh-state recovery; no business-write retries."""

from __future__ import annotations

import asyncio
import json
import logging
import time
from collections import deque
from typing import Any

logger = logging.getLogger(__name__)


class RuntimeRecovery:
    def __init__(self, runtime: Any):
        self.runtime = runtime
        self.speech_failed = False
        self.room_lost = False
        self.was_paused = False
        # Event observations only. These are NOT audible-stop latency measurements.
        self.observations: deque[dict] = deque(maxlen=128)

    def observe(self, kind: str, **fields) -> None:
        self.observations.append({"kind": kind, "monotonic": time.monotonic(), **fields})
        # Existing observations contain only state/timing metadata, never speech.
        snapshot = getattr(self.runtime, "snapshot", None)
        logger.info("foodease_runtime_event %s", json.dumps({
            "kind": kind,
            "session_id": snapshot.session_id if snapshot is not None else None,
            **fields,
        }))

    def revoke(self) -> None:
        runtime = self.runtime
        runtime.epoch += 1
        if runtime.active_turn:
            runtime.active_turn.discarded = True
        runtime._invalidate_confirmation()
        runtime.references.clear()
        runtime.references_stale = True
        runtime.browse.reset([], runtime.snapshot.revision)
        runtime.details.clear()
        runtime.last_cart_item = runtime._last_completed = None
        runtime._interrupt()

    def provider_error(self, event: Any) -> None:
        runtime, error = self.runtime, event.error
        if not runtime.closed:
            self.observe("provider_error_observed", component=getattr(error, "type", "unknown"),
                         recoverable=bool(getattr(error, "recoverable", True)))
        if runtime.closed or getattr(error, "recoverable", True):
            return
        kind = getattr(error, "type", "unknown")
        self.observe("provider_error", component=kind)
        cause = getattr(error, "error", None)
        status = getattr(cause, "status_code", None)
        logger.warning("provider failed component=%s error_type=%s status=%s",
                       kind, type(cause).__name__, status if isinstance(status, int) else None)
        self.revoke()
        if kind == "llm_error" and status == 429:
            # Keep the room and microphone available. The failed turn is revoked
            # because it may already have committed a cart action before the 429.
            error.recoverable = True
            message = "I’m busy right now. Check your cart before repeating an order request."
            message = runtime.t(message)
            runtime._publish(
                "agent.error", {"code": "not_available", "message": message, "fatal": False}
            )
            runtime.say(message)
            return
        speech = kind in {"stt_error", "tts_error"}
        if speech:
            # The SDK emits before deciding to close. Retain a silent text lane;
            # never restart a failed STT stream or invoke failed TTS for a warning.
            error.recoverable = True
            self.speech_failed = True
            runtime.mode = runtime._announced_mode = "typed"
            runtime.paused = runtime.muted = runtime.typed_audio = False
            runtime._set_audio()
            message = "Voice is unavailable. You can type your request or browse yourself."
        else:
            runtime.mode = "manual"
            runtime.end_local()
            message = "Assistance is unavailable. Please continue using the page controls."
        message = runtime.t(message)
        runtime._publish(
            "agent.error", {"code": "not_available", "message": message, "fatal": not speech}
        )

        async def notify():
            try:
                await runtime.adapter.publish_control(
                    "switch_mode", "typed" if speech else "manual"
                )
            except Exception:
                # If notification fails, fail closed locally; no hidden working mic.
                runtime.end_local()

        task = asyncio.create_task(notify())
        runtime._output_tasks.add(task)
        task.add_done_callback(runtime._output_tasks.discard)

    def room_reconnecting(self, *args) -> None:
        runtime = self.runtime
        if runtime.closed or self.room_lost:
            return
        self.was_paused = runtime.paused
        self.room_lost = True
        self.revoke()
        runtime.paused = True
        runtime._set_audio()

    def room_reconnected(self, *args) -> None:
        runtime = self.runtime
        if runtime.closed or not self.room_lost:
            return
        self.room_lost = False
        if self.was_paused or runtime.mode not in {"voice", "typed"}:
            return
        task = asyncio.create_task(self.resume())
        runtime._background.add(task)
        task.add_done_callback(runtime._background.discard)

    async def resume(self) -> bool:
        runtime = self.runtime
        if runtime.closed or self.room_lost:
            return False
        self.revoke()
        runtime.paused = True
        runtime._set_audio()
        epoch = runtime.epoch
        try:
            # Finish lookups before fetching the snapshot: a pending operation may
            # commit while its receipt is being recovered.
            for owned in tuple(runtime.pending.values()):
                await runtime.broker.reconcile(owned)
            fresh = await runtime.adapter.get_snapshot()
            if (
                fresh.session_id != runtime.snapshot.session_id
                or fresh.revision < runtime.snapshot.revision
            ):
                raise ValueError("stale recovery context")
            if runtime.closed or runtime.epoch != epoch:
                return False
            runtime.on_context(fresh)
            runtime.paused = runtime.muted = runtime.tips_paused = False
            runtime._set_audio()
            return True
        except Exception:
            runtime._publish(
                "agent.error",
                {
                    "code": "not_available",
                    "message": (
                        "The current page could not be checked. Assistance stays paused; "
                        "manual controls remain available."
                    ),
                    "fatal": False,
                },
            )
            return False
