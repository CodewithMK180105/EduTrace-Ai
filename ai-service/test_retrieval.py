import json

from fastapi.testclient import TestClient
import pytest
from qdrant_client import QdrantClient

import main
import retrieval as r
import workflows as w


def row(text, second):
    return {"text": text, "startTime": second, "endTime": second + 5}


def scope(source="a", kind="user", owner="1"):
    return {"sourceId": source * 24, "access": kind + ":" + owner * 24}


@pytest.fixture
def db(monkeypatch, tmp_path):
    client = QdrantClient(path=str(tmp_path / "vectors"))
    client.create_collection(r.COLLECTION, vectors_config=r.qm.VectorParams(
        size=r.DIMENSIONS, distance=r.qm.Distance.COSINE))
    monkeypatch.setattr(r, "database", lambda: client)
    monkeypatch.setenv("AI_SERVICE_TOKEN", "test")
    monkeypatch.setenv("RETRIEVAL_MIN_SCORE", "0.3")
    calls = []

    def embed(texts):
        calls.extend(texts)
        def vector(t):
            v = [0.] * r.DIMENSIONS
            v[0 if "deadlock" in t else 1 if "piano" in t else 2] = 1.
            return v
        return [vector(t) for t in texts]

    monkeypatch.setattr(r, "embed", embed)
    yield client, calls
    client.close()


def test_long_lecture_exact_citation_cache_and_no_evidence(db, monkeypatch):
    client, calls = db
    rows = [row("Scheduling example " + str(i), i * 10) for i in range(900)]
    rows[743] = row("A deadlock can involve circular waiting.", 7430)
    data = {"scope": scope(), "segments": rows, "question": "What causes deadlock?"}
    prompts = []

    async def answer(schema, messages):
        context = json.loads(messages[1][1])["segments"]
        prompts.append(context)
        index = next(s["index"] for s in context if "deadlock" in s["text"])
        return schema(text="Circular waiting.", source=index)

    monkeypatch.setattr(w, "generate", answer)
    with TestClient(main.app, headers={"Authorization": "Bearer test"}) as api:
        assert api.post("/ai/chat", json=data).json()["evidence"] == rows[743]
        assert len(prompts[0]) < 12
        assert client.count(r.COLLECTION).count == 100
        count = len(calls)
        data["question"] = "How do I play piano?"
        assert api.post("/ai/chat", json=data).json() == {"text": r.NO_EVIDENCE, "evidence": None}
        assert len(calls) == count + 1 and len(prompts) == 1
        del data["scope"]
        assert api.post("/ai/chat", json=data).status_code == 422


def test_source_access_revision_and_deletion(db):
    client, _ = db
    scopes = [scope(), scope(owner="2"), scope(source="b"),
              scope(kind="class"), scope(kind="class", owner="2")]
    for index, access in enumerate(scopes):
        data = r.Search(scope=access, question="deadlock", segments=[row("deadlock " + str(index), 0)])
        assert [s.text for s in r.retrieve(data)] == ["deadlock " + str(index)]
    assert client.count(r.COLLECTION).count == len(scopes)
    # Every access dimension is required even when other records share the same content revision.
    revision = client.scroll(r.COLLECTION, limit=1)[0][0].payload["revision"]
    conditions = r.filters(r.Scope(**scopes[0]), revision).must
    assert {c.key for c in conditions} == {"sourceId", "access", "revision"}
    data.segments = [w.Segment(**row("deadlock updated", 35))]
    assert r.retrieve(data)[0].startTime == 35
    assert client.count(r.COLLECTION).count == len(scopes)
    r.remove(data.scope)
    assert client.count(r.COLLECTION).count == len(scopes) - 1
    assert client.count(r.COLLECTION, count_filter=r.filters(data.scope)).count == 0


def test_pdf_pages_and_selection_cleanup(db):
    client, _ = db
    pages = [{**row("deadlock page " + str(i), 0), "pageNumber": i} for i in (1, 2)]
    data = r.Search(scope=scope(), question="deadlock", segments=pages)
    assert {s.pageNumber for s in r.retrieve(data)} == {1, 2}
    assert client.count(r.COLLECTION).count == 2
    for i, page in enumerate(pages, 1):
        selected = r.Search(scope={**scope(), "selectionKey": str(i)*64},
                            question="deadlock", segments=[page])
        assert [s.pageNumber for s in r.retrieve(selected)] == [i]
    assert client.count(r.COLLECTION).count == 4
    r.remove(data.scope)
    assert client.count(r.COLLECTION).count == 0
