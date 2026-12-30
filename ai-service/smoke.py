"""Start a loopback-only test service and exercise it through the Express AI client."""
import argparse
import asyncio
import os
from pathlib import Path
import secrets
import socket
import re
import json
import subprocess
import sys

import uvicorn

import workflows
import supervisor
import agents
import retrieval
from main import app


async def fixture(schema, messages):
    if schema is supervisor.Plan:
        return schema(steps=["assess", "evaluate", "revise"], count=1, difficulty="hard")
    if schema is agents.Cards:
        return schema(cards=[dict(index=0, explanation="FIFO removes the oldest entry.",
                                  practice="Which entry leaves first after A then B?")])
    if schema is agents.NextActivity:
        return schema(index=0, activity="practice", reason="Review queue order.",
                      instruction="Trace three arrivals.")
    if schema is workflows.Summary:
        return schema(text="A queue follows FIFO.", source=0,
                      topics=[dict(topic="Order", description="Queues process arrivals in order.",
                                   points=["Remove the oldest first."], source=0)],
                      terms=[dict(term="FIFO", definition="First in, first out.")],
                      takeaways=["Trace items in arrival order."])
    if schema is workflows.Prompts:
        prior = json.loads(messages[1][1]).get("prior_turns", [])
        question = f"Trace queue removal after adding {len(prior)+1} entries." if prior else "How does a queue remove entries?"
        return schema(written=[dict(kind="short", question=question,
            expectedAnswer="FIFO removes the oldest first.", topic="Queues", source=0,
            rubric=[dict(description="Names FIFO", marks=2), dict(description="Explains order", marks=3)])])
    if schema is workflows.Grades:
        return schema(grades=[dict(index=0, uncertain=True, revision="Explain arrival order.",
            criteria=[dict(index=0, score=2, feedback="Names FIFO"),
                      dict(index=1, score=0.5, feedback="Order is incomplete")])])
    if schema is workflows.Questions:
        if json.loads(messages[1][1]).get("focus"):
            return schema(mcqs=[dict(question="A enters before B. Who leaves a FIFO queue first?",
                options=["A", "B", "Both", "Neither"], correctAnswer="A",
                explanation="A arrived first.", source=0, topic="Queues")])
        if re.search(r"Write exactly 5 distinct hard MCQs", messages[0][1]):
            return schema(mcqs=[dict(question=f"After enqueueing {n}, {n+1}, {n+2} and removing once, which is next?",
                options=[str(n+1), str(n), str(n+2), "Empty"], correctAnswer="A",
                explanation="FIFO removes the first arrival first.", source=0, topic="Queues")
                for n in range(5)])
        return schema(mcqs=[{
            "question": "Which policy removes the oldest entry first?",
            "options": ["FIFO", "LIFO", "Random", "LFU"], "correctAnswer": "A",
            "explanation": "FIFO removes the first arrival first.", "source": 0
        }])
    return schema(text="A queue follows FIFO.", source=0)


async def smoke(live, documents=False, atlas=False, assessment=False):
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
            if assessment:
                env["ASSESSMENT_ONLY"] = "1"
            if not live:
                env["ASSESSMENT_FIXTURE"] = "1"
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
    parser.add_argument("--assessment", action="store_true", help="Only run document assessment checks")
    args = parser.parse_args()
    asyncio.run(smoke(args.live, args.documents or args.assessment, args.atlas, args.assessment))
