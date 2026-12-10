#!/usr/bin/env python3
"""
generate.py - Tek konudan uctan uca video uretir.

Kullanim:
  python3 generate.py                 # kuyruktaki ilk uretilmemis konuyu uretir
  python3 generate.py <konu_id>       # belirli konuyu uretir
  python3 generate.py --no-mark       # 'produced' isaretlemeden uret (test icin)
  python3 generate.py --keep-frames   # ara PNG kareleri silme

Asamalar:  TTS -> ses tasarimi -> project.json -> 3D render -> mux -> mp4
"""
import os
import sys
import json
import shutil
import subprocess
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from pipeline import tts, sound_design as sd, captions as cap

LIB = os.path.join(HERE, "content", "library.json")
SR = sd.SR
LEADIN = 0.5   # baslik animasyonu + nefes (ses baslamadan once)
TAIL = 0.8     # cumle sonrasi nefes


def log(m):
    print(m, flush=True)


def pick_topic(data, topic_id=None):
    topics = data["topics"]
    if topic_id:
        for t in topics:
            if t["id"] == topic_id:
                return t
        raise SystemExit(f"Konu bulunamadi: {topic_id}")
    for t in topics:
        if not t.get("produced"):
            return t
    return None  # kuyrukta uretilmemis konu yok


def main():
    args = sys.argv[1:]
    flags = {a for a in args if a.startswith("-")}
    pos = [a for a in args if not a.startswith("-")]
    topic_id = pos[0] if pos else None
    no_mark = "--no-mark" in flags
    keep_frames = "--keep-frames" in flags

    data = json.load(open(LIB, encoding="utf-8"))
    d = data.get("defaults", {})
    topic = pick_topic(data, topic_id)
    if topic is None:
        log("Kuyrukta uretilmemis konu yok. (content/library.json'a yeni konu ekleyin)")
        return None
    tid = topic["id"]
    fps = d.get("fps", 30)
    W, H = d.get("width", 1080), d.get("height", 1920)
    accent = topic.get("accent", d.get("accent", "#4da3ff"))
    accent2 = topic.get("accent2", d.get("accent2", "#ffd166"))
    brand = d.get("brand", "EVREN DOSYASI")

    work = os.path.join(HERE, "out", tid)
    frames = os.path.join(work, "frames")
    audio = os.path.join(work, "audio")
    if os.path.exists(frames):
        shutil.rmtree(frames)
    os.makedirs(frames, exist_ok=True)
    os.makedirs(audio, exist_ok=True)

    log(f"==> Konu: {tid}  ({len(topic['scenes'])} sahne)")

    # 1) TTS + zaman cizelgesi
    scenes, captions_all, narration_clips = [], [], []
    t0 = 0.0
    for i, sc in enumerate(topic["scenes"]):
        mp3 = os.path.join(audio, f"scene_{i:02d}.mp3")
        log(f"  [TTS] sahne {i+1}/{len(topic['scenes'])} seslendiriliyor...")
        tts.synth(sc["narration"], mp3)
        vo = tts.decode_mono(mp3)
        vo_dur = len(vo) / SR
        dur = LEADIN + vo_dur + TAIL
        start, end = t0, t0 + dur
        scenes.append({
            "visual": sc["visual"], "params": sc.get("params", {}),
            "headline": sc.get("headline", ""), "cta": bool(sc.get("cta")),
            "start": round(start, 3), "end": round(end, 3),
        })
        narration_clips.append((start + LEADIN, vo))
        chunks = cap.split_caption(sc["narration"])
        captions_all += cap.timed_captions(chunks, start + LEADIN, vo_dur)
        t0 = end
    total = t0
    log(f"  toplam sure: {total:.1f}s, {len(captions_all)} altyazi parcasi")

    # 2) Ses tasarimi (tamamen kendi sentezimiz)
    log("  [SES] atmosfer + gecis whoosh + vurgu darbeleri sentezleniyor...")
    N = int(total * SR)
    # --- seslendirme bus'u (dry) ---
    voice = np.zeros(N, dtype=np.float64)
    for off, vo in narration_clips:
        sd.place(voice, vo, off, gain=1.0)
    # --- atmosfer + efekt bus'u ---
    atmos = np.zeros(N, dtype=np.float64)
    amb = sd.ambient(total)
    atmos[:min(len(amb), N)] += amb[:N] * 0.30
    for i, s in enumerate(scenes):
        if i > 0:
            sd.place(atmos, sd.whoosh(0.9), s["start"] - 0.45, gain=0.5)   # yumusak gecis
        sd.place(atmos, sd.impact(), s["start"] + LEADIN - 0.08, gain=0.5)  # derin vurgu
    sd.place(atmos, sd.sparkle(), 0.0, gain=0.3)                            # hook riser
    for s in scenes:
        if s.get("cta"):
            sd.place(atmos, sd.sparkle(), s["start"] + 0.1, gain=0.28)
    # --- reverb (gizemli + akiskan uzay hissi) ---
    voice = voice + 0.16 * sd.reverb_wet(voice, dur=1.6, decay=4.5, lp=8)   # ses net, hafif mekan
    atmos = atmos + 0.55 * sd.reverb_wet(atmos, dur=2.6, decay=2.4, lp=14)  # atmosfer akar/genisler
    # --- sidechain: ses varken atmosfer hafifce geri cekilir (netlik + akis) ---
    env = sd._movavg(np.abs(voice), int(0.08 * SR))
    env = env / (env.max() + 1e-9)
    duck = 1.0 - 0.30 * env
    master = voice + atmos * duck
    peak = np.max(np.abs(master)) + 1e-9
    if peak > 0.98:
        master *= 0.98 / peak
    master = np.tanh(master * 1.02)            # hafif limit
    masterwav = os.path.join(work, "master.wav")
    sd.write_wav(masterwav, master.astype(np.float32))

    # 3) project.json (render motoru icin)
    project = {
        "fps": fps, "width": W, "height": H, "duration": round(total, 3),
        "accent": accent, "accent2": accent2, "brand": brand,
        "title": topic.get("title", ""), "scenes": scenes, "captions": captions_all,
    }
    pjson = os.path.join(work, "project.json")
    json.dump(project, open(pjson, "w", encoding="utf-8"), ensure_ascii=False, indent=2)

    # 4) 3D kareleri render et
    log("  [RENDER] 3D sahneler + motion graphics render ediliyor...")
    r = subprocess.run(["node", os.path.join(HERE, "src", "render.js"), pjson, frames])
    if r.returncode != 0:
        raise SystemExit("Render hatasi")

    # 5) video + ses birlestir
    log("  [MUX] kareler + ses MP4'e birlestiriliyor...")
    outmp4 = os.path.join(HERE, "out", f"{tid}.mp4")
    mux = ["ffmpeg", "-y", "-framerate", str(fps), "-start_number", "0",
           "-i", os.path.join(frames, "frame_%05d.png"),
           "-i", masterwav,
           "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
           "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
           "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", outmp4]
    r = subprocess.run(mux, capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit("Mux hatasi:\n" + r.stderr[-1000:])

    # 6) temizlik + isaretle
    if not keep_frames:
        shutil.rmtree(frames, ignore_errors=True)
    if not no_mark:
        topic["produced"] = True
        json.dump(data, open(LIB, "w", encoding="utf-8"), ensure_ascii=False, indent=2)

    size = os.path.getsize(outmp4) / 1e6
    log(f"==> TAMAM: {outmp4}  ({size:.1f} MB, {total:.1f}s)")
    return outmp4


if __name__ == "__main__":
    main()
