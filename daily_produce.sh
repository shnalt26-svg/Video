#!/usr/bin/env bash
# Gunluk otomatik video uretimi: kuyruktan 1 yeni video uretir, commit + push eder.
# Zamanlanmis gorev tarafindan calistirilir.
set -uo pipefail
cd "$(dirname "$0")"
BRANCH="claude/bold-albattani-a76ohn"

echo "=== Gunluk video uretimi: $(date -u +%Y-%m-%dT%H:%MZ) ==="

# Bagimliliklar: render icin three.min.js depoda commit'li, Playwright ortamda global.
# Sadece Python bagimliliklari (gTTS taze konteynerde kurulu olmayabilir).
export PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
python3 -c "import gtts, numpy" 2>/dev/null || pip install -q -r requirements.txt

# Daldaki son durumu al
git fetch origin "$BRANCH" >/dev/null 2>&1 && git checkout "$BRANCH" >/dev/null 2>&1
git merge --no-edit FETCH_HEAD >/dev/null 2>&1 || true

# Uret (kuyruktaki ilk uretilmemis konu)
OUT="$(python3 generate.py 2>&1)"
echo "$OUT"

if echo "$OUT" | grep -q "Kuyrukta uretilmemis konu yok"; then
  echo "SONUC: yeni_konu_yok (content/library.json'a konu ekleyin)"
  exit 0
fi
if ! echo "$OUT" | grep -q "TAMAM"; then
  echo "SONUC: uretim_hatasi"
  exit 1
fi

MP4="$(ls -t out/*.mp4 2>/dev/null | head -1)"
git add -A
git commit -q -m "Gunluk otomatik video: $(basename "${MP4:-video}")

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>" || { echo "SONUC: commit_edilecek_degisiklik_yok"; exit 0; }

for i in 1 2 3 4; do
  if git push -u origin "$BRANCH" 2>&1; then echo "SONUC: push_ok -> $MP4"; exit 0; fi
  sleep 5
done
echo "SONUC: push_basarisiz (video uretildi ama push edilemedi)"
exit 1
