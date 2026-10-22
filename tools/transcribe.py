"""transcribe.py <audio> <out.json> [hint] — local Whisper (MLX) with word timestamps.
The hint (show, host, guest) helps Whisper spell names."""
import json
import sys

import mlx_whisper

MODEL = "mlx-community/whisper-large-v3-turbo"


# fillers in the prompt make Whisper write them down ("äh", "ähm") with their own times, instead of leaving them out and
# stretching the word next to them over them; the pause cut can then take them out (Ben, 2026-10-22: too many "ähm"s)
VERBATIM = "Ähm, also, äh, ich meine, ähm, ja. Äh, hm."


def main(src, dst, hint=None):
    # verbose=False shows Whisper's progress bar on stderr (frames done / total): the app reads it for its progress bar
    r = mlx_whisper.transcribe(src, path_or_hf_repo=MODEL, word_timestamps=True, condition_on_previous_text=False,
                               initial_prompt=f"{hint} {VERBATIM}" if hint else VERBATIM, verbose=False)
    words = []
    for seg in r.get("segments", []):
        for w in seg.get("words", []):
            text = w["word"].strip()
            if text:
                words.append({"w": text, "s": round(w["start"], 3), "e": round(w["end"], 3)})
    segments = [{"s": round(s["start"], 3), "e": round(s["end"], 3), "text": s["text"].strip()} for s in r.get("segments", [])]
    with open(dst, "w") as f:
        json.dump({"language": r.get("language"), "text": r.get("text", "").strip(), "segments": segments, "words": words}, f, ensure_ascii=False)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
