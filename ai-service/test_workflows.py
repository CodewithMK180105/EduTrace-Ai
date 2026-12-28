import json

import pytest
from fastapi.testclient import TestClient

import workflows as w
import main
from main import app

source = {"segments": [{"text": "  FIFO   is a queue policy. ", "startTime": 12, "endTime": 14}]}
scope = {"sourceId": "1"*24, "access": "user:" + "2"*24}
question = {"question": "Which policy?", "options": ["FIFO", "LIFO", "LRU", "LFU"],
            "correctAnswer": "A", "explanation": "The first entry leaves first.", "source": 0}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(main, "retrieve", lambda data: data.segments)
    monkeypatch.setenv("AI_SERVICE_TOKEN", "fixture")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    with TestClient(app, headers={"Authorization": "Bearer fixture"}) as c:
        yield c


def test_auth_and_health(client):
    assert client.get("/ai/health", headers={"Authorization": ""}).status_code == 401
    assert client.get("/ai/health").json() == {"ok": True, "providerConfigured": False}
    assert client.post("/ai/summary/generate", json=source).status_code == 503


def test_transcript(client):
    second = {"text": "Intro", "startTime": 1, "endTime": 0}
    result = client.post("/ai/transcript/process", json={"segments": source["segments"] + [second]}).json()
    assert result["raw"] == "Intro FIFO is a queue policy."
    assert result["segments"][0]["endTime"] == 1
    assert client.post("/ai/transcript/process", json={"segments": []}).status_code == 422


def test_generation_and_history(client, monkeypatch):
    calls = []

    async def generate(schema, messages):
        calls.append(json.loads(messages[1][1]))
        return schema(text="FIFO", source=0)

    monkeypatch.setattr(w, "generate", generate)
    history = [{"role": "assistant", "content": "Queues"}]
    for route, payload in [("summary/generate", source), ("chat", dict(source, scope=scope, question="Which?", history=history))]:
        result = client.post("/ai/" + route, json=payload).json()
        assert result["evidence"]["text"] == "FIFO is a queue policy."
        assert result["evidence"]["startTime"] == 12
    assert calls[1]["history"] == history
    assert calls[0]["segments"] == [{"index": 0, "text": "FIFO is a queue policy."}]


def test_summary_requires_evidence_but_unsupported_chat_allows_none(client, monkeypatch):
    async def uncited(schema, messages):
        return schema(text="No supporting evidence.", source=None)

    monkeypatch.setattr(w, "generate", uncited)
    assert client.post("/ai/summary/generate", json=source).status_code == 502
    reply = client.post("/ai/chat", json=dict(source, scope=scope, question="What about trees?"))
    assert reply.status_code == 200
    assert reply.json()["evidence"] is None


@pytest.mark.parametrize("bad", [dict(source=2), dict(options=["A", "a", "c", "d"])])
def test_retry_invalid_quiz(client, monkeypatch, bad):
    attempts = []

    async def generate(schema, messages):
        attempts.append(1)
        return schema(mcqs=[question if len(attempts) == 2 else {**question, **bad}])

    monkeypatch.setattr(w, "generate", generate)
    result = client.post("/ai/quiz/generate", json=dict(source, count=1))
    assert len(attempts) == 2
    assert result.json()["mcqs"][0]["evidence"]["startTime"] == 12


def test_exhaustion_and_timeout(client, monkeypatch):
    calls = []

    async def invalid(schema, messages):
        calls.append(1)
        raise w.InvalidOutput()

    async def timeout(schema, messages):
        raise TimeoutError()

    monkeypatch.setattr(w, "generate", invalid)
    assert client.post("/ai/summary/generate", json=source).status_code == 502
    assert len(calls) == 2
    monkeypatch.setattr(w, "generate", timeout)
    assert client.post("/ai/chat", json=dict(source, scope=scope, question="What?")).status_code == 504
    assert client.post("/ai/quiz/generate", json=dict(source, count=0)).status_code == 422
