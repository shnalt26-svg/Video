"""captions.py - narrasyon metnini kisa altyazi parcalarina bolup zamanlar."""
import re


def split_caption(text, max_len=40):
    """Metni noktalama ve uzunluga gore kisa satirlara boler."""
    text = re.sub(r"\s+", " ", text).strip()
    words = text.split(" ")
    chunks = []
    cur = ""
    for w in words:
        cand = (cur + " " + w).strip()
        if len(cand) > max_len and cur:
            chunks.append(cur)
            cur = w
        else:
            cur = cand
        # guclu noktalamada bol
        if cur and cur[-1] in ".!?:;" and len(cur) >= 14:
            chunks.append(cur)
            cur = ""
    if cur:
        chunks.append(cur)
    # temizlik: bas/son bosluk, tekil virgul sonlarini birak
    out = []
    for c in chunks:
        c = c.strip()
        if c:
            out.append(c)
    return out


def timed_captions(chunks, start, dur):
    """Parcalari karakter uzunluguna gore orantili olarak zaman araligina dagitir."""
    total = sum(len(c) for c in chunks) or 1
    cues = []
    t = start
    for c in chunks:
        d = dur * len(c) / total
        cues.append({"start": round(t, 3), "end": round(t + d, 3), "text": c})
        t += d
    return cues
