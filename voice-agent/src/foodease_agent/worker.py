"""LiveKit worker entrypoint — prewarm; greet only after assist dispatch."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv
from foodease_contract.startup import StartupBinding
from livekit.agents import (
    AgentSession,
    AutoSubscribe,
    JobContext,
    JobProcess,
    JobRequest,
    WorkerOptions,
    cli,
    room_io,
)

from foodease_agent.adapters.dev_wiring import (
    app_transport_mode,
    create_dev_adapter,
    wait_for_livekit_app,
)
from foodease_agent.adapters.integrated_startup import IntegratedRoomGate, report_worker_ready
from foodease_agent.agent import FoodEaseAgent, apply_speech_speed
from foodease_agent.config import ConfigError, load_config
from foodease_agent.contract.enums import ProductState
from foodease_agent.session import build_session_kwargs, build_vad

logger = logging.getLogger("foodease_agent.worker")


def prewarm(proc: JobProcess) -> None:
    """Load VAD early so the consented session starts warm (5.2)."""
    language = os.environ.get("ASSISTANT_LANGUAGE", "en").strip().lower()
    proc.userdata["vad"] = build_vad(language)
    logger.info("prewarm: silero VAD loaded language=%s", language)


def _job_assist_flag(ctx: JobContext) -> bool:
    """True when dispatch metadata marks an assist session (or metadata absent)."""
    raw = getattr(ctx.job, "metadata", None) or ""
    if not str(raw).strip():
        return True
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return True
    if "foodease.assist" not in data:
        return True
    return bool(data.get("foodease.assist"))


async def entrypoint(ctx: JobContext) -> None:
    """Run after LiveKit dispatches a job (orchestration POST /v1/assist/start)."""
    transport = app_transport_mode()
    raw = str(getattr(ctx.job, "metadata", "") or "")
    if transport == "website":
        from foodease_agent.integrated.factory import create_integrated_runtime

        await run_integrated_job(ctx, StartupBinding.model_validate_json(raw),
                                 runtime_factory=create_integrated_runtime)
        return
    if '"2.0"' in raw:
        raise RuntimeError("integrated dispatch requires FOODEASE_APP_TRANSPORT=website")
    settings = load_config()
    await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)

    adapter = create_dev_adapter(rtc_room=ctx.room if transport == "livekit" else None)
    agent = FoodEaseAgent(settings, adapter=adapter)
    agent.product_state = ProductState.CONNECTING

    async def _on_shutdown(_reason: str = "") -> None:
        agent.idle.disable()
        agent.product_state = ProductState.ENDED
        logger.info("assist_shutdown reason=%s idle_disabled=true", _reason or "n/a")

    ctx.add_shutdown_callback(_on_shutdown)

    if not _job_assist_flag(ctx):
        logger.warning("job without foodease.assist — skipping greeting/idle")
        agent.product_state = ProductState.OFF_AWAITING_CONSENT
        return

    if transport == "livekit":
        try:
            await wait_for_livekit_app(adapter, timeout_s=15.0)
        except TimeoutError:
            logger.error(
                "FOODEASE_APP_TRANSPORT=livekit but no foodease.role=app in room — "
                "start MockApp with --livekit (or Zainab site) before assist"
            )
            agent.product_state = ProductState.ERROR
            return

    bundle = build_session_kwargs(settings)
    if "vad" in ctx.proc.userdata:
        bundle.session_kwargs["vad"] = ctx.proc.userdata["vad"]

    session = AgentSession(**bundle.session_kwargs)

    if settings.noise_cancellation:
        logger.warning(
            "NOISE_CANCELLATION=true but NC module not wired on this tier; "
            "continuing without NC (see evidence/phase-5)"
        )
    room_options = room_io.RoomOptions(
        text_input=True,
        close_on_disconnect=True,
    )

    await session.start(
        agent=agent,
        room=ctx.room,
        room_options=room_options,
    )

    agent.product_state = ProductState.READY_LISTENING
    await agent.proactive_greeting(session)
    await apply_speech_speed(session, agent._tts_speed)


async def accept_job(request: JobRequest) -> None:
    """Set the server-bound worker identity before joining an integrated room."""
    try:
        mode = app_transport_mode()
        raw = str(getattr(request.job, "metadata", "") or "")
        if mode == "website":
            if os.environ.get("FOODEASE_CLOUD_RUNTIME") == "1":
                callback = urlsplit(os.environ.get("FOODEASE_SESSION_API", ""))
                if (callback.scheme != "https" or not callback.hostname
                        or callback.hostname in {"localhost", "127.0.0.1", "::1"}):
                    logger.error("cloud dispatch rejected: configure public FOODEASE_SESSION_API after hosting the backend")
                    await request.reject()
                    return
            startup = StartupBinding.model_validate_json(raw)
            await request.accept(
                identity=startup.binding.agent_identity,
                attributes={
                    "foodease.role": "agent",
                    "foodease.session": startup.binding.session_id,
                    "foodease.generation": startup.generation,
                },
            )
        elif '"2.0"' in raw:
            await request.reject()
        else:
            await request.accept()
    except (ValueError, TypeError):
        await request.reject()


async def run_integrated_job(ctx, startup: StartupBinding, *, runtime_factory=None) -> None:
    """Phase 3 gate, with an explicit runtime attachment point for Phase 4.

    No legacy/v1 adapter is substituted. Without the v2 conversation runtime,
    report unavailable and shut down rather than greeting about an unrelated cart.
    The supplied runtime must prepare without output, then expose start/close.
    """
    started = previous = time.perf_counter()

    def measured(stage: str) -> None:
        nonlocal previous
        current = time.perf_counter()
        logger.info("foodease_startup_stage session_id=%s stage=%s duration_ms=%.2f elapsed_ms=%.2f",
                    startup.binding.session_id, stage, (current - previous) * 1000,
                    (current - started) * 1000)
        previous = current

    await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)
    measured("room_connect")
    gate = IntegratedRoomGate(ctx.room, startup)
    runtime = None

    async def cleanup(_reason=""):
        gate.close()
        if runtime is not None:
            await runtime.close()

    ctx.add_shutdown_callback(cleanup)
    startup_stage = "room_context"
    try:
        snapshot = await gate.wait_ready(timeout=15)
        measured("room_context")
        startup_stage = "prepare_runtime"
        if runtime_factory is not None:
            runtime = await runtime_factory(ctx, startup, gate)
        measured("prepare_runtime")
        if gate.latest is None:
            raise RuntimeError("integrated context unavailable")
        startup_stage = "worker_ready"
        response = await report_worker_ready(
            os.environ.get("FOODEASE_SESSION_API", "http://127.0.0.1:8090"),
            startup,
            max(snapshot.revision, gate.latest.revision),
            runtime_ready=runtime is not None,
        )
        if response.get("greeting_allowed") is not True or gate.closed or runtime is None:
            raise RuntimeError("integrated runtime unavailable or generation ended")
        measured("worker_ready")
        # The server verifies consent, app/user/worker roles and browser readiness.
        startup_stage = "start_runtime"
        await runtime.start()
        measured("start_runtime")
    except asyncio.CancelledError:
        await cleanup()
        ctx.shutdown("integrated_startup_cancelled")
        raise
    except Exception as error:
        logger.warning("integrated startup failed stage=%s error_type=%s", startup_stage, type(error).__name__)
        await cleanup()
        ctx.shutdown("integrated_startup_failed")


def main() -> None:
    load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=False)
    if len(sys.argv) > 1 and sys.argv[1] in {"start", "dev"} and "--help" not in sys.argv[2:]:
        try:
            load_config()
        except ConfigError as error:
            raise SystemExit(str(error)) from None
    agent_name = (os.environ.get("FOODEASE_AGENT_NAME") or "foodease").strip() or "foodease"
    options = {}
    if port := os.environ.get("FOODEASE_WORKER_PORT"):
        parsed = int(port)
        if not 1 <= parsed <= 65535:
            raise ValueError("FOODEASE_WORKER_PORT must be between 1 and 65535")
        options.update(port=parsed, host="127.0.0.1")
    cli.run_app(
        WorkerOptions(
            entrypoint_fnc=entrypoint,
            prewarm_fnc=prewarm,
            request_fnc=accept_job,
            agent_name=agent_name,
            initialize_process_timeout=60,
            **options,
        )
    )


if __name__ == "__main__":
    main()
