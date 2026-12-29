// Bộ dựng tuyến farm: tối ưu thứ tự ghé các điểm, tự quyết định đi bộ hay dịch chuyển (teleport).
// Toạ độ là toạ độ game (cùng hệ với x_pos / y_pos của bản đồ), đơn vị ~ mét.

export type RoutePoint = { id: number; x: number; y: number; labelId: number };
export type Waypoint = { id: number; x: number; y: number; labelId: number };
export type XY = { x: number; y: number };

export type RouteOptions = {
  /** tốc độ di chuyển trung bình (đơn vị/giây) */
  speed: number;
  /** thời gian một lần dịch chuyển (giây, gồm cả màn hình loading) */
  teleportSeconds: number;
  useTeleport: boolean;
  /** vị trí hiện tại/điểm bắt đầu; không có thì giả định dịch chuyển tới điểm đầu tiên */
  start?: XY | null;
};

export type RouteLeg = {
  from: XY;
  to: XY;
  mode: "walk" | "teleport";
  /** điểm dịch chuyển dùng cho chặng này (nếu mode = teleport) */
  waypoint?: Waypoint;
  /** quãng đường đi bộ thực sự của chặng */
  walk: number;
  seconds: number;
};

export type RouteResult = {
  stops: RoutePoint[];
  legs: RouteLeg[];
  totalSeconds: number;
  walkDistance: number;
  teleports: number;
};

const dist = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);

export function nearestWaypoint(p: XY, waypoints: Waypoint[]): { wp: Waypoint; d: number } | null {
  let best: Waypoint | null = null;
  let bd = Infinity;
  for (const w of waypoints) {
    const dx = w.x - p.x;
    const dy = w.y - p.y;
    const d = dx * dx + dy * dy;
    if (d < bd) {
      bd = d;
      best = w;
    }
  }
  return best ? { wp: best, d: Math.sqrt(bd) } : null;
}

export function emptyRoute(): RouteResult {
  return { stops: [], legs: [], totalSeconds: 0, walkDistance: 0, teleports: 0 };
}

/** Tối đa số điểm xử lý trong một tuyến (ma trận chi phí n×n) */
export const MAX_ROUTE_POINTS = 400;

export function planRoute(points: RoutePoint[], waypoints: Waypoint[], opts: RouteOptions): RouteResult {
  const pts = points.slice(0, MAX_ROUTE_POINTS);
  const n = pts.length;
  if (n === 0) return emptyRoute();

  const v = Math.max(0.5, opts.speed);
  const tp = opts.teleportSeconds;
  const useTp = opts.useTeleport && waypoints.length > 0;

  // Khoảng cách tới điểm dịch chuyển gần nhất của từng điểm
  const near = pts.map((p) => (useTp ? nearestWaypoint(p, waypoints) : null));
  const tpArrive = (i: number) => (near[i] ? tp + near[i]!.d / v : Infinity);

  // Ma trận chi phí bất đối xứng: cost[a*n+b] = giây đi từ a tới b
  const cost = new Float32Array(n * n);
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      if (a === b) continue;
      const walk = dist(pts[a], pts[b]) / v;
      cost[a * n + b] = Math.min(walk, tpArrive(b));
    }
  }
  const startCost = (b: number): number => {
    if (opts.start) return Math.min(dist(opts.start, pts[b]) / v, tpArrive(b));
    return useTp ? tpArrive(b) : 0;
  };

  // 1) Nearest neighbour từ điểm có chi phí xuất phát thấp nhất
  const used = new Uint8Array(n);
  const order: number[] = [];
  let cur = 0;
  let bestStart = Infinity;
  for (let i = 0; i < n; i++) {
    const c = startCost(i);
    if (c < bestStart) {
      bestStart = c;
      cur = i;
    }
  }
  used[cur] = 1;
  order.push(cur);
  while (order.length < n) {
    let nxt = -1;
    let nc = Infinity;
    for (let j = 0; j < n; j++) {
      if (used[j]) continue;
      const c = cost[cur * n + j];
      if (c < nc) {
        nc = c;
        nxt = j;
      }
    }
    used[nxt] = 1;
    order.push(nxt);
    cur = nxt;
  }

  // 2) 2-opt (đảo đoạn) với chi phí bất đối xứng, tính delta O(1) bằng tổng tiền tố
  const deadline = Date.now() + 400;
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 60 && Date.now() < deadline) {
    improved = false;
    const F = new Float64Array(n);
    const R = new Float64Array(n);
    for (let k = 1; k < n; k++) {
      F[k] = F[k - 1] + cost[order[k - 1] * n + order[k]];
      R[k] = R[k - 1] + cost[order[k] * n + order[k - 1]];
    }
    outer: for (let i = 0; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        const before = i === 0 ? startCost(order[0]) : cost[order[i - 1] * n + order[i]];
        const after = i === 0 ? startCost(order[j]) : cost[order[i - 1] * n + order[j]];
        const tailOld = j < n - 1 ? cost[order[j] * n + order[j + 1]] : 0;
        const tailNew = j < n - 1 ? cost[order[i] * n + order[j + 1]] : 0;
        const oldCost = before + (F[j] - F[i]) + tailOld;
        const newCost = after + (R[j] - R[i]) + tailNew;
        if (newCost + 1e-3 < oldCost) {
          let a = i;
          let b = j;
          while (a < b) {
            const t = order[a];
            order[a] = order[b];
            order[b] = t;
            a++;
            b--;
          }
          improved = true;
          break outer;
        }
      }
    }
  }

  // 3) Dựng các chặng
  const stops = order.map((i) => pts[i]);
  const legs: RouteLeg[] = [];
  let totalSeconds = 0;
  let walkDistance = 0;
  let teleports = 0;

  let prev: XY | null = opts.start ?? null;
  for (let k = 0; k < stops.length; k++) {
    const to = stops[k];
    const idx = order[k];
    const walkSec = prev ? dist(prev, to) / v : Infinity;
    const arrive = tpArrive(idx);
    if (!prev && !useTp) {
      // điểm đầu tiên, không biết vị trí: coi như đã ở đó
      legs.push({ from: { x: to.x, y: to.y }, to: { x: to.x, y: to.y }, mode: "walk", walk: 0, seconds: 0 });
    } else if (prev && walkSec <= arrive) {
      const d = dist(prev, to);
      legs.push({ from: prev, to, mode: "walk", walk: d, seconds: walkSec });
      walkDistance += d;
      totalSeconds += walkSec;
    } else {
      const wp = near[idx]!.wp;
      const d = near[idx]!.d;
      legs.push({
        from: prev ?? { x: wp.x, y: wp.y },
        to,
        mode: "teleport",
        waypoint: wp,
        walk: d,
        seconds: arrive,
      });
      walkDistance += d;
      totalSeconds += arrive;
      teleports++;
    }
    prev = to;
  }

  return { stops, legs, totalSeconds, walkDistance, teleports };
}

export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s} giây`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m < 60) return r ? `${m} phút ${r}s` : `${m} phút`;
  const h = Math.floor(m / 60);
  return `${h} giờ ${m % 60} phút`;
}

/** Tổng quãng đường và thời gian của một tuyến (đã tối ưu) */
export function routeDistance(r: RouteResult): number {
  return r.legs.reduce((s, l) => s + l.walk, 0);
}

/**
 * Chia điểm thành các cụm theo vùng địa lý (đệ quy cắt đôi theo trục dài nhất).
 * Mỗi cụm không quá `maxPer` điểm và các cụm không chồng lấn nhau.
 */
export function clusterByRegion(points: RoutePoint[], maxPer: number): RoutePoint[][] {
  if (points.length <= maxPer) return points.length ? [points.slice()] : [];
  let x1 = Infinity;
  let x2 = -Infinity;
  let y1 = Infinity;
  let y2 = -Infinity;
  for (const p of points) {
    if (p.x < x1) x1 = p.x;
    if (p.x > x2) x2 = p.x;
    if (p.y < y1) y1 = p.y;
    if (p.y > y2) y2 = p.y;
  }
  const useX = x2 - x1 >= y2 - y1;
  const sorted = points.slice().sort((a, b) => (useX ? a.x - b.x : a.y - b.y));
  const mid = Math.floor(sorted.length / 2);
  return [
    ...clusterByRegion(sorted.slice(0, mid), maxPer),
    ...clusterByRegion(sorted.slice(mid), maxPer),
  ];
}

export type TripCluster = {
  index: number;
  cx: number;
  cy: number;
  result: RouteResult;
};

export type Trip = {
  clusters: TripCluster[];
  stops: RoutePoint[];
  legs: RouteLeg[];
  totalSeconds: number;
  walkDistance: number;
  teleports: number;
};

export function emptyTrip(): Trip {
  return { clusters: [], stops: [], legs: [], totalSeconds: 0, walkDistance: 0, teleports: 0 };
}

/**
 * Dựng một "tuyến theo vùng": chia điểm thành cụm theo vùng, xếp cụm theo thứ tự
 * gần nhau (bắt đầu từ `start` hoặc cụm gần tâm nhất), rồi tối ưu đường đi trong
 * từng cụm và nối cụm sau bắt đầu từ điểm cuối của cụm trước.
 */
export function planTrip(
  points: RoutePoint[],
  waypoints: Waypoint[],
  opts: RouteOptions,
  maxPerCluster: number,
): Trip {
  if (points.length === 0) return emptyTrip();
  const clusters = clusterByRegion(points, Math.max(4, maxPerCluster));
  if (clusters.length === 0) return emptyTrip();

  const centroid = (c: RoutePoint[]) => {
    let sx = 0;
    let sy = 0;
    for (const p of c) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / c.length, y: sy / c.length };
  };
  const centers = clusters.map(centroid);

  // Sắp xếp cụm theo kiểu "đi dần": luôn chọn cụm gần vị trí hiện tại nhất
  const order: number[] = [];
  const used = new Array<boolean>(clusters.length).fill(false);
  let cur: XY = opts.start ?? centers[0];
  while (order.length < clusters.length) {
    let best = -1;
    let bd = Infinity;
    for (let i = 0; i < clusters.length; i++) {
      if (used[i]) continue;
      const d = (centers[i].x - cur.x) ** 2 + (centers[i].y - cur.y) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    used[best] = true;
    order.push(best);
    cur = centers[best];
  }

  const trip: Trip = emptyTrip();
  let prevLast: XY | null = opts.start ?? null;
  order.forEach((ci, idx) => {
    const res = planRoute(clusters[ci], waypoints, { ...opts, start: prevLast });
    const last = res.stops[res.stops.length - 1];
    trip.clusters.push({ index: idx, cx: centers[ci].x, cy: centers[ci].y, result: res });
    trip.stops.push(...res.stops);
    trip.legs.push(...res.legs);
    trip.totalSeconds += res.totalSeconds;
    trip.walkDistance += res.walkDistance;
    trip.teleports += res.teleports;
    prevLast = last ? { x: last.x, y: last.y } : prevLast;
  });
  return trip;
}