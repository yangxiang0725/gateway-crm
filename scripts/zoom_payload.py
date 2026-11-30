#!/usr/bin/env python3
"""Build a Gateway CRM ingest payload from Zoom connector output.

Usage:
  python3 -I scripts/zoom_payload.py ASSETS.json SEARCH_RECORD.json > payload.json

ASSETS.json        the result of the Zoom connector's get_meeting_assets for one meeting
SEARCH_RECORD.json that meeting's record from the Zoom connector's search results
                   (gives topic, times, host and attendee list)

Nothing is summarised or cut: summary, notes and the full transcript are passed through.
"""
import json
import re
import sys

# Zoom leaves display_name empty and starts each line with "Speaker Name: ".
SPEAKER_PREFIX = re.compile(r"^\s*([^\W\d_][^:\n]{0,59}?):\s+(.*)$", re.S)


def split_speakers(items, attendee_names):
    """Return [(speaker, text)] taking the speaker from display_name or a 'Name: ' prefix.

    A prefix counts as a speaker only if it is an attendee's name or starts at
    least two lines, so ordinary sentences containing a colon are left alone.
    """
    matches = [SPEAKER_PREFIX.match(t.get("text") or "") for t in items]
    counts = {}
    for m in matches:
        if m:
            k = m.group(1).strip()
            counts[k] = counts.get(k, 0) + 1
    known = {n.lower() for n in attendee_names}
    speakers = {k for k, c in counts.items() if c >= 2 or k.lower() in known}
    out = []
    for t, m in zip(items, matches):
        if t.get("display_name"):
            out.append((t["display_name"], t.get("text")))
        elif m and m.group(1).strip() in speakers:
            out.append((m.group(1).strip(), m.group(2)))
        else:
            out.append((None, t.get("text")))
    return out


def load(path):
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    # Some tool outputs wrap the JSON in a list of content blocks.
    if isinstance(data, list) and data and isinstance(data[0], dict) and "text" in data[0]:
        data = json.loads(data[0]["text"])
    return data


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    assets = load(sys.argv[1])
    rec = load(sys.argv[2])

    summary = assets.get("meeting_summary") or {}
    notes = assets.get("my_notes") or {}
    tr = notes.get("transcript") or {}
    items = tr.get("transcript_items") or []

    attendees = []
    for a in rec.get("attendee_list") or rec.get("attendees") or []:
        name = (a.get("user_name") or a.get("display_name") or "").strip()
        if name and name not in [x["name"] for x in attendees]:
            attendees.append({"name": name})

    meeting = {
        "source": "zoom",
        "external_id": rec.get("meeting_uuid") or assets.get("meeting_uuid"),
        "title": rec.get("topic") or assets.get("topic"),
        "started_at": rec.get("meeting_start_time") or assets.get("start_time"),
        "ended_at": rec.get("meeting_end_time") or assets.get("end_time"),
        "host": rec.get("host_name"),
        "attendees": attendees,
        "ai_summary": summary.get("summary_markdown") or summary.get("summary_plain_text") or None,
        "notes": notes.get("content_markdown") or None,
        "transcript": [
            {"start": t.get("start"), "end": t.get("end"), "speaker": speaker, "text": text}
            for t, (speaker, text) in zip(items, split_speakers(items, [a["name"] for a in attendees]))
            if (text or "").strip()
        ],
        "links": {
            k: v
            for k, v in {
                "meeting_url": assets.get("deep_url"),
                "summary_url": summary.get("summary_doc_url"),
                "notes_url": notes.get("file_link"),
            }.items()
            if v
        },
        "language": tr.get("primary_language"),
    }
    if not meeting["external_id"]:
        sys.exit("No meeting UUID found")
    if not (meeting["ai_summary"] or meeting["notes"] or meeting["transcript"]):
        sys.exit("This meeting has no summary, notes or transcript")

    json.dump({"action": "ingest", "process": True, "meeting": meeting}, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()
