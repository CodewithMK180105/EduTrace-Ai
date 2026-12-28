"""Index transcript chunks once per revision and retrieve only from the authorized source."""
from functools import lru_cache
import hashlib
import json
import os
from pathlib import Path
from threading import Lock
from uuid import NAMESPACE_URL, uuid5

from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from qdrant_client import QdrantClient, models as qm

from workflows import Chat, Segment, Transcript, normalize

COLLECTION = "edutrace_lectures_v1"
DIMENSIONS = 768
MODEL = "gemini-embedding-2"
NO_EVIDENCE = "I couldn't find support for that in the selected material. Try a different question or check another source."
_locks = [Lock() for _ in range(32)]
_init_lock = Lock()


class Scope(BaseModel):
    sourceId: str = Field(pattern=r"^[a-f0-9]{24}$")
    selectionKey: str = Field(default="whole", pattern=r"^(whole|[a-f0-9]{64})$")
    access: str = Field(pattern=r"^(user|class):[a-f0-9]{24}$")


class IndexRequest(Transcript):
    scope: Scope


class Reference(BaseModel):
    revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    count: int = Field(gt=0)


class Search(Chat):
    scope: Scope
    reference: Reference | None = None
    segments: list[Segment] = Field(default_factory=list, max_length=30000)


class IndexMiss(Exception):
    pass


@lru_cache(maxsize=1)
def store():
    url = os.getenv("QDRANT_URL")
    if url:
        client = QdrantClient(url=url, api_key=os.getenv("QDRANT_API_KEY"), timeout=15)
    else:
        path = os.getenv("QDRANT_PATH", str(Path(__file__).parent / ".qdrant"))
        client = QdrantClient(location=":memory:") if path == ":memory:" else QdrantClient(path=path)
    if not client.collection_exists(COLLECTION):
        client.create_collection(COLLECTION, vectors_config=qm.VectorParams(
            size=DIMENSIONS, distance=qm.Distance.COSINE))
        if url:
            for key in ("sourceId", "access", "revision"):
                client.create_payload_index(COLLECTION, key, qm.PayloadSchemaType.KEYWORD)
    return client


def database():
    with _init_lock:
        return store()


def embed(texts):
    vectors = []
    with genai.Client(api_key=os.environ["GEMINI_API_KEY"],
                      http_options=types.HttpOptions(timeout=30000)) as client:
        for start in range(0, len(texts), 24):
            batch = texts[start:start + 24]
            response = client.models.embed_content(
                model=MODEL, contents=[types.Content(parts=[types.Part(text=t)]) for t in batch],
                config=types.EmbedContentConfig(output_dimensionality=DIMENSIONS))
            if len(response.embeddings) != len(batch):
                raise ValueError("Unexpected embedding count")
            vectors.extend(e.values for e in response.embeddings)
    return vectors


def chunks(segments):
    group, length = [], 0
    for segment in segments:
        for offset in range(0, len(segment.text), 1100):
            text = segment.text[offset:offset + 1100]
            if group and (segment.pageNumber != group[0].get("pageNumber") or length + len(text) > 1100 or segment.startTime - group[0]["startTime"] >= 90):
                yield group
                group, length = [], 0
            group.append({**segment.model_dump(exclude_none=True), "text": text})
            length += len(text)
    if group:
        yield group


def condition(key, value):
    return qm.FieldCondition(key=key, match=qm.MatchValue(value=value))


def filters(scope, revision=None):
    fields = scope.model_dump(exclude_defaults=True)
    if revision:
        fields["revision"] = revision
    return qm.Filter(must=[condition(k, v) for k, v in fields.items()])


def lock_for(scope):
    return _locks[int(scope.sourceId, 16) % len(_locks)]


def remove(scope):
    with lock_for(scope):
        database().delete(COLLECTION, points_selector=filters(scope.model_copy(update={"selectionKey": "whole"})), wait=True)


def index_source(data: IndexRequest | Search):
    scope = data.scope
    groups = list(chunks(normalize(data)["segments"]))
    revision = hashlib.sha256(json.dumps([MODEL, scope.selectionKey, groups], ensure_ascii=False).encode()).hexdigest()
    authorized = filters(scope, revision)
    client = database()
    with lock_for(scope):
        if client.count(COLLECTION, count_filter=authorized, exact=True).count != len(groups):
            documents = ["title: Study material | text: " + " ".join(s["text"] for s in group) for group in groups]
            vectors = embed(documents)
            points = [qm.PointStruct(
                id=str(uuid5(NAMESPACE_URL, f"{scope.access}/{scope.sourceId}/{revision}/{i}")),
                vector=vector, payload={**scope.model_dump(), "revision": revision, "segments": group,
                                        "pageNumber": group[0].get("pageNumber"),
                                        "startTime": group[0]["startTime"], "endTime": group[-1]["endTime"]})
                for i, (vector, group) in enumerate(zip(vectors, groups, strict=True))]
            client.upsert(COLLECTION, points=points, wait=True)
            stale = filters(scope)
            stale.must.append(condition("selectionKey", scope.selectionKey))
            stale.must_not = [condition("revision", revision)]
            client.delete(COLLECTION, points_selector=stale, wait=True)

    return Reference(revision=revision, count=len(groups))


def retrieve(data: Search):
    if not data.reference and not data.segments:
        raise IndexMiss()
    ref = data.reference or index_source(data)
    client = database()
    authorized = filters(data.scope, ref.revision)
    if data.scope.selectionKey == "whole":
        authorized.must.append(condition("selectionKey", "whole"))
    if data.reference:
        if client.count(COLLECTION, count_filter=authorized, exact=True).count != ref.count:
            raise IndexMiss()
    previous = [m.content for m in data.history if m.role == "user"]
    query = data.question
    if previous and len(query.split()) < 10:
        query += " Previous question: " + previous[-1][:400]
    vector = embed(["task: question answering | query: " + query])[0]
    hits = client.query_points(
        COLLECTION, query=vector, query_filter=authorized, limit=5,
        score_threshold=float(os.getenv("RETRIEVAL_MIN_SCORE", "0.3")),
        with_payload=True).points
    return [Segment(**s) for hit in hits for s in hit.payload["segments"]]
