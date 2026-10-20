"""Builds tools/capcut/template.json from two real CapCut 9.4 drafts (read-only).

CapCut has no documented draft format, so draft.py clones real objects instead of inventing keys.
Run again after a CapCut update changes the format:
    python3 tools/capcut/extract_template.py [--skeleton 0924] [--objects "TEDX PREP VIDEO 1"]
skeleton = a small 9.4 draft with one video clip; objects = a 9.4 draft with keyframes, texts and overlays.
"""
import argparse
import copy
import json
from pathlib import Path

PROJECTS = Path.home() / "Movies/CapCut/User Data/Projects/com.lveditor.draft"
OUT = Path(__file__).with_name("template.json")
SYSTEM_FONT = "/Applications/CapCut.app/Contents/Resources/Font/SystemFont/CapCutSansText-Bold.otf"


def by_id(draft: dict) -> dict:
    return {m["id"]: (kind, m) for kind, items in draft["materials"].items() if isinstance(items, list)
            for m in items if isinstance(m, dict) and "id" in m}


def scrub(obj):
    """Blank anything that points at Ben's files or CapCut's per-user caches."""
    if isinstance(obj, dict):
        return {k: ("" if isinstance(v, str) and ("/Users/" in v or "/Volumes/" in v) else scrub(v)) for k, v in obj.items()}
    if isinstance(obj, list):
        return [scrub(v) for v in obj]
    return obj


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--skeleton", default="0924")
    ap.add_argument("--objects", default="TEDX PREP VIDEO 1")
    a = ap.parse_args()
    sk_dir, ob_dir = PROJECTS / a.skeleton, PROJECTS / a.objects
    sk = json.loads((sk_dir / "draft_info.json").read_text())
    ob = json.loads((ob_dir / "draft_info.json").read_text())
    mats = by_id(ob)

    # skeleton: every top-level key and every material list of a real 9.4 draft, emptied
    skeleton = copy.deepcopy(sk)
    skeleton["tracks"] = []
    skeleton["materials"] = {k: [] if isinstance(v, list) else v for k, v in sk["materials"].items()}
    for k in ("platform", "last_modified_platform"):
        skeleton[k] = {**skeleton[k], "device_id": "", "hard_disk_id": "", "mac_address": ""} if skeleton.get(k) else skeleton.get(k)

    def first_seg(pred):
        for t in ob["tracks"]:
            for s in t["segments"]:
                if pred(t, s):
                    return t, s
        raise SystemExit("no matching segment in the objects draft")

    vt, vseg = first_seg(lambda t, s: t["type"] == "video" and t.get("flag", 0) == 0 and mats.get(s["material_id"], ("", {}))[1].get("type") == "video")
    _, kseg = first_seg(lambda t, s: t["type"] == "video" and any(g["property_type"] == "KFTypeScaleX" for g in s.get("common_keyframes") or []))
    ot, oseg = first_seg(lambda t, s: t["type"] == "video" and t.get("flag") == 2)
    tt, tseg = first_seg(lambda t, s: t["type"] == "text" and mats.get(s["material_id"], ("", {}))[1].get("type") == "text")
    _, pseg = first_seg(lambda t, s: mats.get(s["material_id"], ("", {}))[1].get("type") == "photo")

    refs = {}
    for r in vseg["extra_material_refs"]:
        kind, m = mats[r]
        refs[kind] = m
    text_anim = mats[tseg["extra_material_refs"][0]][1]

    group = copy.deepcopy(next(g for g in kseg["common_keyframes"] if g["property_type"] == "KFTypeScaleX"))
    keyframe = group["keyframe_list"][0]
    group["keyframe_list"] = []

    text_mat = copy.deepcopy(mats[tseg["material_id"]][1])
    text_mat.update(font_path=SYSTEM_FONT, font_resource_id="", font_id="", fonts=[], recognize_task_id="", recognize_text="",
                    words={"start_time": [], "end_time": [], "text": []})

    meta = json.loads((sk_dir / "draft_meta_info.json").read_text())
    meta["draft_materials"] = [{"type": e["type"], "value": []} for e in meta["draft_materials"]]
    sample_media = next((v for e in json.loads((sk_dir / "draft_meta_info.json").read_text())["draft_materials"]
                         if e["type"] == 0 for v in e["value"] if v.get("metetype") == "video"), None)

    tl_dir = next(p for p in (sk_dir / "Timelines").iterdir() if p.is_dir())
    template = {
        "_source": {"skeleton": a.skeleton, "objects": a.objects, "app_version": sk["last_modified_platform"]["app_version"],
                    "new_version": sk["new_version"]},
        "draft_info": scrub(skeleton),
        "track": scrub({k: v for k, v in vt.items() if k != "segments"}),
        "video_segment": scrub({**vseg, "common_keyframes": []}),
        "video_material": scrub(mats[vseg["material_id"]][1]),
        "photo_material": scrub(mats[pseg["material_id"]][1]),
        "overlay_track": scrub({k: v for k, v in ot.items() if k != "segments"}),
        "refs": scrub(refs),
        "text_track": scrub({k: v for k, v in tt.items() if k != "segments"}),
        "text_segment": scrub(tseg),
        "text_material": scrub(text_mat),
        "text_animation": scrub(text_anim),
        "keyframe_group": scrub(group),
        "keyframe": scrub(keyframe),
        "draft_meta_info": scrub(meta),
        "meta_media_entry": scrub(sample_media),
        "timeline_template": json.loads((tl_dir / "template.tmp").read_text()),
        "attachment_pc_common": json.loads((sk_dir / "attachment_pc_common.json").read_text()),
        "attachment_pc_timeline": json.loads((sk_dir / "common_attachment/attachment_pc_timeline.json").read_text()),
        "draft_agency_config": json.loads((sk_dir / "draft_agency_config.json").read_text()),
        "root_entry": scrub(json.loads((PROJECTS / "root_meta_info.json").read_text())["all_draft_store"][0]),
    }
    OUT.write_text(json.dumps(template, ensure_ascii=False, indent=1))
    leaks = [k for k in ("/Users/", "/Volumes/") if k in json.dumps(template)]
    print(f"wrote {OUT} ({OUT.stat().st_size // 1024} KB) from CapCut {template['_source']['app_version']}; leaks: {leaks or 'none'}")


if __name__ == "__main__":
    main()
