#!/bin/zsh
# The voice enhancer's own Python (tools/enhance.py, Ben 2026-11-05): Resemble Enhance in .venv-enhance, apart from the
# editor's .venv (it wants older packages). deepspeed doesn't install on a Mac and is only imported for training: a stub.
set -e
cd "$(dirname "$0")/.."
uv venv -q --python 3.11 .venv-enhance
uv pip install -q --python .venv-enhance/bin/python --no-deps resemble-enhance
uv pip install -q --python .venv-enhance/bin/python torch torchaudio librosa omegaconf "numpy<2" scipy soundfile resampy tqdm rich tabulate pandas matplotlib celluloid ptflops
SP=$(.venv-enhance/bin/python -c "import site; print(site.getsitepackages()[0])")
mkdir -p "$SP/deepspeed/runtime"
printf 'class DeepSpeedConfig:\n    def __init__(self, *a, **k): pass\ndef init_distributed(*a, **k): pass\n' > "$SP/deepspeed/__init__.py"
printf 'def get_accelerator():\n    raise RuntimeError("deepspeed stub")\n' > "$SP/deepspeed/accelerator.py"
: > "$SP/deepspeed/runtime/__init__.py"
printf 'class DeepSpeedEngine:\n    pass\n' > "$SP/deepspeed/runtime/engine.py"
printf 'def clip_grad_norm_(*a, **k): raise RuntimeError("deepspeed stub")\n' > "$SP/deepspeed/runtime/utils.py"
.venv-enhance/bin/python -c "from resemble_enhance.enhancer.inference import enhance; print('voice enhancer ready')"
