"""Reproducible retrieval-only microbenchmark. No external requests."""
import json
import os
from statistics import median
from time import perf_counter

import retrieval as r


def run():
    os.environ.pop("QDRANT_URL", None)
    os.environ["QDRANT_PATH"] = ":memory:"
    os.environ["RETRIEVAL_MIN_SCORE"] = "0.3"
    rows = [
        {"text": f"Example {i}. Round robin scheduling allocates a time slice to a process.",
         "startTime": i * 6, "endTime": i * 6 + 5} for i in range(900)
    ]
    rows[731]["text"] = "Deadlock can result from circular waiting."
    scope = {"sourceId": "a" * 24, "access": "user:" + "1" * 24}
    payload = {"scope": scope, "segments": rows, "question": "Explain deadlock.", "history": []}

    def embed(texts):
        return [[1., 0.] + [0.] * 766 if "deadlock" in t.lower() else
                [0., 1.] + [0.] * 766 for t in texts]

    r.embed = embed
    started = perf_counter()
    ref = r.index_source(r.IndexRequest(**payload))
    print(f"Initial fixture indexing: {(perf_counter()-started)*1000:.1f} ms, {ref.count} chunks")
    compact = {**payload, "reference": ref.model_dump()}
    del compact["segments"]
    for name, request in [("Full transcript", payload), ("Reference", compact)]:
        raw = json.dumps(request, separators=(",", ":")).encode()
        times = []
        for _ in range(31):
            started = perf_counter()
            hits = r.retrieve(r.Search.model_validate_json(raw))
            times.append((perf_counter() - started) * 1000)
            assert any(s.startTime == rows[731]["startTime"] for s in hits)
        times = sorted(times[1:])
        print(f"{name}: {len(raw)} bytes, median {median(times):.2f} ms, p95 {times[28]:.2f} ms")
    r.database().close()


if __name__ == "__main__":
    run()
