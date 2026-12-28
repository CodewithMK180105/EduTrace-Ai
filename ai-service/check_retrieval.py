"""Opt-in Gemini retrieval check with a synthetic 90-minute timeline."""
import os
from fastapi.testclient import TestClient

from main import app
import retrieval

if __name__ == "__main__":
    os.environ.pop("QDRANT_URL", None)
    os.environ["QDRANT_PATH"] = ":memory:"
    token = os.environ["AI_SERVICE_TOKEN"]
    rows = [{"startTime": i * 180, "endTime": i * 180 + 10,
             "text": f"Example {i}: process scheduling uses a round robin queue and a time quantum."}
            for i in range(30)]
    rows[24]["text"] = "The classroom library's secret book return code for this exercise is MANGO-47."
    body = {"scope": {"sourceId": "1"*24, "access": "user:" + "2"*24},
            "segments": rows, "question": "What is the library book return code?"}
    with TestClient(app, headers={"Authorization": "Bearer " + token}) as client:
        result = client.post("/ai/chat", json=body)
        assert result.status_code == 200, result.status_code
        assert result.json()["evidence"] == rows[24]
        assert "MANGO-47" in result.json()["text"]
        print("Retrieved the correct passage and citation at 01:12:00")
        body["question"] = "What is the surface temperature of Saturn?"
        result = client.post("/ai/chat", json=body)
        assert result.json() == {"text": retrieval.NO_EVIDENCE, "evidence": None}
        print("Unrelated question returned insufficient evidence")
    retrieval.database().close()
