#!/usr/bin/env python3
"""
Đồng bộ dữ liệu tiếng Việt chính thức từ gi.yatta.moe/api/v2/vi/
Xuất ra src/data/genshin-catalog.json để app tính toán chính xác:
- Nhân vật (140+): ảnh, nguyên tố, rarity, nguyên liệu nâng cấp từng mốc, nguyên liệu thiên phú
- Vũ khí (280+): ảnh, độ hiếm (1-5★), nguyên liệu đột phá từng mốc
- Nguyên liệu: ảnh, nguồn rơi (boss thế giới, boss tuần, quái thường, bí cảnh + thứ, đặc sản)
- Quái/Boss: ảnh UI_MonsterIcon_... khớp với tên quái/boss trong nguồn rơi
"""
import concurrent.futures
import json
import os
import re
import sys
import time
import unicodedata
import urllib.request

BASE = "https://gi.yatta.moe/api/v2/vi"
HEADERS = {"User-Agent": "Mozilla/5.0 (GenshinFarmManager/2.0)"}

OUT_FILE = "src/data/genshin-catalog.json"

def fetch_json(url, retries=3):
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=25) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:
            if attempt == retries - 1:
                raise
            time.sleep(0.6 * (attempt + 1))

def strip_accents(s):
    s = s.replace("đ", "d").replace("Đ", "D")
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")

def norm(s):
    s = strip_accents(s.lower())
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    return s

def classify_material(mat_id, mat_data):
    mid = int(mat_id)
    mtype = (mat_data.get("type") or "").lower()
    sources = mat_data.get("source") or []
    src_names = [s.get("name", "") for s in sources if isinstance(s, dict)]
    joined = " | ".join(src_names).lower()

    if mid == 104319 or "vương miện" in mat_data.get("name", "").lower():
        return "crown"
    if 104100 <= mid <= 104199:
        return "gem"
    if 104300 <= mid <= 104399 or "thiên phú" in mtype:
        return "talent_book"
    if 114000 <= mid <= 114999 or "đột phá vũ khí" in mtype:
        return "weapon_domain"
    if 100000 <= mid <= 101999 or "đặc sản" in mtype:
        return "local_specialty"
    if 113000 <= mid <= 113999:
        if "đài ghép - chuyển hóa" in joined or "khiêu chiến" in joined and ("cấp 70" in joined or "tuần" in joined):
            return "weekly_boss"
        # Check if any source says level 30+ (world boss) vs 70+ (weekly)
        if "cấp 70" in joined or "cấp 60" in joined and "khiêu chiến" in joined:
            return "weekly_boss"
        return "world_boss"
    if 112000 <= mid <= 112999:
        return "enemy_drop"
    return "other"

def parse_source_info(sources):
    domain_name = ""
    days = []
    drop_sources = []
    gather_sources = []

    for s in sources or []:
        if not isinstance(s, dict):
            continue
        name = (s.get("name") or "").strip()
        stype = s.get("type") or ""
        low = name.lower()
        # Skip shop / crafting placeholders / generic lines
        if any(skip in low for skip in [
            "tinh trần", "cửa hàng", "chiếm chỗ", "số lượng có thể ghép",
            "đến thu thập", "đài ghép", "ấm trần ca", "ghép nhận", "đổi "
        ]):
            continue
        if stype == "domain" or s.get("days"):
            domain_name = name
            days = list(s.get("days") or [])
        elif "đề xuất:" in low or "thu thập" in low:
            gather_sources.append(name.replace("Đề xuất:", "").strip())
        else:
            drop_sources.append(name)

    return domain_name, days, drop_sources, gather_sources

def clean_monster_phrase(text):
    t = text.strip()
    t = re.sub(r"^(?:thưởng\s+)?khiêu chiến\s+", "", t, flags=re.I)
    t = re.sub(r"^rơi\s+(?:ra\s+)?(?:từ\s+)?", "", t, flags=re.I)
    t = re.sub(r"\s*(?:cấp|lv\.?)\s*\d+.*$", "", t, flags=re.I)
    t = re.sub(r"\s*rơi(?:\s+ra|\s+một ít)?\s*$", "", t, flags=re.I)
    t = re.sub(r"\s*\(.*?\)\s*", " ", t)
    t = re.sub(r"\s+", " ", t).strip()
    return t

def build_monster_index(monster_items):
    entries = []
    by_norm = {}
    for mid, m in monster_items.items():
        name = (m.get("name") or "").strip()
        icon = (m.get("icon") or "").strip()
        if not name or not icon:
            continue
        n = norm(name)
        entry = {"id": str(mid), "name": name, "icon": icon, "type": m.get("type") or "", "norm": n}
        entries.append(entry)
        # Prefer BOSS type or shortest ID for exact match
        prev = by_norm.get(n)
        if not prev or (entry["type"] == "BOSS" and prev["type"] != "BOSS"):
            by_norm[n] = entry
    return entries, by_norm

def match_monsters(phrase, entries, by_norm, category):
    cleaned = clean_monster_phrase(phrase)
    if not cleaned:
        return []
    # Split composite sources like "A, B rơi" or "A và B"
    parts = [p.strip() for p in re.split(r"[,;/]|\s+và\s+|\s+hoặc\s+", cleaned) if p.strip()]
    results = []
    seen_icons = set()
    for part in parts:
        pnorm = norm(part)
        if not pnorm or len(pnorm) < 2:
            continue
        hit = by_norm.get(pnorm)
        if not hit:
            # Handle common Vietnamese abbreviations/aliases in Yatta source strings
            aliases = {
                "nhom cuong dao": "nobushi",
                "linh may di tich": "tuan tra di tich",
                "fatui thuat si cicin": "thuat si cicin",
                "fatui nguoi xu ly no": "nguoi xu ly no",
                "fatui quy co snezhnaya": "thieu nu kinh",
                "fatui quan tien phong": "quan tien phong",
                "bong ma": "bong ma thuy",
                "soi ma vat": "ma thu con",
                "thanh hoa thu": "thanh hoa",
                "di chung bien sau": "cua giap nang",
                "robot day cot": "khao sat dia chat",
                "tartaglia": "childe",
                "thu ve vinh hang": "magatsu mitake",
                "dan rong bien sau": "rong bien sau",
                "nam quy trang thai bung no": "nam quy",
                "nam quy trang thai kho heo": "nam quy",
                "nam quy": "nam quy",
                "ho ve di tich": "thu ve di tich",
                "childe": "childe",
                "raiden shogun": "magatsu mitake",
                "arlecchino": "arlecchino",
                "phong ma long": "dvalin",
                "bac phong lang vuong": "vua soi bac phong",
                "hoa lua doi": "hoa lua doi",
                "slime": "slime thao",
                "hilichurl xa thu": "hilichurl xa thu",
                "hilichurl phu thuy": "phu thuy hilichurl",
                "ky si den": "ky si hac xa",
                "oprichniki fatui": "oprichniki",
            }
            for k, alt in aliases.items():
                if pnorm == k or k in pnorm:
                    for e in entries:
                        if alt in e["norm"]:
                            hit = e
                            break
                    if hit:
                        break
        if not hit:
            # Substring match: prefer BOSS for weekly/world boss, shortest matching name otherwise
            candidates = []
            for e in entries:
                if e["norm"] == pnorm:
                    candidates.append((0, len(e["norm"]), e))
                elif e["norm"].startswith(pnorm + " ") or pnorm in e["norm"]:
                    score = 1 if (category in ("world_boss", "weekly_boss") and e["type"] == "BOSS") else 2
                    candidates.append((score, len(e["norm"]), e))
                elif len(e["norm"]) >= 5 and e["norm"] in pnorm:
                    score = 3 if (category in ("world_boss", "weekly_boss") and e["type"] == "BOSS") else 4
                    candidates.append((score, -len(e["norm"]), e))
            if candidates:
                candidates.sort(key=lambda x: (x[0], x[1]))
                hit = candidates[0][2]
        if hit and hit["icon"] not in seen_icons:
            seen_icons.add(hit["icon"])
            results.append({"id": hit["id"], "name": hit["name"], "icon": hit["icon"]})
        elif not hit:
            # Keep raw cleaned name without icon so UI still shows the exact enemy/boss name
            results.append({"id": "", "name": part, "icon": ""})
    return results

def main():
    print("Fetching lists from gi.yatta.moe/api/v2/vi/ ...")
    avatar_list = fetch_json(f"{BASE}/avatar")["data"]["items"]
    weapon_list = fetch_json(f"{BASE}/weapon")["data"]["items"]
    monster_list = fetch_json(f"{BASE}/monster")["data"]["items"]
    mat_list = fetch_json(f"{BASE}/material")["data"]["items"]
    print(f"Found {len(avatar_list)} avatars, {len(weapon_list)} weapons, {len(monster_list)} monsters, {len(mat_list)} materials.")

    entries, by_norm = build_monster_index(monster_list)

    # Fetch all avatar details concurrently (skip duplicate Traveler variants only if needed, keep all)
    avatars = {}
    used_mat_ids = set()

    def load_avatar(item):
        aid, meta = item
        try:
            d = fetch_json(f"{BASE}/avatar/{aid}")["data"]
        except Exception as e:
            print(f"  WARN avatar {aid} ({meta.get('name')}): {e}", file=sys.stderr)
            return None
        promote = []
        for p in (d.get("upgrade", {}).get("promote") or []):
            if p.get("promoteLevel", 0) == 0:
                continue
            cost_items = {str(k): int(v) for k, v in (p.get("costItems") or {}).items()}
            used_mat_ids.update(cost_items.keys())
            promote.append({
                "level": int(p.get("unlockMaxLevel", 0)),
                "mora": int(p.get("coinCost", 0)),
                "items": cost_items,
            })

        talent_promote = {}
        talent_obj = d.get("talent") or {}
        # Pick the first combat talent that has promote costs (normal attack)
        sample_talent = None
        for tk in sorted(talent_obj.keys(), key=lambda x: int(x) if x.isdigit() else 99):
            t = talent_obj[tk]
            if isinstance(t, dict) and t.get("promote") and "2" in t["promote"]:
                sample_talent = t
                break
        if sample_talent:
            for lv, tp in sample_talent["promote"].items():
                if not lv.isdigit() or int(lv) < 2 or int(lv) > 10:
                    continue
                ci = {str(k): int(v) for k, v in (tp.get("costItems") or {}).items()}
                used_mat_ids.update(ci.keys())
                talent_promote[str(lv)] = {
                    "mora": int(tp.get("coinCost", 0)),
                    "items": ci,
                }

        # Extract talent book icon/id & weekly boss if present for fast preview
        return str(aid), {
            "id": str(aid),
            "name": d.get("name") or meta.get("name") or "",
            "route": d.get("route") or meta.get("route") or "",
            "rank": int(d.get("rank") or meta.get("rank") or 4),
            "element": d.get("element") or meta.get("element") or "",
            "weaponType": d.get("weaponType") or meta.get("weaponType") or "",
            "region": d.get("region") or meta.get("region") or "",
            "icon": d.get("icon") or meta.get("icon") or "",
            "promote": promote,
            "talentPromote": talent_promote,
        }

    print("Fetching avatar details...")
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        for res in ex.map(load_avatar, avatar_list.items()):
            if res:
                avatars[res[0]] = res[1]
    print(f"Loaded {len(avatars)} avatars.")

    # Fetch all weapon details (only 3★, 4★, 5★ + 1/2★ in case)
    weapons = {}
    def load_weapon(item):
        wid, meta = item
        try:
            d = fetch_json(f"{BASE}/weapon/{wid}")["data"]
        except Exception as e:
            print(f"  WARN weapon {wid} ({meta.get('name')}): {e}", file=sys.stderr)
            return None
        promote = []
        for p in (d.get("upgrade", {}).get("promote") or []):
            if p.get("promoteLevel", 0) == 0:
                continue
            cost_items = {str(k): int(v) for k, v in (p.get("costItems") or {}).items()}
            used_mat_ids.update(cost_items.keys())
            promote.append({
                "level": int(p.get("unlockMaxLevel", 0)),
                "mora": int(p.get("coinCost", 0)),
                "items": cost_items,
            })
        return str(wid), {
            "id": str(wid),
            "name": d.get("name") or meta.get("name") or "",
            "route": d.get("route") or meta.get("route") or "",
            "rank": int(d.get("rank") or meta.get("rank") or 4),
            "type": d.get("type") or meta.get("type") or "",
            "icon": d.get("icon") or meta.get("icon") or "",
            "promote": promote,
        }

    print("Fetching weapon details...")
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        for res in ex.map(load_weapon, weapon_list.items()):
            if res:
                weapons[res[0]] = res[1]
    print(f"Loaded {len(weapons)} weapons.")

    # Fetch material details for all referenced materials
    print(f"Fetching {len(used_mat_ids)} referenced materials...")
    materials = {}
    def load_mat(mid):
        meta = mat_list.get(str(mid), {})
        try:
            d = fetch_json(f"{BASE}/material/{mid}")["data"]
        except Exception as e:
            print(f"  WARN mat {mid}: {e}", file=sys.stderr)
            return str(mid), {
                "id": str(mid),
                "name": meta.get("name") or f"Mat {mid}",
                "rank": int(meta.get("rank") or 1),
                "icon": meta.get("icon") or f"UI_ItemIcon_{mid}",
                "category": "other",
                "domainName": "",
                "days": [],
                "sourceText": "",
                "monsters": [],
                "gather": [],
            }
        cat = classify_material(mid, d)
        domain_name, days, drop_sources, gather_sources = parse_source_info(d.get("source"))
        monsters = []
        seen_m = set()
        if cat in ("world_boss", "weekly_boss", "enemy_drop"):
            for ds in drop_sources:
                for m in match_monsters(ds, entries, by_norm, cat):
                    key = m["icon"] or m["name"]
                    if key not in seen_m:
                        seen_m.add(key)
                        monsters.append(m)
        source_text = "; ".join(drop_sources) if drop_sources else ("; ".join(gather_sources) if gather_sources else domain_name)
        return str(mid), {
            "id": str(mid),
            "name": d.get("name") or meta.get("name") or "",
            "rank": int(d.get("rank") or meta.get("rank") or 1),
            "icon": d.get("icon") or meta.get("icon") or f"UI_ItemIcon_{mid}",
            "category": cat,
            "domainName": domain_name,
            "days": days,
            "sourceText": source_text,
            "monsters": monsters,
            "gather": gather_sources,
        }

    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        for mid, mobj in ex.map(load_mat, sorted(used_mat_ids)):
            materials[mid] = mobj

    # Keep a tiny dictionary of boss/weekly icons for quick lookup if needed
    os.makedirs(os.path.dirname(OUT_FILE), exist_ok=True)
    catalog = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "avatars": avatars,
        "weapons": weapons,
        "materials": materials,
    }
    with open(OUT_FILE, "w", encoding="utf-8") as f:
        json.dump(catalog, f, ensure_ascii=False, separators=(",", ":"))
    size_kb = os.path.getsize(OUT_FILE) / 1024
    print(f"Saved {OUT_FILE} ({size_kb:.1f} KB) with {len(avatars)} avatars, {len(weapons)} weapons, {len(materials)} materials.")

if __name__ == "__main__":
    main()