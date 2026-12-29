#!/usr/bin/env python3
"""
Đồng bộ dữ liệu Bản Đồ Tương Tác Teyvat chính thức (HoYoLAB, tiếng Việt) vào project:

  public/map/meta.json      cấu hình tile (origin, total_size, zoom, map_version)
  public/map/labels.json    cây danh mục + số điểm + tên icon
  public/map/points.json    toàn bộ tọa độ điểm theo nhãn  {labelId: [[id, x, y], ...]}
  public/map/anchors.json   vùng/khu vực (hộp bao) dùng để gọi tên khu vực của từng điểm
  public/map/icons/<id>.<ext>   icon của từng nhãn (chạy offline)
  src/data/map-labels.json  bản sao labels (server dùng để liên kết nhiệm vụ <-> nhãn bản đồ)
  src/data/map-meta.json    bản sao meta (server dùng cho proxy tile)

Chạy lại bất cứ lúc nào để cập nhật điểm mới theo từng phiên bản game.
"""
import concurrent.futures
import json
import os
import sys
import time
import urllib.parse
import urllib.request

BASE = "https://sg-public-api-static.hoyolab.com/common/map_user/ys_obc/v1/map"
MAP_ID = 2
LANG = "vi-vn"
HEADERS = {"User-Agent": "Mozilla/5.0 (GenshinFarmManager/3.0)"}
OUT_PUBLIC = "public/map"
OUT_ICONS = os.path.join(OUT_PUBLIC, "icons")
OUT_DATA = "src/data"


def fetch(url, retries=3, binary=False):
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=120) as r:
                raw = r.read()
            return raw if binary else json.loads(raw.decode("utf-8"))
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(0.8 * (attempt + 1))
    raise last


def api(ep):
    return fetch(f"{BASE}/{ep}?map_id={MAP_ID}&app_sn=ys_obc&lang={LANG}")["data"]


def ext_of(url):
    path = urllib.parse.urlparse(url).path
    ext = os.path.splitext(path)[1].lower().lstrip(".")
    return ext if ext in ("png", "webp", "jpg", "jpeg", "gif", "svg") else "png"


def main():
    os.makedirs(OUT_ICONS, exist_ok=True)
    os.makedirs(OUT_DATA, exist_ok=True)

    print("Tải thông tin map...")
    info = api("info")["info"]
    v2 = info["detail_v2"]
    meta = {
        "mapId": MAP_ID,
        "mapVersion": v2["map_version"],
        "origin": v2["origin"],
        "totalSize": v2["total_size"],
        "minZoom": v2["min_zoom"],
        "maxZoom": v2["max_zoom"],
        "padding": v2["padding"],
        "originalSize": v2["original_map_size"],
        "tileBase": "https://act-webstatic.hoyoverse.com/map_manage/map/",
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }

    print("Tải cây danh mục...")
    tree = api("label/tree")["tree"]

    print("Tải danh sách điểm (~22MB)...")
    pdata = api("point/list")
    point_list = pdata["point_list"]
    label_list = {l["id"]: l for l in pdata["label_list"]}

    by_label = {}
    skipped_layers = 0
    for p in point_list:
        if p.get("z_level", 0) != 0:
            skipped_layers += 1
            continue
        by_label.setdefault(p["label_id"], []).append(
            [p["id"], int(round(p["x_pos"])), int(round(p["y_pos"]))]
        )

    groups = []
    labels = {}
    for top in tree:
        child_ids = []
        for c in top.get("children") or []:
            cid = c["id"]
            pts = by_label.get(cid)
            if not pts:
                continue
            src = label_list.get(cid, {})
            icon = c.get("icon") or src.get("icon") or ""
            labels[cid] = {
                "id": cid,
                "n": (c.get("name") or src.get("name") or "").strip(),
                "p": top["id"],
                "c": len(pts),
                "it": src.get("item_id") or 0,
                "r": src.get("rec_refresh_hour") or 0,
                "e": ext_of(icon) if icon else "",
                "u": icon,
            }
            child_ids.append(cid)
        if child_ids:
            groups.append({"id": top["id"], "name": top["name"], "children": child_ids})

    print("Tải vùng/khu vực (anchors)...")
    anchors = []

    def walk(nodes, depth, parent):
        for n in nodes:
            anchors.append(
                {
                    "id": int(n["id"]),
                    "name": n["name"],
                    "d": depth,
                    "p": parent,
                    "x1": n["l_x"],
                    "y1": n["l_y"],
                    "x2": n["r_x"],
                    "y2": n["r_y"],
                }
            )
            walk(n.get("children") or [], depth + 1, int(n["id"]))

    walk(api("map_anchor/list")["list"], 0, 0)

    # Ghi file (tách icon URL khỏi labels.json phía client để file gọn)
    labels_client = {str(k): {kk: vv for kk, vv in v.items() if kk != "u"} for k, v in labels.items()}
    labels_json = {"groups": groups, "labels": labels_client}
    with open(os.path.join(OUT_PUBLIC, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False)
    with open(os.path.join(OUT_PUBLIC, "labels.json"), "w", encoding="utf-8") as f:
        json.dump(labels_json, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(OUT_PUBLIC, "points.json"), "w", encoding="utf-8") as f:
        json.dump(
            {"v": 1, "labels": {str(k): v for k, v in by_label.items() if k in labels}},
            f,
            separators=(",", ":"),
        )
    with open(os.path.join(OUT_PUBLIC, "anchors.json"), "w", encoding="utf-8") as f:
        json.dump(anchors, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(OUT_DATA, "map-labels.json"), "w", encoding="utf-8") as f:
        json.dump(labels_json, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(OUT_DATA, "map-meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False)

    total_pts = sum(len(v) for k, v in by_label.items() if k in labels)
    print(f"Nhãn: {len(labels)} | Nhóm: {len(groups)} | Điểm: {total_pts} (bỏ {skipped_layers} điểm tầng hầm) | Vùng: {len(anchors)}")

    # Icon từng nhãn
    print("Tải icon nhãn...")
    todo = [(cid, l["u"], l["e"]) for cid, l in labels.items() if l["u"]]
    ok = 0
    fail = []

    def dl(item):
        cid, url, ext = item
        dest = os.path.join(OUT_ICONS, f"{cid}.{ext}")
        if os.path.exists(dest) and os.path.getsize(dest) > 50:
            return True, cid
        try:
            data = fetch(url, binary=True)
            with open(dest, "wb") as fh:
                fh.write(data)
            return True, cid
        except Exception as e:  # noqa: BLE001
            return False, f"{cid}: {e}"

    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as ex:
        for good, info_ in ex.map(dl, todo):
            if good:
                ok += 1
            else:
                fail.append(info_)
    print(f"Icon: {ok}/{len(todo)} OK, lỗi {len(fail)}")
    if fail:
        print(fail[:8], file=sys.stderr)

    # Đóng gói toạ độ thành file nhị phân để web nạp nhanh hơn
    print("Đóng gói points.bin...")
    import subprocess
    subprocess.run(["node", "scripts/build-map-bin.mjs"], check=True)


if __name__ == "__main__":
    main()