#!/usr/bin/env python3
"""
run_all.py - Kuyruktaki tum uretilmemis konulari sirayla uretir.

Kullanim:
  python3 run_all.py            # 'produced: false' olan tum konulari uretir
  python3 run_all.py --force    # produced durumuna bakmadan hepsini yeniden uretir

Her video bittiginde ilgili konu library.json icinde 'produced: true' olarak isaretlenir.
Boylece bir sonraki calismada sadece yeni eklenen konular uretilir -> surekli/otomatik akis.
"""
import os
import sys
import json
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
LIB = os.path.join(HERE, "content", "library.json")


def main():
    force = "--force" in sys.argv[1:]
    data = json.load(open(LIB, encoding="utf-8"))
    todo = [t["id"] for t in data["topics"] if force or not t.get("produced")]
    if not todo:
        print("Uretilecek yeni konu yok. (content/library.json'a yeni konu ekleyin)")
        return
    print(f"{len(todo)} video uretilecek: {', '.join(todo)}\n")
    ok, fail = [], []
    for tid in todo:
        print(f"\n######## {tid} ########")
        r = subprocess.run([sys.executable, os.path.join(HERE, "generate.py"), tid])
        (ok if r.returncode == 0 else fail).append(tid)
    print(f"\nBitti. Basarili: {len(ok)}  Hatali: {len(fail)}")
    if fail:
        print("Hatali konular:", ", ".join(fail))


if __name__ == "__main__":
    main()
