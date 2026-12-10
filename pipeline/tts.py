"""tts.py - Google TTS (gTTS) ile Turkce seslendirme + ses cozme yardimcilari."""
import subprocess
import numpy as np
from gtts import gTTS

SR = 48000


def synth(text, out_mp3, lang="tr", tld="com", retries=3):
    """Metni Google TTS ile seslendirip mp3 olarak kaydeder."""
    last = None
    for _ in range(retries):
        try:
            gTTS(text=text, lang=lang, tld=tld).save(out_mp3)
            return out_mp3
        except Exception as e:  # ag hatalarina karsi tekrar dene
            last = e
    raise RuntimeError(f"TTS basarisiz: {last}")


def decode_mono(path, sr=SR):
    """Herhangi bir ses dosyasini float32 mono numpy dizisine cozer (ffmpeg)."""
    p = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-ar", str(sr), "-ac", "1", "-f", "f32le", "-"],
        capture_output=True,
    )
    if p.returncode != 0:
        raise RuntimeError("ffmpeg decode: " + p.stderr.decode()[:300])
    return np.frombuffer(p.stdout, dtype=np.float32).copy()


def duration(path):
    """Saniye cinsinden sure (ffprobe)."""
    p = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=noprint_wrappers=1:nokey=1", path],
        capture_output=True, text=True,
    )
    try:
        return float(p.stdout.strip())
    except ValueError:
        return 0.0
