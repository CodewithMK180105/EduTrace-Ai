"""Opt-in live check for generation latency and Gemini token usage on synthetic data."""
import asyncio
import logging
import sys
import os
from pathlib import Path
from time import perf_counter

from dotenv import load_dotenv

import agents
import supervisor
import workflows as w


async def check():
    load_dotenv(Path(__file__).with_name(".env"))
    if not os.getenv("GEMINI_API_KEY"):
        raise SystemExit("Gemini is not configured.")
    w.log.setLevel(logging.INFO)
    w.log.addHandler(logging.StreamHandler())
    started = perf_counter()
    plan = await supervisor.dispatch(supervisor.StudyRequest(
        question="Give me five hard SQL questions, grade my answers later and help me revise mistakes."))
    assert plan.count == 5 and plan.difficulty == "hard" and "revise" in plan.steps
    segments = [w.Segment(text=text, pageNumber=i+1, startTime=0, endTime=0) for i, text in enumerate([
        "INNER JOIN returns every matching pair. Duplicate join keys multiply rows.",
        "LEFT JOIN retains unmatched left rows with NULL right columns. An ON predicate filters matches.",
        "WHERE on a right column after a LEFT JOIN can exclude NULL-extended rows.",
        "COUNT(*) counts rows including NULL-extended rows. COUNT(column) excludes NULL values.",
        "GROUP BY forms groups after WHERE. HAVING filters groups after aggregation."])]
    result = await supervisor.dispatch(w.Quiz(segments=segments, count=plan.count, difficulty=plan.difficulty))
    assert len(result["mcqs"]) == 5
    missed = result["mcqs"][0]
    item = agents.ResultItem(topic=missed.get("topic") or "SQL", question=missed["question"],
                             evidence=missed["evidence"]["text"], maximum=1, score=0,
                             feedback="", provisional=False)
    review = await supervisor.dispatch(agents.Review(items=[item], language="English"))
    assert review["cards"][0]["index"] == 0
    print(f"Live planning, five hard MCQs and one targeted revision passed in {perf_counter()-started:.2f}s")


if __name__ == "__main__":
    if sys.argv[1:] != ["--live"]:
        raise SystemExit("Use --live to send synthetic fixtures to Gemini.")
    try:
        asyncio.run(check())
    except Exception as exc:
        raise SystemExit(f"Study check failed: {type(exc).__name__} status={getattr(exc, 'status', None)}") from None
