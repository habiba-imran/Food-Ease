"""One bounded, synthetic hosted voice test. No microphone, recording or order.

Requires provider-cost approval. Uses the real hosted authority and role tokens;
received audio timing measures a synthetic RTC client, not human-heard latency.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import time
import traceback
from datetime import UTC, datetime
from uuid import uuid4

import httpx
from cloud import local_environment, redact
from foodease_agent.config import load_config
from foodease_agent.session import build_tts
from livekit import rtc
from livekit.agents.types import APIConnectOptions
from livekit.agents.utils import http_context

BASE = "https://food-ease-seven.vercel.app"


async def probe():
    started = time.perf_counter()
    result = {"microphone_used": False, "recording_saved": False, "orders_submitted": 0}
    app, user = rtc.Room(), rtc.Room()
    client = httpx.AsyncClient(timeout=12, trust_env=False, headers={"Origin": BASE},
                               limits=httpx.Limits(keepalive_expiry=120))
    sid = prepared = None
    request_id = "latency-" + uuid4().hex
    tasks, streams = [], []
    intro_done, reply_done, first_audio = asyncio.Event(), asyncio.Event(), asyncio.Event()
    phase = "intro"
    source = None
    tts = build_tts(load_config(environ=local_environment()))

    def mark(name):
        result[name + "_ms"] = round((time.perf_counter() - started) * 1000, 2)

    async def http(path, body=None):
        headers = {"X-FoodEase-Session": sid} if sid else {}
        if path == "/api/v2/app/action":
            headers["Accept"] = "application/vnd.foodease.action-context+json"
        response = await client.request("POST" if body is not None else "GET", BASE + path,
                                        json=body, headers=headers)
        response.raise_for_status()
        return response.json()

    def event(kind, payload, revision=None):
        value = {"schema_version": "2.0", "session_id": sid, "event_id": uuid4().hex,
                 "turn_id": None, "timestamp": datetime.now(UTC).isoformat(),
                 "type": kind, "payload": payload}
        if revision is not None:
            value["context_revision"] = revision
        return json.dumps(value)

    async def context(snapshot=None):
        snapshot = snapshot if snapshot is not None else await http("/api/v2/app/context")
        await app.local_participant.publish_data(
            event("app.context_updated", snapshot, snapshot["revision"]),
            reliable=True, topic="foodease.context.v2")
        return snapshot

    async def action(data):
        if data.caller_identity != prepared["binding"]["agent_identity"]:
            raise ValueError("unbound caller")
        body = json.loads(data.payload)
        if body["payload"]["operation"] not in {
            "get_current_context", "get_cart", "get_item_details", "filter_menu", "search_menu"
        }:
            raise ValueError("probe does not permit cart changes or checkout")
        response = await http("/api/v2/app/action", body)
        receipt = response.get("result", response)
        snapshot = response.get("context")
        if snapshot is None and receipt["payload"]["operation"] == "get_current_context":
            snapshot = receipt["payload"]["verified_state"]["snapshot"]
        await context(snapshot)
        return json.dumps(receipt)

    @app.on("participant_connected")
    def joined(participant):
        if prepared and participant.identity == prepared["binding"]["agent_identity"]:
            tasks.append(asyncio.create_task(context()))

    @user.on("data_received")
    def received(packet):
        if not prepared or not packet.participant or packet.participant.identity != prepared["binding"]["agent_identity"]:
            return
        data = json.loads(packet.data)
        if data["type"] == "transcript.assistant" and data["payload"]["phase"] in {"completed", "failed"}:
            if data["payload"]["phase"] == "failed":
                result[phase + "_failed"] = True
            (intro_done if phase == "intro" else reply_done).set()
        if data["type"] == "transcript.user.final" and phase == "reply":
            mark("transcription_received")

    async def consume(track):
        stream = rtc.AudioStream(track, sample_rate=24000, num_channels=1)
        streams.append(stream)
        async for frame in stream:
            if any(abs(value) > 250 for value in frame.frame.data):
                key = phase + "_first_audio_ms"
                if key not in result:
                    mark(phase + "_first_audio")
                    if phase == "reply":
                        first_audio.set()

    @user.on("track_subscribed")
    def subscribed(track, publication, participant):
        if track.kind == rtc.TrackKind.KIND_AUDIO and participant.identity == prepared["binding"]["agent_identity"]:
            tasks.append(asyncio.create_task(consume(track)))

    async def run():
        nonlocal sid, prepared, phase, source
        sid = (await http("/api/v2/app/sessions", {}))["session_id"]
        prepared = await http("/assist/v2/assist/start", {"request_id": request_id, "consent": True})
        mark("session_prepared")
        await asyncio.gather(app.connect(prepared["livekit_url"], prepared["tokens"]["app"]["token"],
                                        rtc.RoomOptions(auto_subscribe=False)),
                             user.connect(prepared["livekit_url"], prepared["tokens"]["user"]["token"]))
        app.local_participant.register_rpc_method("foodease.action.v2", action)
        source = rtc.AudioSource(tts.sample_rate, tts.num_channels)
        track = rtc.LocalAudioTrack.create_audio_track("synthetic-probe", source)
        await user.local_participant.publish_track(track, rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_MICROPHONE))
        snapshot = await context()
        mark("seats_ready")
        await http("/assist/v2/assist/ready", {"request_id": request_id, "generation": prepared["generation"],
                   "context_revision": snapshot["revision"], "media_ready": True,
                   "playback_ready": True, "app_ready": True})
        while True:
            status = await http("/assist/v2/assist/status/" + request_id)
            if status["state"] == "active":
                break
            if status["state"] == "ended":
                raise RuntimeError("worker startup ended")
            await asyncio.sleep(.4)
        mark("worker_active")
        await user.local_participant.publish_data(event("app.control", {"intent": "switch_mode", "mode": "voice"}),
                                                  reliable=True, topic="foodease.control.v2")
        await intro_done.wait()
        frames = []
        async with tts.synthesize("آپ کے مینو میں کون سی کیٹیگریز ہیں؟", conn_options=APIConnectOptions(max_retry=0, timeout=8)) as audio:
            async for chunk in audio:
                frames.append(chunk.frame)
        phase = "reply"
        for frame in frames:
            await source.capture_frame(frame)
        await source.wait_for_playout()
        mark("synthetic_speech_ended")
        await first_audio.wait()
        await reply_done.wait()
        result["reply_after_speech_ms"] = round(result["reply_first_audio_ms"] - result["synthetic_speech_ended_ms"], 2)
        result["completed"] = True

    try:
        async with http_context.open():
            await asyncio.wait_for(run(), timeout=60)
    except Exception as error:
        print(redact(traceback.format_exc(), local_environment()))
        result["completed"] = False
        result["error_type"] = type(error).__name__
        mark("stopped")
    finally:
        if prepared:
            try:
                ended = await http("/assist/v2/assist/end", {"request_id": request_id, "generation": prepared["generation"]})
                result["session_cleaned"] = ended["state"] == "ended"
            except Exception as error:
                result["cleanup_error_type"] = type(error).__name__
        await asyncio.gather(app.disconnect(), user.disconnect(), return_exceptions=True)
        if source is not None:
            await source.aclose()
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        await asyncio.gather(*(stream.aclose() for stream in streams), return_exceptions=True)
        await tts.aclose()
        await client.aclose()
        print(json.dumps(result), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--allow-provider-cost", action="store_true")
    if not parser.parse_args().allow_provider_cost:
        parser.error("Explicit provider-cost approval is required for this live test.")
    asyncio.run(probe())
