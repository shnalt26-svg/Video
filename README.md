# 🌌 Evren Dosyası — Otomatik Kısa Video Üretim Sistemi

Merak uyandıran bilgi videolarını (Shorts / Reels / TikTok) **otomatik** olarak üreten bir sistem.
Her video: **3D animasyon + profesyonel motion graphics + Türkçe seslendirme + altyazı + özgün ses tasarımı**.

Dikey format (1080×1920), ~60 saniye, 30 fps.

---

## ✨ Ne yapar?

Bir **konu kuyruğundan** (`content/library.json`) sahne sahne video üretir:

1. **İçerik** → Her konu, kısa ve vurucu Türkçe cümlelerden oluşan sahnelere bölünür.
2. **Seslendirme** → Google TTS (gTTS) ile doğal Türkçe anlatım.
3. **Ses tasarımı** (tamamen kod ile sentezlenir, hazır dosya yok):
   - 🌌 Uzay atmosferi (evrilen düşük drone + havalı gürültü + shimmer)
   - 💨 Geçiş *whoosh* sesleri
   - 💥 Başlık/vurgu darbeleri (sub-drop impact)
   - ✨ Hook & CTA parlamaları
4. **3D sahneler** (Three.js, WebGL): yıldız alanı, Güneş, gezegen, nötron yıldızı (jetli),
   kara delik (akresyon diski + foton halkası), galaksi, metal küreler (soğuk kaynak).
5. **Motion graphics** (overlay): kinetik başlıklar, marka çipi, ilerleme çubuğu, stilize altyazı,
   vignette + film gr'eni, flash geçişler.
6. **Render** → Playwright headless Chromium ile kare kare (deterministik).
7. **Birleştirme** → FFmpeg ile H.264 + AAC dikey MP4.

Çıktı: `out/<konu_id>.mp4`

---

## 🚀 Kullanım

### Kurulum (ilk sefer)
```bash
npm install                     # three + playwright
pip install -r requirements.txt # gTTS + numpy
```
> Not: Google TTS'in `translate.google.com` adresine erişmesi gerekir. Bu oturumun
> ortamında bu host'a izin verilmiştir.

### Tek video üret
```bash
python3 generate.py                         # kuyruktaki ilk üretilmemiş konu
python3 generate.py uzay-bilinmeyen-gercekler-01   # belirli konu
```

### Kuyruktaki tüm yeni konuları üret
```bash
python3 run_all.py
```

Faydalı bayraklar:
- `--no-mark` → konuyu "üretildi" olarak işaretleme (test/iterasyon için)
- `--keep-frames` → ara PNG kareleri silme (debug için)
- `FRAME_LIMIT=90 python3 generate.py ...` → sadece ilk 90 kareyi render et (hızlı test)

---

## ➕ Yeni video konusu ekleme (sürekli/otomatik üretim)

`content/library.json` içindeki `topics` listesine aynı şemada yeni bir nesne ekleyin:

```json
{
  "id": "okyanus-sirlari-03",
  "produced": false,
  "title": "OKYANUSUN BILINMEYEN DERINLIKLERI",
  "accent": "#17c3b2",
  "accent2": "#ffcb77",
  "scenes": [
    { "visual": "starfield", "headline": "KARANLIK DÜNYA",
      "narration": "Okyanusun yüzde doksan beşi hâlâ keşfedilmedi." }
  ]
}
```

Sonra `python3 run_all.py` — sadece yeni (produced:false) konular üretilir.

### Sahne görsel türleri (`visual`)
| Tür | Görsel |
|-----|--------|
| `starfield` | Yıldız alanı (`params.warp:true` → hızlı akış) |
| `sun` | Parlayan Güneş + ölçek için küçük Dünya |
| `planet` | Gezegen (`params.preset`: `venus`/`mars`/`earth`) |
| `metal` | İki metalik küre (soğuk kaynak) |
| `neutronstar` | Nötron yıldızı + kutup jetleri |
| `blackhole` | Kara delik + akresyon diski (`params.spaghetti:true`) |
| `galaxy` | Sarmal galaksi (`params.pullback:true` → uzaklaşma) |

**İpucu — viral yapı:** 1. sahne güçlü bir *hook* (şok eden soru/iddia), ortada hızlı
meraklı gerçekler, son sahne `"cta": true` ile takip çağrısı.

> İçerik/senaryo kalitesini otomatik LLM ile de üretmek isterseniz, `content/library.json`'ı
> dolduran bir adım ekleyebiliriz (ayrı bir API anahtarı gerekir).

---

## ⏱️ Zamanlanmış (otomatik) üretim

Her gün yeni bir video üretmek için bir **zamanlanmış görev** kurulabilir
(claude.ai Code arayüzü). Görev `python3 run_all.py` çalıştırır ve sonucu dalına işler.
Kurmamı isterseniz söyleyin.

---

## 📤 Yayınlama (Shorts / Reels / TikTok)

Sistem videoyu **üretir**; otomatik yükleme ayrı bir adımdır ve platform hesaplarınızın
API erişimini gerektirir (YouTube Data API, Instagram Graph API, TikTok Content Posting API).
İsterseniz bu yükleme entegrasyonunu da ekleyebiliriz — kimlik bilgilerinizi güvenli şekilde
tanımlamanız gerekir.

---

## 📁 Proje yapısı

```
content/library.json     # Konu kuyruğu (senaryolar) — düzenlenecek ana dosya
generate.py              # Tek konu → video (orkestratör)
run_all.py               # Kuyruktaki tüm konuları üretir
pipeline/
  tts.py                 # Google TTS + ses çözme
  sound_design.py        # Ambient/whoosh/impact/sparkle sentezi (numpy)
  captions.py            # Altyazı bölme + zamanlama
src/
  stage.html             # Render sahnesi (3D canvas + overlay) + stiller
  engine.js              # 3D sahneler + motion graphics motoru (deterministik)
  render.js              # Playwright kare render edici
  three.min.js           # Three.js (yerel)
  grain.png              # Film greni dokusu
out/                     # Üretilen videolar (.mp4) ve ara dosyalar
```

---

## 🔧 Teknik notlar
- Render deterministiktir: `window.renderFrame(t)` her kareyi `t` zamanından çizer, böylece
  render hızından bağımsız, akıcı ve tekrarlanabilir çıktı alınır.
- WebGL, headless Chromium'da SwiftShader (yazılım) ile çalışır — GPU gerekmez.
- Yaklaşık render süresi: ~0.35 sn/kare (60 sn video ≈ 10-12 dk, tek çekirdek).
- Tüm ses efektleri koddan sentezlenir; harici ses/telif yoktur.
