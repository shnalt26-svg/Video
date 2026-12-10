"""
sound_design.py  -  Tum sesler numpy ile sifirdan sentezlenir.
 - ambient(): uzay atmosferi (dusuk drone + havali gurultu + shimmer)
 - whoosh():  sahne gecis sesi (suzgecli gurultu sweep)
 - impact():  vurgu / baslik darbesi (sub drop + govde + click)
 - sparkle(): ince parlama (hook ve CTA icin)
Hicbir hazir ses dosyasi kullanilmaz.
"""
import numpy as np
import wave

SR = 48000
rng = np.random.default_rng(42)


def _movavg(x, k):
    if k <= 1:
        return x
    c = np.cumsum(np.insert(x, 0, 0.0))
    y = (c[k:] - c[:-k]) / k
    pad = np.full(k - 1, y[0] if len(y) else 0.0)
    return np.concatenate([pad, y])[:len(x)]


def ambient(duration):
    """Uzay atmosferi: evrilen dusuk drone + airy noise + hafif shimmer."""
    n = int(duration * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n, dtype=np.float64)
    # alt drone katmanlari (hafif detune + yavas LFO)
    for f, a in [(55.0, 0.50), (82.41, 0.30), (110.0, 0.20), (164.81, 0.12)]:
        lfo = 1.0 + 0.015 * np.sin(2 * np.pi * (0.03 + rng.random() * 0.03) * t + rng.random() * 6.28)
        sig += a * np.sin(2 * np.pi * f * t * lfo + rng.random() * 6.28)
    # havali ruzgar: suzgecli gurultu, yavas swell
    noise = _movavg(rng.standard_normal(n), 240)
    swell = 0.45 + 0.45 * np.sin(2 * np.pi * 0.025 * t + 1.1)
    sig += 0.5 * noise * swell
    # uzak shimmer (yuksek ince ton, nefes alan)
    sh = np.sin(2 * np.pi * 988.0 * t) * (0.5 + 0.5 * np.sin(2 * np.pi * 0.06 * t))
    sig += 0.03 * sh
    sig = sig / (np.max(np.abs(sig)) + 1e-9) * 0.6
    # genel fade in/out
    fade = int(1.5 * SR)
    if n > 2 * fade:
        sig[:fade] *= np.linspace(0, 1, fade)
        sig[-fade:] *= np.linspace(1, 0, fade)
    return sig.astype(np.float32)


def whoosh(dur=0.6):
    """Gecis whoosh'u: tek kutuplu, zamanla acilip kapanan lowpass'tan gecen gurultu."""
    n = int(dur * SR)
    t = np.linspace(0, 1, n)
    noise = rng.standard_normal(n)
    cutoff = 0.06 + 0.9 * (np.sin(np.pi * t) ** 1.2)   # once acilir sonra kapanir
    y = np.empty(n)
    prev = 0.0
    for i in range(n):
        prev += cutoff[i] * (noise[i] - prev)
        y[i] = prev
    env = np.sin(np.pi * t) ** 1.4
    y *= env
    # hafif asagi dogru ton (hareket hissi)
    y += 0.2 * np.sin(2 * np.pi * (400 - 250 * t) * t) * env
    y = y / (np.max(np.abs(y)) + 1e-9) * 0.75
    return y.astype(np.float32)


def impact(strength=1.0):
    """Vurgu darbesi: 150->45 Hz sub drop + govde + atak click."""
    dur = 0.85
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = 150.0 * np.exp(-t * 7.0) + 45.0
    phase = 2 * np.pi * np.cumsum(f) / SR
    sub = np.sin(phase) * np.exp(-t * 5.0)
    body = np.sin(2 * np.pi * 72.0 * t) * np.exp(-t * 9.0) * 0.6
    click = rng.standard_normal(n) * np.exp(-t * 70.0) * 0.45
    sig = sub * 0.95 + body + click
    sig = sig / (np.max(np.abs(sig)) + 1e-9) * 0.92 * strength
    return sig.astype(np.float32)


def sparkle(dur=0.9):
    """Ince parlama / riser: yukselen yuksek frekansli shimmer."""
    n = int(dur * SR)
    t = np.linspace(0, 1, n)
    sig = np.zeros(n)
    for f0 in [1200, 1800, 2600, 3400]:
        sig += np.sin(2 * np.pi * f0 * (1 + 0.4 * t) * t + rng.random() * 6.28)
    env = (t ** 1.5) * np.exp(-((t - 0.8) ** 2) * 6)
    sig *= env
    sig = sig / (np.max(np.abs(sig)) + 1e-9) * 0.5
    return sig.astype(np.float32)


def place(bed, sound, t_sec, gain=1.0):
    """bed dizisine sound'u t_sec aninda ekler (sinir disi guvenli)."""
    i = int(round(t_sec * SR))
    if i < 0:
        sound = sound[-i:]
        i = 0
    end = min(len(bed), i + len(sound))
    if end <= 0 or i >= len(bed):
        return
    bed[i:end] += sound[:end - i] * gain


def write_wav(path, sig, sr=SR):
    s = np.clip(sig, -1.0, 1.0)
    data = (s * 32767.0).astype("<i2").tobytes()
    with wave.open(path, "w") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(data)
