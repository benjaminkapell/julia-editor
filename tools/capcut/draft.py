"""Writes a CapCut 9.4 desktop draft (an editable CapCut project) from a simple spec.

    python3 tools/capcut/draft.py spec.json --name "Clip 2026-10-21" [--install] [--out DIR]

Spec (times in seconds; CapCut stores microseconds):
{ "canvas": {"w": 1080, "h": 1920, "fps": 30},
  "video":    [{"path": abs, "source_start": s, "duration": s, "start": s}],        main track; several items = cuts
  "zooms":    [{"video_index": i, "keyframes": [{"t": s, "scale": 1.0, "x": 0, "y": 0}]}],   t = timeline time
  "texts":    [{"text": "...", "start": s, "duration": s, "y": -0.35, "size": 12, "color": "#FFFFFF", "bold": true}],
  "overlays": [{"path": abs .mov/.png, "start": s, "duration": s, "track": optional name}],  each on its own track above the video
                                                                                    (overlays with the same "track" name share one)
  "audio": [] }
x/y use CapCut's own units: 0 = centre, ±1 = half the canvas (y up is positive).

Every object is cloned from template.json (real 9.4 objects, see extract_template.py), so the key sets match
what CapCut itself writes. The draft is built in ~/Movies/BTA Editor/drafts/<name>/ (CapCut is sandboxed and
reads media under ~/Movies). --install copies it into CapCut's projects folder and adds it to
root_meta_info.json; it refuses while CapCut is running, because CapCut rewrites that file on quit.
"""
import argparse
import copy
import json
import shutil
import subprocess
import sys
import time
import uuid
from pathlib import Path

TEMPLATE = json.loads(Path(__file__).with_name("template.json").read_text())
PROJECTS = Path.home() / "Movies/CapCut/User Data/Projects/com.lveditor.draft"
BUILD = Path.home() / "Movies/BTA Editor/drafts"
US = 1_000_000
FONT_BOLD = "/Applications/CapCut.app/Contents/Resources/Font/SystemFont/CapCutSansText-Bold.otf"
FONT_REGULAR = "/Applications/CapCut.app/Contents/Resources/Font/SystemFont/CapCutSansText-Regular.otf"
PHOTO_DURATION = 10_800_000_000  # what CapCut stores for still images (3 h)


def uid() -> str:
    return str(uuid.uuid4()).upper()


def us(seconds: float) -> int:
    return int(round(seconds * US))


def probe(path: str) -> dict:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height",
                          "-of", "json", path], capture_output=True, text=True, check=True).stdout
    info = json.loads(out)
    video = next((s for s in info["streams"] if s.get("codec_type") == "video"), {})
    return {"duration": float(info["format"].get("duration") or 0), "width": video.get("width", 0), "height": video.get("height", 0),
            "has_audio": any(s.get("codec_type") == "audio" for s in info["streams"])}


def capcut_running() -> bool:
    return subprocess.run(["pgrep", "-f", "CapCut.app/Contents/MacOS/CapCut"], capture_output=True).returncode == 0


def rgb(hex_color: str) -> list:
    h = hex_color.lstrip("#")
    return [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]


class Draft:
    def __init__(self, spec: dict, name: str):
        self.spec, self.name = spec, name
        self.info = copy.deepcopy(TEMPLATE["draft_info"])
        canvas = spec.get("canvas", {})
        self.info.update(id=uid(), name="", fps=float(canvas.get("fps", 30)))
        self.info["canvas_config"].update(width=canvas.get("w", 1080), height=canvas.get("h", 1920), ratio="original")
        self.mats = self.info["materials"]
        self.media = []  # entries for draft_meta_info (CapCut's media panel)
        self.end = 0

    # ---- materials ----
    def add_refs(self) -> list:
        """The per-segment helper materials a real video segment points at (speed, canvas, …)."""
        ids = []
        for kind, obj in TEMPLATE["refs"].items():
            m = copy.deepcopy(obj)
            m["id"] = uid()
            self.mats[kind].append(m)
            ids.append(m["id"])
        return ids

    def media_material(self, path: str) -> dict:
        info = probe(path)
        is_photo = Path(path).suffix.lower() in (".png", ".jpg", ".jpeg", ".webp")
        m = copy.deepcopy(TEMPLATE["photo_material" if is_photo else "video_material"])
        m.update(id=uid(), path=path, type="photo" if is_photo else "video", width=info["width"], height=info["height"],
                 has_audio=info["has_audio"] and not is_photo, duration=PHOTO_DURATION if is_photo else us(info["duration"]),
                 material_name=Path(path).name)
        self.mats["videos"].append(m)
        if not any(e["file_Path"] == path for e in self.media):
            e = copy.deepcopy(TEMPLATE["meta_media_entry"])
            now = int(time.time())
            e.update(id=str(uuid.uuid4()), file_Path=path, extra_info=Path(path).name, width=info["width"], height=info["height"],
                     duration=m["duration"], metetype="photo" if is_photo else "video", create_time=now, import_time=now,
                     import_time_ms=int(time.time() * US), roughcut_time_range={"start": 0, "duration": m["duration"]})
            self.media.append(e)
        return m

    def track(self, kind: str, template_key: str) -> dict:
        t = copy.deepcopy(TEMPLATE[template_key])
        t.update(id=uid(), segments=[])
        t["type"] = kind
        self.info["tracks"].append(t)
        return t

    def segment(self, material_id: str, refs: list, start: float, duration: float, source_start: float | None, render_index: int, track_index: int) -> dict:
        s = copy.deepcopy(TEMPLATE["video_segment"])
        s.update(id=uid(), material_id=material_id, extra_material_refs=refs, render_index=render_index, track_render_index=track_index,
                 target_timerange={"start": us(start), "duration": us(duration)},
                 source_timerange={"start": us(source_start or 0), "duration": us(duration)}, common_keyframes=[], keyframe_refs=[])
        s["clip"] = {"scale": {"x": 1.0, "y": 1.0}, "rotation": 0.0, "transform": {"x": 0.0, "y": 0.0},
                     "flip": {"vertical": False, "horizontal": False}, "alpha": 1.0}
        self.end = max(self.end, us(start + duration))
        return s

    # ---- tracks ----
    def build_video(self) -> list:
        main = self.track("video", "track")
        segs = []
        for item in self.spec["video"]:
            m = self.media_material(item["path"])
            s = self.segment(m["id"], self.add_refs(), item["start"], item["duration"], item.get("source_start", 0), 0, 0)
            main["segments"].append(s)
            segs.append((s, item))
        return segs

    def build_zooms(self, segs: list) -> None:
        for z in self.spec.get("zooms", []):
            s, item = segs[z["video_index"]]
            kfs = sorted(z["keyframes"], key=lambda k: k["t"])
            groups = {}
            for prop, field in (("KFTypePositionX", "x"), ("KFTypePositionY", "y"), ("KFTypeScaleX", "scale"), ("KFTypeRotation", None)):
                g = copy.deepcopy(TEMPLATE["keyframe_group"])
                g.update(id=uid(), property_type=prop, material_id="", keyframe_list=[])
                for i, k in enumerate(kfs):
                    kf = copy.deepcopy(TEMPLATE["keyframe"])
                    # keyframe times are media (source) time, like CapCut writes them
                    offset = us(item.get("source_start", 0) + (k["t"] - item["start"]))
                    gap = us(kfs[i + 1]["t"] - k["t"]) if i + 1 < len(kfs) else 0
                    value = 0.0 if field is None else float(k.get(field, 1.0 if field == "scale" else 0.0))
                    kf.update(id=uid(), curveType="FreeCurveInOut", time_offset=offset, values=[value], graphID="", string_value="",
                              left_control={"x": 0.0, "y": 0.0}, right_control={"x": round(gap * 0.4, 1), "y": 0.0})
                    g["keyframe_list"].append(kf)
                groups[prop] = g
                s["common_keyframes"].append(g)
            last = kfs[-1]
            s["clip"]["scale"] = {"x": float(last.get("scale", 1.0)), "y": float(last.get("scale", 1.0))}
            s["clip"]["transform"] = {"x": float(last.get("x", 0.0)), "y": float(last.get("y", 0.0))}

    def build_overlays(self) -> None:
        shared = {}  # overlays with the same "track" name share one track (e.g. the logo, split around full-screen graphics)
        for n, o in enumerate(self.spec.get("overlays", [])):
            if o.get("track") and o["track"] in shared:
                t, idx = shared[o["track"]]
            else:
                t = self.track("video", "overlay_track")
                idx = len(self.info["tracks"]) - 1
                if o.get("track"):
                    shared[o["track"]] = (t, idx)
            m = self.media_material(o["path"])
            src = 0 if m["type"] == "photo" else o.get("source_start", 0)
            s = self.segment(m["id"], self.add_refs(), o["start"], o["duration"], src, n + 1, idx)
            t["segments"].append(s)

    def build_texts(self) -> None:
        texts = self.spec.get("texts", [])
        if not texts:
            return
        t = self.track("text", "text_track")
        idx = len(self.info["tracks"]) - 1
        for item in texts:
            text, size, color = item["text"], float(item.get("size", 12)), item.get("color", "#FFFFFF")
            font = FONT_BOLD if item.get("bold", True) else FONT_REGULAR
            n16 = len(text.encode("utf-16-le")) // 2  # CapCut ranges count UTF-16 units
            style = {"fill": {"content": {"solid": {"color": rgb(color)}, "render_type": "solid"}}, "range": [0, n16], "size": size,
                     "font": {"path": font, "id": ""}}
            if item.get("stroke", True):
                style["strokes"] = [{"width": 0.08, "mode": 0, "content": {"solid": {"color": [0, 0, 0]}, "render_type": "solid"}}]
            m = copy.deepcopy(TEMPLATE["text_material"])
            m.update(id=uid(), type="text", content=json.dumps({"styles": [style], "text": text}, ensure_ascii=False), base_content="",
                     text_color=color, font_size=size, font_path=font, border_color="#000000", border_width=0.08 if item.get("stroke", True) else 0.0)
            self.mats["texts"].append(m)
            anim = copy.deepcopy(TEMPLATE["text_animation"])
            anim["id"] = uid()
            self.mats["material_animations"].append(anim)
            s = copy.deepcopy(TEMPLATE["text_segment"])
            s.update(id=uid(), material_id=m["id"], extra_material_refs=[anim["id"]], render_index=14000,
                     track_render_index=idx, source_timerange=None, common_keyframes=[], keyframe_refs=[],
                     target_timerange={"start": us(item["start"]), "duration": us(item["duration"])})
            s["clip"] = {"scale": {"x": 1.0, "y": 1.0}, "rotation": 0.0, "transform": {"x": float(item.get("x", 0.0)), "y": float(item.get("y", -0.35))},
                         "flip": {"vertical": False, "horizontal": False}, "alpha": 1.0}
            t["segments"].append(s)
            self.end = max(self.end, us(item["start"] + item["duration"]))

    def build(self) -> dict:
        segs = self.build_video()
        self.build_zooms(segs)
        self.build_overlays()
        self.build_texts()
        self.info["duration"] = self.end
        return self.info

    # ---- files ----
    def write(self, folder: Path) -> Path:
        info = self.build()
        if folder.exists():
            shutil.rmtree(folder)
        tl = folder / "Timelines" / info["id"]
        (tl / "common_attachment").mkdir(parents=True)
        (folder / "common_attachment").mkdir(parents=True)
        now = int(time.time() * US)
        body = json.dumps(info, ensure_ascii=False)
        for p in (folder / "draft_info.json", folder / "template-2.tmp", tl / "draft_info.json", tl / "template-2.tmp"):
            p.write_text(body)
        (tl / "template.tmp").write_text(json.dumps(TEMPLATE["timeline_template"], ensure_ascii=False))
        for p in (folder / "attachment_pc_common.json", tl / "attachment_pc_common.json"):
            p.write_text(json.dumps(TEMPLATE["attachment_pc_common"]))
        for base in (folder, tl):
            (base / "common_attachment/attachment_pc_timeline.json").write_text(json.dumps(TEMPLATE["attachment_pc_timeline"]))
        (folder / "draft_agency_config.json").write_text(json.dumps(TEMPLATE["draft_agency_config"]))
        (folder / "Timelines/project.json").write_text(json.dumps({
            "config": {"color_space": -1, "hdr_vivid": False, "mixed_track_mode_on": False, "render_index_track_mode_on": False, "use_float_render": False},
            "create_time": now, "id": uid(), "main_timeline_id": info["id"],
            "timelines": [{"create_time": now, "id": info["id"], "is_marked_delete": False, "name": "Timeline 01", "update_time": now}],
            "update_time": now, "version": 0}))
        (folder / "timeline_layout.json").write_text(json.dumps({"dockItems": [{"dockIndex": 0, "ratio": 1, "timelineIds": [info["id"]],
                                                                               "timelineNames": ["Timeline 01"]}], "layoutOrientation": 1}))
        (folder / "draft_settings").write_text(f"[General]\ndraft_create_time={now // US}\ndraft_last_edit_time={now // US}\nreal_edit_keys=1\nreal_edit_seconds=0\n")
        meta = copy.deepcopy(TEMPLATE["draft_meta_info"])
        for entry in meta["draft_materials"]:
            if entry["type"] == 0:
                entry["value"] = self.media
        meta.update(draft_id=uid(), draft_name=self.name, draft_fold_path=str(PROJECTS / self.name), draft_root_path=str(PROJECTS),
                    draft_cover="draft_cover.jpg", tm_draft_create=now, tm_draft_modified=now, tm_duration=info["duration"])
        (folder / "draft_meta_info.json").write_text(json.dumps(meta, ensure_ascii=False))
        first = self.spec["video"][0]
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", str(first.get("source_start", 0) + 0.5), "-i", first["path"],
                        "-frames:v", "1", "-vf", "scale=360:-2", str(folder / "draft_cover.jpg")], check=False)
        return folder


def install(folder: Path) -> Path:
    """Copies the draft into CapCut's projects and registers it (CapCut must be closed)."""
    if capcut_running():
        raise SystemExit("CapCut is open. Quit CapCut (⌘Q), then run this again.")
    meta = json.loads((folder / "draft_meta_info.json").read_text())
    name = meta["draft_name"]
    dest = PROJECTS / name
    if dest.exists():
        raise SystemExit(f"A CapCut project named “{name}” already exists. Pick another --name.")
    shutil.copytree(folder, dest)
    root_path = PROJECTS / "root_meta_info.json"
    shutil.copy2(root_path, root_path.with_name("root_meta_info.json.bak-bta-editor"))
    root = json.loads(root_path.read_text())
    entry = copy.deepcopy(TEMPLATE["root_entry"])
    entry.update(draft_cover=str(dest / "draft_cover.jpg"), draft_fold_path=str(dest), draft_id=meta["draft_id"], draft_name=name,
                 draft_json_file=str(dest / "draft_info.json"), draft_root_path=str(PROJECTS), draft_timeline_materials_size=0,
                 tm_draft_create=meta["tm_draft_create"], tm_draft_modified=meta["tm_draft_modified"], tm_duration=meta["tm_duration"],
                 tm_draft_removed=0)
    root["all_draft_store"].insert(0, entry)  # newest first, like CapCut
    root["draft_ids"] = len(root["all_draft_store"])
    root_path.write_text(json.dumps(root, ensure_ascii=False))
    return dest


def validate(folder: Path) -> list:
    """Structural checks: every referenced id exists, key sets match the real 9.4 objects."""
    info = json.loads((folder / "draft_info.json").read_text())
    ids = {m["id"] for v in info["materials"].values() if isinstance(v, list) for m in v if isinstance(m, dict) and "id" in m}
    problems = []
    for t in info["tracks"]:
        for s in t["segments"]:
            for r in [s["material_id"], *s["extra_material_refs"]]:
                if r not in ids:
                    problems.append(f"segment {s['id']} points at missing material {r}")
            ref = TEMPLATE["text_segment"] if t["type"] == "text" else TEMPLATE["video_segment"]
            missing = set(ref) - set(s)
            if missing:
                problems.append(f"{t['type']} segment lacks keys {sorted(missing)}")
    missing_top = set(TEMPLATE["draft_info"]) - set(info)
    if missing_top:
        problems.append(f"draft lacks top-level keys {sorted(missing_top)}")
    for kind, tpl in (("videos", TEMPLATE["video_material"]), ("texts", TEMPLATE["text_material"])):
        for m in info["materials"][kind]:
            if set(tpl) - set(m):
                problems.append(f"{kind} material lacks {sorted(set(tpl) - set(m))}")
    for p in (folder / "draft_info.json", folder / "draft_meta_info.json", folder / "Timelines/project.json"):
        json.loads(p.read_text())
    return problems


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("spec", type=Path)
    ap.add_argument("--name", required=True)
    ap.add_argument("--out", type=Path, default=None, help=f"build folder (default {BUILD}/<name>)")
    ap.add_argument("--install", action="store_true", help="copy into CapCut and register it (CapCut must be closed)")
    a = ap.parse_args()
    spec = json.loads(a.spec.read_text())
    folder = Draft(spec, a.name).write(a.out or BUILD / a.name)
    problems = validate(folder)
    info = json.loads((folder / "draft_info.json").read_text())
    print(json.dumps({"folder": str(folder), "duration_s": info["duration"] / US,
                      "tracks": [(t["type"], len(t["segments"])) for t in info["tracks"]], "problems": problems}, ensure_ascii=False))
    if a.install:
        print(json.dumps({"installed": str(install(folder))}, ensure_ascii=False))
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
