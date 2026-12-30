import os
import logging
import json
from fastapi.responses import StreamingResponse
from agents import Review, Coaching
from supervisor import StudyRequest, dispatch, stream_chat
from workflows import provider_status, trace_id
from asyncio import to_thread
from retrieval import IndexRequest, IndexMiss, index_source, Search, Scope, NO_EVIDENCE, retrieve, remove
import secrets
from pathlib import Path

from dotenv import load_dotenv

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from documents import read_pdf

from workflows import Written, Submission, Chat, InvalidOutput, Quiz, Transcript, Unavailable, normalize


load_dotenv(Path(__file__).with_name(".env"))


def authenticate(authorization: str = Header(default="")):
    token = os.getenv("AI_SERVICE_TOKEN")
    if not token or not secrets.compare_digest(authorization.encode(), f"Bearer {token}".encode()):
        raise HTTPException(401, "Invalid service credentials")


async def study_trace(x_study_trace: str = Header(default="")):
    from uuid import UUID
    try:
        value = str(UUID(x_study_trace))
    except ValueError:
        value = "-"
    token = trace_id.set(value)
    try:
        yield
    finally:
        trace_id.reset(token)


app = FastAPI(dependencies=[Depends(authenticate), Depends(study_trace)], docs_url=None, redoc_url=None, openapi_url=None)


@app.get("/ai/health")
def health():
    return {"ok": True, "providerConfigured": bool(os.getenv("GEMINI_API_KEY"))}


@app.post("/ai/transcript/process")
def process(data: Transcript):
    return normalize(data)


@app.post("/ai/pdf/extract")
async def extract_pdf(request: Request):
    raw = bytearray()
    async for chunk in request.stream():
        raw.extend(chunk)
        if len(raw) > 8 * 1024 * 1024:
            raise HTTPException(413, "PDF exceeds 8 MB.")
    try:
        return await to_thread(read_pdf, bytes(raw))
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None


async def respond(data: Transcript | Submission | StudyRequest | Review):
    if isinstance(data, Transcript) and sum(len(s.text) for s in data.segments) > 500_000:
        raise HTTPException(413, "Transcript exceeds processing limit")
    try:
        return await dispatch(data)
    except InvalidOutput:
        raise HTTPException(502, "Invalid model response") from None
    except TimeoutError:
        raise HTTPException(504, "Model timed out") from None
    except Unavailable as exc:
        raise HTTPException(exc.status, "Model unavailable") from None


@app.post("/ai/supervisor/plan")
async def plan(data: StudyRequest):
    return await respond(data)


@app.post("/ai/summary/generate")
async def summary(data: Transcript):
    return await respond(data)


@app.post("/ai/sources/index")
def prepare_source(data: IndexRequest):
    try:
        return index_source(data)
    except Exception as exc:
        logging.getLogger("uvicorn.error").warning("Index failed: %s status=%s", type(exc).__name__, provider_status(exc))
        raise HTTPException(503, "Index unavailable", headers={"X-Retrieval-Failed": "1"}) from None


@app.post("/ai/chat")
async def chat(data: Search, stream: bool = False):
    try:
        segments = await to_thread(retrieve, data)
    except IndexMiss:
        raise HTTPException(409, "Source needs indexing") from None
    except Exception as exc:
        logging.getLogger("uvicorn.error").warning("Retrieval failed: %s status=%s", type(exc).__name__, provider_status(exc))
        raise HTTPException(503, "Lecture retrieval unavailable", headers={"X-Retrieval-Failed": "1"}) from None
    return await answer_from_segments(data, segments, stream)


@app.post("/ai/chat/passages")
async def chat_passages(data: Chat, stream: bool = False):
    # Express selects these passages from the authorized material on retrieval failure.
    if sum(len(s.text) for s in data.segments) > 32000:
        raise HTTPException(413, "Passages exceed processing limit")
    return await answer_from_segments(data, data.segments, stream)


async def answer_from_segments(data, segments, stream):
    context = Chat(segments=segments, question=data.question, history=data.history, language=data.language) if segments else None
    if stream:
        async def events():
            try:
                if context:
                    async for event in stream_chat(context):
                        if "result" in event and event["result"]["evidence"] is None:
                            break
                        yield json.dumps(event) + "\n"
                        if "result" in event:
                            return
                yield json.dumps({"result": {"text": NO_EVIDENCE, "evidence": None}}) + "\n"
            except Unavailable as exc:
                yield json.dumps({"error": "Model unavailable", "status": exc.status}) + "\n"
            except Exception as exc:
                logging.getLogger("uvicorn.error").warning("Chat stream failed: %s", type(exc).__name__)
                yield '{"error":"Generation interrupted"}\n'
        return StreamingResponse(events(), media_type="application/x-ndjson")
    if context:
        answer = await respond(context)
        if answer["evidence"] is not None:
            return answer
    return {"text": NO_EVIDENCE, "evidence": None}


@app.post("/ai/sources/remove")
def remove_source(scope: Scope):
    remove(scope)
    return {"ok": True}


@app.post("/ai/quiz/generate")
async def quiz(data: Quiz):
    return await respond(data)


@app.post("/ai/quiz/written")
async def written(data: Written):
    return await respond(data)


@app.post("/ai/quiz/grade")
async def evaluate(data: Submission):
    return await respond(data)


@app.post("/ai/agents/revise")
async def revise(data: Review):
    return await respond(data)


@app.post("/ai/agents/recommend")
async def recommend(data: Coaching):
    return await respond(data)
