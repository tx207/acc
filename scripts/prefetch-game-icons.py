#!/usr/bin/env python3
"""Download game icons referenced by the catalog for the static/offline app."""
import concurrent.futures
import json
import os
import time
import urllib.request

with open("src/data/genshin-catalog.json", encoding="utf-8") as f:
    catalog = json.load(f)

ui, monsters = set(), set()
for section in ("avatars", "weapons", "materials"):
    for obj in catalog[section].values():
        if obj.get("icon"):
            ui.add(obj["icon"])
        for monster in obj.get("monsters", []):
            if monster.get("icon"):
                monsters.add(monster["icon"])

jobs = [("ui", name) for name in sorted(ui)] + [("monster", name) for name in sorted(monsters)]
os.makedirs("public/game-icons/ui", exist_ok=True)
os.makedirs("public/game-icons/monster", exist_ok=True)

def download(job):
    kind, icon = job
    dest = f"public/game-icons/{kind}/{icon}.png"
    if os.path.isfile(dest) and os.path.getsize(dest) > 100:
        return True, False
    urls = [f"https://gi.yatta.moe/assets/UI/{'monster/' if kind == 'monster' else ''}{icon}.png"]
    if kind == "ui":
        urls.append(f"https://enka.network/ui/{icon}.png")
    for url in urls:
        for attempt in range(2):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (GenshinFarmManager)"})
                with urllib.request.urlopen(req, timeout=15) as response:
                    body = response.read()
                if len(body) < 100:
                    break
                with open(dest, "wb") as f:
                    f.write(body)
                return True, True
            except Exception:
                time.sleep(0.2 * (attempt + 1))
    return False, False

ok = downloaded = 0
failed = []
with concurrent.futures.ThreadPoolExecutor(max_workers=16) as pool:
    for job, (success, new) in zip(jobs, pool.map(download, jobs)):
        if success:
            ok += 1
            downloaded += int(new)
        else:
            failed.append("/".join(job))
print(f"Game icons: {ok}/{len(jobs)} available locally; downloaded {downloaded}; missing {len(failed)}.")
if failed:
    print("Unavailable:", ", ".join(failed[:30]))