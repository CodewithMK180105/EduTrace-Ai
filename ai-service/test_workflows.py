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
        if schema is w.Summary:
            return schema(text="FIFO", source=0, topics=[dict(topic="Queues", description="Order",
                          points=["FIFO"], source=0)], terms=[], takeaways=["Check the order"])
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


@pytest.mark.parametrize("invalid", [2.5, 0.25])
def test_invalid_marks_never_reach_learner(client, monkeypatch, invalid):
    calls = []

    async def draft(schema, messages):
        calls.append(messages)
        return schema(grades=[dict(index=0, uncertain=True, revision="Review FIFO",
            criteria=[dict(index=0, score=invalid, feedback="Name"),
                      dict(index=1, score=1, feedback="Order")])])

    monkeypatch.setattr(w, "generate", draft)
    response = dict(question="Which policy?", expectedAnswer="FIFO", evidence="FIFO",
                    answer="Queue", rubric=[dict(description="Name", marks=2),
                                            dict(description="Order", marks=3)])
    result = client.post("/ai/quiz/grade", json=dict(responses=[response], language="English"))
    assert result.status_code == 502
    assert len(calls) == 2


def test_wrong_rubric_total_retried(client, monkeypatch):
    calls = []

    async def draft(schema, messages):
        calls.append(messages)
        return schema(written=[dict(kind="long", question="Explain FIFO", source=0,
            expectedAnswer="First in, first out", topic="Queues",
            rubric=[dict(description="Name", marks=2), dict(description="Explain", marks=1+len(calls))])])

    monkeypatch.setattr(w, "generate", draft)
    result = client.post("/ai/quiz/written", json=dict(source, kinds=["long"], marks=5, difficulty="hard"))
    assert result.status_code == 200
    assert len(calls) == 2
    assert result.json()["written"][0]["evidence"]["startTime"] == 12


def test_chat_passages_retry_and_stream_limit(client, monkeypatch):
    calls = []

    class Busy(Exception):
        code = 429

    async def fail(*args):
        calls.append(1)
        raise Busy("private provider message")

    async def no_wait(delay):
        assert delay > 0

    monkeypatch.setattr(w, "incremental", fail)
    monkeypatch.setattr(w.asyncio, "sleep", no_wait)
    result = client.post("/ai/chat/passages?stream=true", json=dict(source, question="FIFO?"))
    assert len(calls) == 2
    assert result.json() == {"error": "Model unavailable", "status": 429}


def test_retrieval_failure_is_distinct_from_generation(client, monkeypatch):
    def fail(data):
        raise RuntimeError("sensitive data")
    monkeypatch.setattr(main, "retrieve", fail)
    result = client.post("/ai/chat", json=dict(source, scope=scope, question="FIFO?"))
    assert result.status_code == 503 and result.headers["x-retrieval-failed"] == "1"
    assert "sensitive" not in result.text


@pytest.mark.parametrize("pdf", [False, True])
def test_notes_require_distributed_evidence(client, monkeypatch, pdf):
    calls = []
    rows = [dict(text=("Topic %d " % i) * 65, startTime=i*20, endTime=i*20+19,
                 pageNumber=i+1 if pdf else None) for i in range(9)]

    async def notes(schema, messages):
        calls.append(messages)
        indices = [0, 1, 2] if len(calls) == 1 else [0, 4, 8]
        return schema(text="Overview", source=0,
                      topics=[dict(topic=f"Topic {i}", description="Explanation",
                                   points=["A point"], source=i) for i in indices],
                      terms=[dict(term="Example", definition="Definition")], takeaways=["Recap"])

    monkeypatch.setattr(w, "generate", notes)
    response = client.post("/ai/summary/generate", json=dict(segments=rows))
    assert response.status_code == 200
    assert len(calls) == 2
    notes = response.json()
    field = "pageNumber" if pdf else "startTime"
    assert [t["evidence"][field] for t in notes["topics"]] == ([1,5,9] if pdf else [0,80,160])
    assert notes["terms"][0]["term"] == "Example"
    assert notes["takeaways"] == ["Recap"]


def test_spoken_chat_language(client, monkeypatch):
    async def reply(schema, messages):
        assert "spoken explanation in Spanish" in messages[0][1]
        return schema(text="Primero en entrar, primero en salir.", source=0)

    monkeypatch.setattr(w, "generate", reply)
    answer = client.post("/ai/chat/passages", json=dict(source, question="FIFO?", language="Spanish"))
    assert answer.status_code == 200
    assert answer.json()["evidence"]["startTime"] == 12


def test_viva_uses_prior_feedback_and_rejects_duplicate(client, monkeypatch):
    previous = dict(question="Describe FIFO.", score=2, revision="Explain arrival order.")
    calls = []

    async def reply(schema, messages):
        calls.append(messages)
        assert json.loads(messages[1][1])["prior_turns"] == [previous]
        question = previous["question"] if len(calls) == 1 else "Which entry leaves first?"
        return schema(written=[dict(kind="short", question=question, topic="Queues",
            expectedAnswer="Oldest first", source=0,
            rubric=[dict(description="Order", marks=3), dict(description="Reason", marks=2)])])

    monkeypatch.setattr(w, "generate", reply)
    result = client.post("/ai/quiz/written", json=dict(source, viva=True, previous=[previous],
                         difficulty="easy", kinds=["short"], marks=5))
    assert result.status_code == 200
    assert len(calls) == 2
    assert result.json()["written"][0]["question"] != previous["question"]


def test_targeted_reassessment_requires_new_question(client, monkeypatch):
    calls = []

    async def reply(schema, messages):
        data = json.loads(messages[1][1])
        assert data["focus"] == "Queues"
        assert data["previous_question"] == question["question"]
        calls.append(1)
        text = question["question"] if len(calls) == 1 else "What order does a queue use?"
        return schema(mcqs=[dict(question, question=text)])

    monkeypatch.setattr(w, "generate", reply)
    result = client.post("/ai/quiz/generate", json=dict(source, count=1, focus="Queues",
                         previousQuestion=question["question"]))
    assert result.status_code == 200
    assert len(calls) == 2
    assert result.json()["mcqs"][0]["question"] != question["question"]
