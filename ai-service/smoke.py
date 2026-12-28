"""Start a loopback-only test service and exercise it through the Express AI client."""
import argparse
import asyncio
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys

import uvicorn

import workflows
import retrieval
from main import app


async def fixture(schema, messages):
    if schema is workflows.Questions:
        return schema(mcqs=[{
            "question": "Which policy removes the oldest entry first?",
            "options": ["FIFO", "LIFO", "Random", "LFU"], "correctAnswer": "A",
            "explanation": "FIFO removes the first arrival first.", "source": 0
        }])
    return schema(text="A queue follows FIFO.", source=0)


async def smoke(live, documents=False, atlas=False):
    root = Path(__file__).resolve().parent.parent
    os.environ.pop("QDRANT_URL", None)
    os.environ["QDRANT_PATH"] = ":memory:"
    if not live:
        retrieval.embed = lambda texts: [[1.0] + [0.0] * (retrieval.DIMENSIONS - 1) for _ in texts]
        class FixtureStream:
            def with_structured_output(self, *args, **kwargs):
                return self

            async def astream(self, messages):
                yield {"source": 0, "text": "A queue"}
                yield {"source": 0, "text": "A queue follows FIFO."}

        workflows.chat_model = FixtureStream
        workflows.generate = fixture
        os.environ["AI_SERVICE_TOKEN"] = secrets.token_urlsafe(32)
    elif not os.getenv("GEMINI_API_KEY") or not os.getenv("AI_SERVICE_TOKEN"):
        sys.exit("Set GEMINI_API_KEY and AI_SERVICE_TOKEN in ai-service/.env before testing live.")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(app, log_level="warning"))
        task = asyncio.create_task(server.serve(sockets=[sock]))
        try:
            while not server.started:
                if task.done():
                    await task
                    raise RuntimeError("Service failed to start")
                await asyncio.sleep(0.05)
            env = {**os.environ, "AI_SERVICE_URL": f"http://127.0.0.1:{port}"}
            env.pop("GEMINI_API_KEY", None)
            env["EDUTRACE_FILE_STORAGE"] = "local"
            env["EDUTRACE_REDIS_URL"] = os.getenv("EDUTRACE_TEST_REDIS_URL", "")
            command = ["node", "scripts/checkSources.js", "--documents"] if documents else ["node", "scripts/smokeAI.js"]
            if atlas:
                command = ["node", "scripts/checkAtlas.js"]
            await asyncio.to_thread(subprocess.run, command,
                                    cwd=root / "backend", env=env, check=True)
        finally:
            server.should_exit = True
            await task


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true")
    parser.add_argument("--documents", action="store_true")
    parser.add_argument("--atlas", action="store_true", help="Test temporary accounts and documents against Atlas")
    args = parser.parse_args()
    asyncio.run(smoke(args.live, args.documents, args.atlas))
