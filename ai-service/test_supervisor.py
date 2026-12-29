import asyncio

import pytest
from fastapi.testclient import TestClient

import supervisor as s
import workflows as w
from main import app


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "fixture")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    with TestClient(app, headers={"Authorization": "Bearer fixture"}) as c:
        yield c


@pytest.mark.parametrize("model,route", [
    (w.Chat, "explain"), (w.Transcript, "summarize"), (w.Quiz, "mcq"),
    (w.Written, "written"), (w.Submission, "evaluate"), (s.StudyRequest, "preview"),
])
def test_trusted_routes(model, route):
    assert s.supervise({"data": model.model_construct()}) == {"route": route}


def test_denied_routes():
    for data in (object(), w.Submission.model_construct()):
        with pytest.raises(ValueError):
            s.supervise({"data": data, "stream": True})


url = "/ai/supervisor/plan"


def test_private_planner(client):
    question = {"question": "Explain SQL"}
    assert client.post(url, json=question, headers={"Authorization": ""}).status_code == 401
    for body in ({"question": " "}, {"question": "x"*4001}, dict(question, route="evaluate")):
        assert client.post(url, json=body).status_code == 422


def test_plan_never_executes(client, monkeypatch):
    calls = []

    async def classify(schema, messages):
        calls.append(schema)
        return schema(steps=["assess", "evaluate", "revise"], count=5, difficulty="hard")

    async def forbidden(*args):
        pytest.fail("Planning must not execute a tool")

    monkeypatch.setattr(w, "generate", classify)
    monkeypatch.setattr(w, "grade", forbidden)
    monkeypatch.setattr(w, "run", forbidden)
    response = client.post(url, json={"question": "Five hard questions, grade and review later"})
    assert response.json() == {"steps": ["assess", "evaluate", "revise"], "count": 5, "difficulty": "hard"}
    assert calls == [s.Plan]


@pytest.mark.parametrize("steps", [["delete"], ["assess", "assess"], ["clarify", "assess"],
                                  ["evaluate", "assess"], ["explain"]])
def test_bad_plan_requests_clarification(client, monkeypatch, steps):
    async def invalid(schema, messages):
        return schema(steps=steps, count=3, difficulty=None)

    monkeypatch.setattr(w, "generate", invalid)
    assert client.post(url, json={"question": "Help"}).json()["steps"] == ["clarify"]


def test_timeout(client, monkeypatch):
    async def timeout(*args):
        raise TimeoutError()

    monkeypatch.setattr(w, "generate", timeout)
    assert client.post(url, json={"question": "Help"}).status_code == 504


def test_stream_preserves_previews_and_one_validated_result(monkeypatch):
    async def incremental(messages, size):
        w.get_stream_writer()({"preview": "First"})
        w.get_stream_writer()({"preview": "First in"})
        return w.Answer(text="First in first out", source=0)

    monkeypatch.setattr(w, "incremental", incremental)
    data = w.Chat(question="FIFO?", segments=[w.Segment(text="FIFO", startTime=0, endTime=2)])

    async def collect():
        return [event async for event in s.stream_chat(data)]

    events = asyncio.run(collect())
    assert events[:2] == [{"preview": "First"}, {"preview": "First in"}]
    assert len(events) == 3 and events[-1]["result"]["evidence"]["text"] == "FIFO"
