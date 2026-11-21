"""guard.py [--mem-gb 6] [--time 300] [--max-load 6] -- <command...> — run a heavy step without risking Ben's Mac.

Ben, 2026-11-21: a voice-model run (Resemble Enhance on the GPU, disk nearly full, other sessions busy) froze the whole
Mac (kernel panic "AP watchdog expired"). "just make sure it does not crash again". Every model run in Julia Editor goes
through this:
- before: waits (up to 10 min) until the Mac is calm (load average under --max-load, at least 30 % memory free) and
  refuses to start with under 20 GB free disk (macOS needs room to swap)
- during: lowest priority (nice 19), at most 4 CPU threads, no GPU (PYTORCH_ENABLE_MPS_FALLBACK + the scripts use cpu),
  and the whole process tree is killed when it uses more than --mem-gb of memory, the Mac's free memory drops under
  15 %, or it runs longer than --time seconds
Exit code: the command's own, or 90 (Mac not calm / disk), 91 (memory), 92 (time).
"""
import os
import re
import shutil
import signal
import subprocess
import sys
import time

MIN_DISK_GB, MIN_FREE_START, MIN_FREE_RUN = 20, 30, 15


def free_pct():
    out = subprocess.run(["memory_pressure", "-Q"], capture_output=True, text=True).stdout
    m = re.search(r"(\d+)%", out)
    return int(m.group(1)) if m else 100


def tree_rss_gb(root):
    out = subprocess.run(["ps", "-Ao", "pid=,ppid=,rss="], capture_output=True, text=True).stdout
    kids, rss = {}, {}
    for line in out.splitlines():
        pid, ppid, r = map(int, line.split())
        kids.setdefault(ppid, []).append(pid)
        rss[pid] = r
    total, todo = 0, [root]
    while todo:
        p = todo.pop()
        total += rss.get(p, 0)
        todo += kids.get(p, [])
    return total / 1024 / 1024


def main():
    a = sys.argv[1:]
    opt = {"--mem-gb": 6.0, "--time": 300.0, "--max-load": 6.0}
    while a and a[0] != "--":
        opt[a[0]] = float(a[1])
        a = a[2:]
    cmd = a[1:]
    if shutil.disk_usage(os.path.expanduser("~")).free / 1e9 < MIN_DISK_GB:
        print(f"guard: under {MIN_DISK_GB} GB free disk, not starting", file=sys.stderr)
        sys.exit(90)
    t0 = time.time()
    while os.getloadavg()[0] > opt["--max-load"] or free_pct() < MIN_FREE_START:
        if time.time() - t0 > 600:
            print("guard: the Mac stayed busy for 10 minutes, not starting", file=sys.stderr)
            sys.exit(90)
        time.sleep(5)
    env = {**os.environ, "OMP_NUM_THREADS": "4", "MKL_NUM_THREADS": "4", "VECLIB_MAXIMUM_THREADS": "4",
           "TORCH_NUM_THREADS": "4", "PYTORCH_MPS_HIGH_WATERMARK_RATIO": "0.3"}
    p = subprocess.Popen(["nice", "-n", "19", *cmd], env=env, start_new_session=True)
    start, peak, code = time.time(), 0.0, None
    while code is None:
        time.sleep(0.5)
        code = p.poll()
        if code is not None:
            break
        gb = tree_rss_gb(p.pid)
        peak = max(peak, gb)
        why = (91, f"used {gb:.1f} GB memory") if gb > opt["--mem-gb"] else \
              (91, "the Mac's free memory dropped under 15 %") if free_pct() < MIN_FREE_RUN else \
              (92, f"ran longer than {opt['--time']:.0f} s") if time.time() - start > opt["--time"] else None
        if why:
            os.killpg(p.pid, signal.SIGKILL)
            print(f"guard: stopped, {why[1]}", file=sys.stderr)
            sys.exit(why[0])
    print(f"guard: done in {time.time() - start:.1f} s, peak {peak:.1f} GB", file=sys.stderr)
    sys.exit(code)


if __name__ == "__main__":
    main()
