"""
sound_design.py  -  Tum sesler numpy ile sifirdan sentezlenir (gizemli + akiskan).
 - ambient():  uzay atmosferi (minor akort evrilen drone + akiskan pad + eterik shimmer)
 - whoosh():   yumusak, akiskan gecis (reverse-swell)
 - impact():   derin, akan vurgu (reverb ile acilan)
 - sparkle():  eterik parlama (hook / CTA)
 - reverb_wet(): FFT konvolusyonlu algoritmik reverb (uzay derinligi/akiskanligi)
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


def _detuned(t, f, cents=6.0):
    """Hafif detune'lu iki osilator -> akiskan, canli ton."""
    d = f * (2 ** (cents / 1200.0) - 1.0)
    return 0.5 * (np.sin(2 * np.pi * (f - d) * t + rng.random() * 6.28)
                  + np.sin(2 * np.pi * (f + d) * t + rng.random() * 6.28))


def ambient(duration):
    """Gizemli, akiskan uzay atmosferi: minor akort drone + evrilen pad + eterik shimmer."""
    n = int(duration * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n, dtype=np.float64)

    # derin sub (D1) - mekana agirlik ve gizem
    sig += 0.55 * np.sin(2 * np.pi * 36.71 * t) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.018 * t))

    # A-minor drone akorunun partialleri (A, C, E) - her biri detune'lu ve yavas nefes alan
    chord = [(55.00, 0.34), (65.41, 0.26), (82.41, 0.24), (110.0, 0.18), (130.81, 0.12)]
    for i, (f, a) in enumerate(chord):
        breath = 0.45 + 0.55 * (0.5 + 0.5 * np.sin(2 * np.pi * (0.012 + 0.008 * i) * t + i * 1.7))
        sig += a * _detuned(t, f, cents=7) * breath

    # akiskan hava pad'i: suzgecli gurultu + yavasca kayan genlik (akis hissi)
    pad = _movavg(rng.standard_normal(n), 320)
    flow = 0.4 + 0.6 * (0.5 + 0.5 * np.sin(2 * np.pi * 0.02 * t + 0.6)) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.047 * t))
    sig += 0.42 * pad * flow

    # eterik shimmer: yuksek sineler, yavas vibrato (pitch drift) + tremolo -> gizem
    for f0, a0 in [(880.0, 0.022), (1174.7, 0.016), (1567.98, 0.012)]:
        vib = 1.0 + 0.006 * np.sin(2 * np.pi * 0.08 * t + rng.random() * 6.28)
        trem = 0.5 + 0.5 * np.sin(2 * np.pi * (0.03 + rng.random() * 0.04) * t)
        sig += a0 * np.sin(2 * np.pi * f0 * t * vib) * trem

    sig = sig / (np.max(np.abs(sig)) + 1e-9) * 0.62
    fade = int(2.0 * SR)
    if n > 2 * fade:
        sig[:fade] *= np.linspace(0, 1, fade)
        sig[-fade:] *= np.linspace(1, 0, fade)
    return sig.astype(np.float32)


def whoosh(dur=0.9):
    """Yumusak, akiskan gecis: karanlik (lowpass) gurultu, reverse-swell zarf."""
    n = int(dur * SR)
    t = np.linspace(0, 1, n)
    noise = rng.standard_normal(n)
    # yavas acilip yumusak kapanan lowpass -> havali, sert degil
    cutoff = 0.03 + 0.5 * (np.sin(np.pi * t) ** 1.6)
    y = np.empty(n)
    prev = 0.0
    for i in range(n):
        prev += cutoff[i] * (noise[i] - prev)
        y[i] = prev
    y = _movavg(y, 6)  # fazladan yumusat (karanlik/gizemli)
    env = (t ** 1.3) * (1 - t) ** 0.8          # yavas giris, yumusak cikis
    env = env / (env.max() + 1e-9)
    y *= env
    # hafif asagi suzulen alt ton (akis)
    y += 0.18 * np.sin(2 * np.pi * (220 - 120 * t) * t) * env
    y = y / (np.max(np.abs(y)) + 1e-9) * 0.6
    return y.astype(np.float32)


def impact(strength=1.0):
    """Derin, akan vurgu: yumusak sub-drop (click yok denecek kadar az) -> reverb ile acilir."""
    dur = 1.1
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = 120.0 * np.exp(-t * 5.0) + 42.0
    phase = 2 * np.pi * np.cumsum(f) / SR
    sub = np.sin(phase) * np.exp(-t * 3.4)
    body = _detuned(t, 60.0, 5) * np.exp(-t * 5.5) * 0.5
    click = rng.standard_normal(n) * np.exp(-t * 90.0) * 0.12   # cok hafif atak
    sig = sub * 0.95 + body + click
    sig = sig / (np.max(np.abs(sig)) + 1e-9) * 0.9 * strength
    return sig.astype(np.float32)


def sparkle(dur=1.4):
    """Eterik parlama / riser: yukselen, detune'lu yuksek shimmer (uzun kuyruk)."""
    n = int(dur * SR)
    t = np.linspace(0, 1, n)
    sig = np.zeros(n)
    for f0 in [1046.5, 1318.5, 1760.0, 2349.3]:
        sig += np.sin(2 * np.pi * f0 * (1 + 0.25 * t) * t + rng.random() * 6.28)
    env = (t ** 1.8) * np.exp(-((t - 0.7) ** 2) * 4.5)
    sig *= env
    sig = sig / (np.max(np.abs(sig)) + 1e-9) * 0.42
    return sig.astype(np.float32)


# ---------------- Reverb (FFT konvolusyon) ----------------
def _fft_convolve(x, ir):
    m = len(x) + len(ir) - 1
    N = 1 << int(np.ceil(np.log2(m)))
    y = np.fft.irfft(np.fft.rfft(x, N) * np.fft.rfft(ir, N), N)[:m]
    return y[:len(x)]


def _impulse_response(dur=2.2, decay=3.0, lp=10):
    n = int(dur * SR)
    t = np.arange(n) / SR
    ir = rng.standard_normal(n) * np.exp(-t * decay)
    ir = _movavg(ir, lp)       # yuksekleri yumusat -> daha karanlik/gizemli kuyruk
    ir[0] = 0.0
    ir /= np.sqrt(np.sum(ir ** 2)) + 1e-9
    return ir.astype(np.float32)


def reverb_wet(x, dur=2.2, decay=3.0, predelay=0.02, lp=10):
    """x'in islanmis (wet) reverb bilesenini dondurur; cagiran karistirir."""
    ir = _impulse_response(dur, decay, lp)
    wet = _fft_convolve(x.astype(np.float64), ir)
    pd = int(predelay * SR)
    if pd > 0:
        wet = np.concatenate([np.zeros(pd), wet])[:len(x)]
    return wet.astype(np.float32)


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
