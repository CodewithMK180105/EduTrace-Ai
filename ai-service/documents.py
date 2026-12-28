"""Text-only PDF ingestion. Run parsing in a short-lived worker."""
import io
import json
from pathlib import Path
import re
import subprocess
import sys

from pypdf import PdfReader


def extract(raw):
    reader = PdfReader(io.BytesIO(raw))
    if reader.is_encrypted:
        raise ValueError("Unlock this PDF before uploading it.")
    count = len(reader.pages)
    if not 1 <= count <= 500:
        raise ValueError("Choose a PDF with 1 to 500 pages.")
    pages, headings = [], {}
    total = 0
    for number, page in enumerate(reader.pages, 1):
        text = (page.extract_text() or "").replace("\x00", "").strip()
        total += len(text)
        if total > 500000:
            raise ValueError("This PDF exceeds 500,000 characters. Upload a smaller section.")
        pages.append(text)
        for line in text.splitlines()[:5]:
            if re.match(r"^(chapter|unit|part|module|section)\s+[\w.-]+", line.strip(), re.I):
                headings[number] = line.strip()[:100]
                break
    if not total:
        raise ValueError("No selectable text found. Scanned PDFs need OCR before upload.")
    for item in reader.outline:
        if isinstance(item, list):
            continue
        page = reader.get_destination_page_number(item)
        if page is not None and 0 <= page < count:
            headings[page + 1] = str(item.title)[:100]
    starts = sorted(headings)
    chapters = [{"title": headings[n], "start": n, "end": end - 1}
                for n, end in zip(starts, starts[1:] + [count + 1])]
    return {"pages": pages, "chapters": chapters}


def read_pdf(raw):
    if not raw.startswith(b"%PDF-") or len(raw) > 8 * 1024 * 1024:
        raise ValueError("Choose a valid PDF up to 8 MB.")
    try:
        worker = subprocess.run([sys.executable, "-I", str(Path(__file__).resolve())],
                                input=raw, capture_output=True, timeout=30)
        result = json.loads(worker.stdout)
    except (subprocess.TimeoutExpired, json.JSONDecodeError):
        raise ValueError("Unable to process this PDF. Try a smaller file.") from None
    if "error" in result:
        raise ValueError(result["error"])
    return result


if __name__ == "__main__":
    try:
        result = extract(sys.stdin.buffer.read())
    except ValueError as exc:
        result = {"error": str(exc) if str(exc).startswith(("Unlock", "Choose", "This PDF", "No selectable"))
                  else "Invalid PDF document."}
    except Exception:
        result = {"error": "Unable to read this PDF. Check that it is valid and unlocked."}
    print(json.dumps(result))
