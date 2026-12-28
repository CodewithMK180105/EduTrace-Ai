"""Opt-in live Gemini check using synthetic material only."""
import asyncio
from dotenv import load_dotenv
from pathlib import Path

from workflows import Quiz, Written, Submission, run, grade


async def check():
    load_dotenv(Path(__file__).with_name(".env"))
    source = dict(segments=[dict(text="A queue uses FIFO. With A then B enqueued, A leaves first.",
                                 pageNumber=2, startTime=0, endTime=1)])
    mcq = await run(Quiz(**source, count=1))
    assert mcq["mcqs"][0]["evidence"]["pageNumber"] == 2
    print("Live MCQ generation passed")
    generated = await run(Written(**source, kinds=["short", "long", "scenario"], difficulty="medium", marks=5))
    responses = []
    for q in generated["written"]:
        assert q["evidence"]["pageNumber"] == 2
        responses.append(dict(question=q["question"], answer="FIFO", expectedAnswer=q["expectedAnswer"],
                              evidence=q["evidence"]["text"], rubric=q["rubric"]))
    print("Live short, long and scenario generation passed")
    result = await grade(Submission(responses=responses, language="English"))
    assert len(result.grades) == 3
    print("Live rubric grading passed")


if __name__ == "__main__":
    asyncio.run(check())
