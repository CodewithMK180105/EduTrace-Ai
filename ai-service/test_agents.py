import pytest
from fastapi.testclient import TestClient

import workflows as w
from main import app


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "fixture")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    with TestClient(app, headers={"Authorization": "Bearer fixture"}) as connection:
        yield connection


item = dict(topic="Queues", question="Which entry leaves first?", evidence="FIFO", score=1,
            maximum=2, feedback="Review order.", provisional=False)
body = {"language": "English", "items": [item]}


@pytest.mark.parametrize("route", ["recommend", "revise"])
def test_rejects_private_or_invalid_inputs(client, route):
    url = "/ai/agents/" + route
    assert client.post(url, json=body, headers={"Authorization": ""}).status_code == 401
    for items in ([], [item]*6, [dict(item, score=3)], [dict(item, rubric="private")]):
        assert client.post(url, json=dict(body, items=items)).status_code == 422


def test_revision_retries_invalid_reference(client, monkeypatch):
    indices = iter([1, 0])

    async def generate(schema, messages):
        return schema(cards=[dict(index=next(indices), explanation="Arrival order", practice="Trace A B")])

    monkeypatch.setattr(w, "generate", generate)
    assert client.post("/ai/agents/revise", json=body).json()["cards"][0]["index"] == 0


@pytest.mark.parametrize("score,activity,index,status", [
    (2, "challenge", 0, 200), (1, "practice", 0, 200), (1, "challenge", 0, 502),
    (1, "review", -1, 502), (1, "practice", 1, 502)
])
def test_next_step(client, monkeypatch, score, activity, index, status):
    calls = []

    async def generate(schema, messages):
        calls.append(schema)
        return schema(index=index, activity=activity, reason="Order", instruction="Trace A B")

    monkeypatch.setattr(w, "generate", generate)
    result = client.post("/ai/agents/recommend", json=dict(body, items=[dict(item, score=score)]))
    assert result.status_code == status
    assert len(calls) == (1 if status == 200 else 2)


@pytest.mark.parametrize("route,code,expected,limit", [
    ("agents/recommend", 503, 503, 2), ("supervisor/plan", 429, 429, 2),
    ("agents/revise", 400, 503, 1), ("supervisor/plan", 503, 200, 2)
])
def test_transient_budget(client, monkeypatch, route, code, expected, limit):
    calls = []

    async def no_wait(seconds):
        pass

    async def generate(schema, messages):
        calls.append(w.trace_id.get())
        if expected == 200 and len(calls) == 2:
            return schema(steps=["assess"], count=5, difficulty="hard")
        error = RuntimeError("sensitive provider text")
        error.status_code = code
        raise error

    monkeypatch.setattr(w, "generate", generate)
    monkeypatch.setattr(w.asyncio, "sleep", no_wait)
    trace = "171bba9d-2c21-4051-ae1e-178da8e6578c"
    response = client.post("/ai/" + route, headers={"X-Study-Trace": trace},
                           json=body if route.startswith("agents") else {"question": "test"})
    assert response.status_code == expected
    assert "sensitive" not in response.text
    assert calls == [trace] * limit
    assert w.trace_id.get() == "-"
