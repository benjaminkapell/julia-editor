#!/bin/zsh
# The AI voice cleaner's own Python (tools/cleanvoice.py, Ben 2026-11-21: testimonial sound): DeepFilterNet 3 in
# .venv-audio, apart from the editor's .venv. The model (~10 MB) downloads on first use.
set -e
cd "$(dirname "$0")/.."
uv venv -q --python 3.11 .venv-audio
uv pip install -q --python .venv-audio/bin/python torch torchaudio deepfilternet soundfile librosa
.venv-audio/bin/python -I tools/cleanvoice.py --help >/dev/null 2>&1 || true
echo "voice cleaner ready"
