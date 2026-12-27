/**
 * @description 给关系图里的人排座位：头像和名字不叠，线少交叉、不从别人身上穿过，有关系的两个人之间留得下线和关系词
 * @description 纯计算，不碰页面；一小段一小段地算，算的时候页面不会卡住
 */

const WEIGHT = { cross: 26, through: 118, overlap: 260, shy: 700, length: 0.12, short: 1.3, angle: 0.07, you: 0.6 };

/**
 * @param {Object} o
 * @param {number[][][]} o.boxes 每个人占的方框（头像、名字、角标），坐标相对这个人的位置
 * @param {{ a: number, b: number, room?: number[] }[]} o.links 要画的线；room 是关系词的宽高 [一行宽, 一行高, 两行宽, 两行高]，没有就是 0
 * @param {number[]} o.region 能站人的范围 [左, 上, 右, 下]
 * @param {(number[]|null)[]} [o.fixed] 固定不动的人
 * @param {(number[]|null)[]} [o.lanes] 每个人只能待的高度范围 [上, 下]
 * @param {(number|null)[]} [o.aim] 每个人最好待的高度
 * @param {number[]} [o.anchor] 线接在哪一点上，相对这个人的位置
 * @param {{ who: number, room: number[][] }} [o.you] 你是第几个，以及每个人和你之间那个词的宽高
 * @param {(number[]|null)[]} [o.start] 上次的位置；给了就只做小调整，没给的人另找空位
 * @returns {{ run: (ms: number) => boolean, places: () => number[][], stats: () => Object }}
 */
export function createLayout(o) {
    const { boxes, links, region, tolerance = 34, gap = 4, minLength = 100, seed = 7 } = o;
    const [left, top, right, bottom] = region, [ax, ay] = o.anchor || [0, 0];
    const n = boxes.length, m = links.length, warm = !!o.start, leveled = !!(o.lanes || o.aim);
    let state = seed * 48271 % 2147483647 || 1;
    const random = () => (state = state * 16807 % 2147483647) / 2147483647;

    // 方框摊平，算得快
    const count = new Int32Array(n), box = new Float64Array(n * 12), outer = new Float64Array(n * 4);
    boxes.forEach((list, i) => {
        count[i] = Math.min(3, list.length);
        for (let u = 0; u < count[i]; u++) for (let k = 0; k < 4; k++) {
            const v = list[u][k];
            box[i * 12 + u * 4 + k] = v;
            if (!u || (k < 2 ? v < outer[i * 4 + k] : v > outer[i * 4 + k])) outer[i * 4 + k] = v;
        }
    });
    const A = Int32Array.from(links, l => l.a), B = Int32Array.from(links, l => l.b);
    const mine = boxes.map(() => []);
    links.forEach((l, e) => { mine[l.a].push(e); mine[l.b].push(e); });
    const me = o.you?.who ?? -1;

    const X = new Float64Array(n), Y = new Float64Array(n);
    const fixed = i => o.fixed?.[i];
    const clampX = (i, v) => Math.min(right - outer[i * 4 + 2], Math.max(left - outer[i * 4], v));
    const clampY = (i, v) => Math.min(bottom - outer[i * 4 + 3], Math.max(top - outer[i * 4 + 1], v));
    const free = [];
    for (let i = 0; i < n; i++) if (!fixed(i)) free.push(i);

    // ---- 每一项的代价
    // 两个人离得近：有空地就站开一点（人越少越要紧），方框叠住了罚得很重
    const roomy = Math.min(210, 1.15 * Math.sqrt((right - left) * (bottom - top) / n)), shy = WEIGHT.shy / n;
    const overlap = (i, x, y, j) => {
        const dx = X[j] - x, dy = Y[j] - y, p = i * 4, q = j * 4, d2 = dx * dx + dy * dy;
        let c = 0;
        if (d2 < roomy * roomy) { const v = 1 - Math.sqrt(d2) / roomy; c = v * v * shy; }
        if (dx + outer[q] - outer[p + 2] >= gap || outer[p] - dx - outer[q + 2] >= gap || dy + outer[q + 1] - outer[p + 3] >= gap || outer[p + 1] - dy - outer[q + 3] >= gap) return c;
        for (let u = i * 12, U = u + count[i] * 4; u < U; u += 4) for (let v = j * 12, V = v + count[j] * 4; v < V; v += 4) {
            const w = Math.min(box[u + 2], dx + box[v + 2]) - Math.max(box[u], dx + box[v]) + gap;
            if (w <= 0) continue;
            const h = Math.min(box[u + 3], dy + box[v + 3]) - Math.max(box[u + 1], dy + box[v + 1]) + gap;
            if (h > 0) c += WEIGHT.overlap * (0.25 + Math.min(w, h) * 0.06);
        }
        return c;
    };
    // 线从第 k 个人身上穿过多长
    const through = (x0, y0, x1, y1, px, py, k) => {
        const q = k * 4;
        if (Math.max(x0, x1) < px + outer[q] - 3 || Math.min(x0, x1) > px + outer[q + 2] + 3 || Math.max(y0, y1) < py + outer[q + 1] - 2 || Math.min(y0, y1) > py + outer[q + 3] + 2) return 0;
        const dx = x1 - x0, dy = y1 - y0;
        let c = 0;
        for (let u = k * 12, U = u + count[k] * 4; u < U; u += 4) {
            const l = px + box[u] - 3 - x0, t = py + box[u + 1] - 2 - y0, r = px + box[u + 2] + 3 - x0, b = py + box[u + 3] + 2 - y0;
            let t0 = 0, t1 = 1;
            if (dx) { const p = l / dx, s = r / dx; t0 = Math.max(t0, Math.min(p, s)); t1 = Math.min(t1, Math.max(p, s)); } else if (l > 0 || r < 0) continue;
            if (dy) { const p = t / dy, s = b / dy; t0 = Math.max(t0, Math.min(p, s)); t1 = Math.min(t1, Math.max(p, s)); } else if (t > 0 || b < 0) continue;
            if (t1 > t0) c += WEIGHT.through * (0.5 + (t1 - t0) * Math.sqrt(dx * dx + dy * dy) * 0.03);
        }
        return c;
    };
    const crossing = (x0, y0, x1, y1, f) => {
        const p = A[f], q = B[f], x2 = X[p], y2 = Y[p], x3 = X[q], y3 = Y[q], dx = x1 - x0, dy = y1 - y0;
        if ((dx * (y2 - y0) - dy * (x2 - x0) > 0) === (dx * (y3 - y0) - dy * (x3 - x0) > 0)) return 0;
        const ex = x3 - x2, ey = y3 - y2;
        return (ex * (y0 - y2) - ey * (x0 - x2) > 0) !== (ex * (y1 - y2) - ey * (x1 - x2) > 0) ? 1 : 0;
    };
    // 从一个人身上出来，走多远才离开他的头像和名字
    const leave = (i, ux, uy, pad) => {
        let far = 0;
        for (let u = i * 12, U = u + count[i] * 4; u < U; u += 4) {
            const l = box[u] - pad, t = box[u + 1] - pad, r = box[u + 2] + pad, b = box[u + 3] + pad;
            let t0 = 0, t1 = 1e9;
            if (ux > 1e-9 || ux < -1e-9) { const p = l / ux, s = r / ux; t0 = Math.max(t0, Math.min(p, s)); t1 = Math.min(t1, Math.max(p, s)); } else if (l > 0 || r < 0) continue;
            if (uy > 1e-9 || uy < -1e-9) { const p = t / uy, s = b / uy; t0 = Math.max(t0, Math.min(p, s)); t1 = Math.min(t1, Math.max(p, s)); } else if (t > 0 || b < 0) continue;
            if (t1 > t0 && t1 > far) far = t1;
        }
        return far;
    };
    // 两个人之间：线别太长，露出来的一段看得见，关系词放得下
    const span = (i, xi, yi, j, xj, yj, room, seen, weight) => {
        const dx = xj - xi, dy = yj - yi, L = Math.sqrt(dx * dx + dy * dy);
        let c = L * weight + (weight && L < minLength ? (minLength - L) * WEIGHT.short : 0);
        if (L > 240 || (!room && !(seen && L < 150))) return c;
        if (L < 1) return c + 300;
        const ux = dx / L, uy = dy / L, shown = L - leave(i, ux, uy, 0) - leave(j, -ux, -uy, 0);
        if (seen && shown < 28) c += 50 + (28 - shown) * 7;
        if (room) {
            const vx = Math.abs(ux) + 1e-6, vy = Math.abs(uy) + 1e-6;
            let need = room[0] > 0 ? Math.min(room[0] / vx, room[1] / vy) : 1e9;
            if (room[2] > 0) need = Math.min(need, room[2] / vx, room[3] / vy);
            if (shown < need - 3) c += (need - 3 - shown) * 2.2 + 6;
        }
        return c;
    };
    const lengthOf = e => span(A[e], X[A[e]], Y[A[e]], B[e], X[B[e]], Y[B[e]], links[e].room, !ax && !ay, WEIGHT.length);
    const youOf = i => (me < 0 || i === me || !o.you.room[i] ? 0 : span(i, X[i], Y[i], me, X[me], Y[me], o.you.room[i], false, 0) * WEIGHT.you);
    // 人少的时候往中间聚一点，别都贴着边
    const home = n < 12 ? 0.0009 : 0, midX = (left + right) / 2, midY = (top + bottom) / 2;
    const placeOf = (i, x, y) => {
        const lane = o.lanes?.[i], aim = o.aim?.[i];
        let c = home * ((x - midX) * (x - midX) + (leveled ? 0 : (y - midY) * (y - midY)));
        if (lane) { const d = Math.max(lane[0] - y, y - lane[1]); if (d > 0) c += d * d * 0.6 + 40; }
        if (aim !== null && aim !== undefined) { const d = Math.abs(y - aim) - tolerance; if (d > 0) c += d * d * 0.12; }
        return c;
    };
    // 同一个人身上的几根线别挤成一股
    const angles = new Float64Array(64);
    const fanOf = (i) => {
        const list = mine[i], k = Math.min(64, list.length);
        if (k < 2) return 0;
        for (let q = 0; q < k; q++) {
            const e = list[q], j = A[e] === i ? B[e] : A[e], v = Math.atan2(Y[j] - Y[i], X[j] - X[i]);
            let z = q;
            while (z > 0 && angles[z - 1] > v) { angles[z] = angles[z - 1]; z--; }
            angles[z] = v;
        }
        let c = 0;
        for (let q = 0; q < k; q++) {
            const d = ((q + 1 < k ? angles[q + 1] : angles[0] + 2 * Math.PI) - angles[q]) * 57.2958;
            if (d < 26) c += (26 - d) * (26 - d) * WEIGHT.angle;
        }
        return c;
    };

    // ---- 记住每一项，挪一个人时只重算和他有关的
    const lap = new Float64Array(n * n), lapSum = new Float64Array(n);
    const pass = new Float64Array(m * n), passLine = new Float64Array(m), passOver = new Float64Array(n);
    const cross = new Uint8Array(m * m), crossSum = new Int32Array(m);
    const len = new Float64Array(m), fan = new Float64Array(n), you = new Float64Array(n), spot = new Float64Array(n);
    const newLap = new Float64Array(n), newOver = new Float64Array(m);
    let most = 1;
    for (const list of mine) most = Math.max(most, list.length);
    const newPass = new Float64Array(most * n), newCross = new Uint8Array(most * m), newLen = new Float64Array(most);
    let total = 0;

    const refresh = () => {
        total = 0;
        lapSum.fill(0); passLine.fill(0); passOver.fill(0); crossSum.fill(0);
        for (let i = 0; i < n; i++) {
            for (let j = 0; j < i; j++) { const c = overlap(i, X[i], Y[i], j); lap[i * n + j] = lap[j * n + i] = c; lapSum[i] += c; lapSum[j] += c; total += c; }
            total += (spot[i] = placeOf(i, X[i], Y[i])) + (fan[i] = fanOf(i)) + (you[i] = youOf(i));
        }
        for (let e = 0; e < m; e++) {
            const x0 = X[A[e]] + ax, y0 = Y[A[e]] + ay, x1 = X[B[e]] + ax, y1 = Y[B[e]] + ay;
            for (let k = 0; k < n; k++) {
                const c = k === A[e] || k === B[e] ? 0 : through(x0, y0, x1, y1, X[k], Y[k], k);
                pass[e * n + k] = c; passLine[e] += c; passOver[k] += c; total += c;
            }
            for (let f = 0; f < e; f++) {
                const c = A[e] === A[f] || A[e] === B[f] || B[e] === A[f] || B[e] === B[f] ? 0 : crossing(X[A[e]], Y[A[e]], X[B[e]], Y[B[e]], f);
                cross[e * m + f] = cross[f * m + e] = c; crossSum[e] += c; crossSum[f] += c; total += c * WEIGHT.cross;
            }
            total += (len[e] = lengthOf(e));
        }
    };

    /** 把第 i 个人挪到 (x, y)；变差超过 limit 就不挪。返回变化量，没挪是 null */
    const move = (i, x, y, limit) => {
        const list = mine[i], k = list.length;
        let before = spot[i] + lapSum[i] + passOver[i] + fan[i] + you[i];
        for (let q = 0; q < k; q++) { const e = list[q], j = A[e] === i ? B[e] : A[e]; before += len[e] + crossSum[e] * WEIGHT.cross + passLine[e] + fan[j]; }
        if (i === me) for (let j = 0; j < n; j++) before += you[j];
        const stop = before + limit;
        const newSpot = placeOf(i, x, y);
        let c = newSpot, sumLap = 0, sumOver = 0;
        if (c > stop) return null;
        for (let j = 0; j < n; j++) { const v = j === i ? 0 : overlap(i, x, y, j); newLap[j] = v; sumLap += v; }
        c += sumLap;
        if (c > stop) return null;
        const oldX = X[i], oldY = Y[i];
        X[i] = x; Y[i] = y;
        const back = () => { X[i] = oldX; Y[i] = oldY; return null; };
        for (let q = 0; q < k; q++) c += (newLen[q] = lengthOf(list[q]));
        if (c > stop) return back();
        for (let e = 0; e < m; e++) {
            const v = A[e] === i || B[e] === i ? 0 : through(X[A[e]] + ax, Y[A[e]] + ay, X[B[e]] + ax, Y[B[e]] + ay, x, y, i);
            newOver[e] = v; sumOver += v;
        }
        c += sumOver;
        if (c > stop) return back();
        for (let q = 0; q < k; q++) {
            const e = list[q], a = A[e], b = B[e], x0 = X[a], y0 = Y[a], x1 = X[b], y1 = Y[b];
            for (let f = 0; f < m; f++) {
                const p = A[f], s = B[f], v = p === a || p === b || s === a || s === b ? 0 : crossing(x0, y0, x1, y1, f);
                newCross[q * m + f] = v; c += v * WEIGHT.cross;
            }
            if (c > stop) return back();
            for (let j = 0; j < n; j++) { const v = j === a || j === b ? 0 : through(x0 + ax, y0 + ay, x1 + ax, y1 + ay, X[j], Y[j], j); newPass[q * n + j] = v; c += v; }
            if (c > stop) return back();
        }
        let fans = fanOf(i), yours = i === me ? 0 : youOf(i);
        const ownFan = fans, ownYou = yours;
        for (let q = 0; q < k; q++) { const e = list[q]; fans += fanOf(A[e] === i ? B[e] : A[e]); }
        if (i === me) for (let j = 0; j < n; j++) yours += youOf(j);
        c += fans + yours;
        if (c > stop) return back();

        spot[i] = newSpot; fan[i] = ownFan;
        if (i === me) for (let j = 0; j < n; j++) you[j] = youOf(j); else you[i] = ownYou;
        for (let j = 0; j < n; j++) { const v = newLap[j]; lapSum[j] += v - lap[j * n + i]; lap[i * n + j] = lap[j * n + i] = v; }
        lapSum[i] = sumLap;
        for (let e = 0; e < m; e++) if (A[e] !== i && B[e] !== i) { passLine[e] += newOver[e] - pass[e * n + i]; pass[e * n + i] = newOver[e]; }
        passOver[i] = sumOver;
        for (let q = 0; q < k; q++) {
            const e = list[q];
            len[e] = newLen[q];
            fan[A[e] === i ? B[e] : A[e]] = fanOf(A[e] === i ? B[e] : A[e]);
            let sum = 0, line = 0;
            for (let f = 0; f < m; f++) { const v = newCross[q * m + f]; if (v !== cross[e * m + f]) { crossSum[f] += v - cross[e * m + f]; cross[e * m + f] = cross[f * m + e] = v; } sum += v; }
            crossSum[e] = sum;
            for (let j = 0; j < n; j++) { const v = newPass[q * n + j]; passOver[j] += v - pass[e * n + j]; pass[e * n + j] = v; line += v; }
            passLine[e] = line;
        }
        total += c - before;
        return c - before;
    };

    const aimOf = i => o.aim?.[i] ?? null;
    const laneY = i => { const [y0, y1] = o.lanes?.[i] || [top, bottom]; return aimOf(i) ?? y0 + random() * (y1 - y0); };
    /** 起点：随机撒很多次，每次让有关系的人互相拉近，挑线交叉最少的几种 */
    function* guess(tries, best, share) {
        const began = clock();
        const near = boxes.map(() => []), on = [], far = new Float64Array(n * n);
        links.forEach(l => { near[l.a].push(l.b); near[l.b].push(l.a); });
        for (let i = 0; i < n; i++) if (near[i].length && !fixed(i)) on.push(i);
        let widest = 1;
        for (const s of on) {
            const seen = new Set([s]), queue = [s];
            for (const v of queue) for (const w of near[v]) if (!seen.has(w) && !fixed(w)) { seen.add(w); far[s * n + w] = far[s * n + v] + 1; widest = Math.max(widest, far[s * n + w]); queue.push(w); }
        }
        const unit = leveled ? 105 : 1, k = on.length;
        const want = new Float64Array(k * k), pull = new Float64Array(k * k), hub = new Float64Array(k);
        on.forEach((i, p) => on.forEach((j, q) => {
            if (p === q) return;
            const d = far[i * n + j] || widest + 1;
            want[p * k + q] = d * unit; pull[p * k + q] = 1 / (d * d); hub[p] += 1 / (d * d);
        }));
        // 有高度要求的人只在自己那一层里上下动
        const range = i => (aimOf(i) !== null ? [aimOf(i) - tolerance, aimOf(i) + tolerance] : o.lanes?.[i] || [top, bottom]);
        const high = on.map(i => range(i)[0]), low = on.map(i => range(i)[1]);
        const at = new Int32Array(n);
        on.forEach((i, p) => { at[i] = p; });
        const lines = links.filter(l => near[l.a].length && !fixed(l.a) && !fixed(l.b)).map(l => [at[l.a], at[l.b]]);
        for (let t = 0; t < tries && clock() - began < share; t++) {
            yield;
            const x = new Float64Array(k), y = new Float64Array(k);
            on.forEach((i, p) => { x[p] = leveled ? left + random() * (right - left) : random() * 3; y[p] = leveled ? laneY(i) : random() * 3; });
            for (let round = 0; round < 30 && k > 1; round++) for (let p = 0; p < k; p++) {
                let sx = 0, sy = 0;
                for (let q = 0; q < k; q++) {
                    if (q === p) continue;
                    const dx = x[p] - x[q], dy = y[p] - y[q], z = want[p * k + q] / (Math.sqrt(dx * dx + dy * dy) || 1e-3), w = pull[p * k + q];
                    sx += w * (x[q] + dx * z); sy += w * (y[q] + dy * z);
                }
                x[p] = leveled ? Math.min(right - 30, Math.max(left + 30, sx / hub[p])) : sx / hub[p];
                y[p] = leveled ? Math.min(low[p], Math.max(high[p], sy / hub[p])) : sy / hub[p];
            }
            const worst = best.length < 4 ? Infinity : best[best.length - 1].c;
            let c = 0;
            for (let e = 0; e < lines.length && c < worst; e++) {
                const [a, b] = lines[e], x0 = x[a], y0 = y[a], dx = x[b] - x0, dy = y[b] - y0;
                for (let f = 0; f < e; f++) {
                    const [p, q] = lines[f];
                    if (p === a || p === b || q === a || q === b) continue;
                    if ((dx * (y[p] - y0) - dy * (x[p] - x0) > 0) === (dx * (y[q] - y0) - dy * (x[q] - x0) > 0)) continue;
                    const ex = x[q] - x[p], ey = y[q] - y[p];
                    if ((ex * (y0 - y[p]) - ey * (x0 - x[p]) > 0) !== (ex * (y[b] - y[p]) - ey * (x[b] - x[p]) > 0)) c++;
                }
            }
            if (c >= worst) continue;
            best.push({ c, x, y });
            best.sort((u, v) => u.c - v.c);
            best.length = Math.min(4, best.length);
        }
        // 转成竖长的，再摊开到整块地方
        for (const b of best) {
            const { x, y } = b;
            if (!leveled) {
                let mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
                for (let p = 0; p < k; p++) { mx += x[p] / k; my += y[p] / k; }
                for (let p = 0; p < k; p++) { xx += (x[p] - mx) ** 2; yy += (y[p] - my) ** 2; xy += (x[p] - mx) * (y[p] - my); }
                const turn = Math.PI / 2 - 0.5 * Math.atan2(2 * xy, xx - yy), cos = Math.cos(turn), sin = Math.sin(turn);
                for (let p = 0; p < k; p++) { const u = x[p] - mx, v = y[p] - my; x[p] = u * cos - v * sin; y[p] = u * sin + v * cos; }
            }
            const spread = (v, lo, hi) => {
                const order = [...v.keys()].sort((p, q) => v[p] - v[q]), min = v[order[0]], size = v[order[k - 1]] - min || 1;
                order.forEach((p, r) => { v[p] = lo + (hi - lo) * (0.5 * (v[p] - min) / size + 0.5 * (k > 1 ? r / (k - 1) : 0.5)); });
            };
            spread(x, left + 32, right - 32);
            if (!leveled) spread(y, top + 20, bottom - 36);
            const places = boxes.map(() => null);
            on.forEach((i, p) => { places[i] = [x[p], y[p]]; });
            b.places = places;
        }
    }

    // ---- 慢慢降温：先敢走弯路，后来只做小调整
    const keepBest = { cost: Infinity, x: X.slice(), y: Y.slice() };
    function* settle(steps, heat, step, share) {
        const began = clock();
        for (let it = 0; it < steps;) {
            const u = Math.max(it / steps, (clock() - began) / share);
            if (u >= 1) break;
            const T = heat * Math.pow(0.02, u), s = step * Math.pow(0.05, u) + 1;
            for (let q = 0; q < 48; q++, it++) {
                const i = free[Math.floor(random() * free.length)], luck = -T * Math.log(random() || 1e-9), dice = random();
                if (dice < tune.swap && u < 0.7) {
                    // 两个人换位子
                    const j = free[Math.floor(random() * free.length)];
                    if (i === j) continue;
                    const xi = X[i], yi = Y[i], xj = X[j], yj = Y[j];
                    const d1 = move(i, clampX(i, xj), leveled ? yi : clampY(i, yj), Infinity), d2 = move(j, clampX(j, xi), leveled ? yj : clampY(j, yi), Infinity);
                    if (d1 + d2 > luck) { move(j, xj, yj, Infinity); move(i, xi, yi, Infinity); }
                    continue;
                }
                const jump = dice > 1 - tune.jump;
                const x = jump ? left + random() * (right - left) : X[i] + (random() - 0.5) * 2 * s;
                const y = jump ? (leveled ? Y[i] : top + random() * (bottom - top)) : Y[i] + (random() - 0.5) * 2 * s * (o.aim ? 0.5 : 1);
                move(i, clampX(i, x), clampY(i, y), luck);
            }
            if (u > 0.5 && total < keepBest.cost) { keepBest.cost = total; keepBest.x.set(X); keepBest.y.set(Y); }
            yield;
        }
        if (total < keepBest.cost) { keepBest.cost = total; keepBest.x.set(X); keepBest.y.set(Y); }
    }
    /** 摆好起点；没有起点的人（没有任何关系的，或新来的）找一块最空的地方 */
    const seat = (places) => {
        const later = [];
        for (let i = 0; i < n; i++) {
            const at = fixed(i) || places[i];
            X[i] = at ? at[0] : left - 4000 - i * 400;
            Y[i] = at ? at[1] : top;
            if (at && !fixed(i)) { X[i] = clampX(i, X[i]); Y[i] = clampY(i, Y[i]); }
            if (!at) later.push(i);
        }
        refresh();
        for (const i of later) {
            move(i, clampX(i, left + random() * (right - left)), clampY(i, laneY(i)), Infinity);
            for (let q = 0; q < 200; q++) move(i, clampX(i, left + random() * (right - left)), clampY(i, laneY(i)), 0);
        }
    };
    // 有高度要求的（深海、四季）更难解开，一开始要热一点
    const tune = { tries: leveled ? 500 : 250, starts: 4, rough: 400, fine: 1600, heat: leveled ? 100 : 60, heat2: leveled ? 100 : 40, swap: 0.05, jump: 0.05, ...o.tune };
    let spent = 0, since = 0, done = false;
    const clock = () => spent + (performance.now() - since);
    function* work() {
        const limit = o.limitMs || 1200;
        if (warm) {
            seat(o.start);
            yield* settle(500 * free.length, 10, 16, limit * 0.4);
        } else {
            const best = [], rough = [];
            yield* guess(tune.tries, best, limit * 0.2);
            // 几个起点各粗排一遍，最好的再细排
            for (const b of best.slice(0, tune.starts)) {
                seat(b.places);
                keepBest.cost = Infinity;
                yield* settle(tune.rough * free.length, tune.heat, 40, limit * 0.3 / tune.starts);
                rough.push({ cost: keepBest.cost, x: keepBest.x.slice(), y: keepBest.y.slice() });
            }
            rough.sort((u, v) => u.cost - v.cost);
            X.set(rough[0].x); Y.set(rough[0].y);
            refresh();
            keepBest.cost = Infinity;
            yield* settle(tune.fine * free.length, tune.heat2, 30, limit * 0.5);
        }
        X.set(keepBest.x); Y.set(keepBest.y);
        refresh();
    }
    const job = work();
    /** 算 ms 毫秒，返回算完了没有 */
    const run = (ms) => {
        since = performance.now();
        while (!done && performance.now() - since < ms) done = !!job.next().done;
        spent += performance.now() - since;
        return done;
    };
    return {
        run,
        places: () => Array.from({ length: n }, (_, i) => [Math.round(X[i] * 10) / 10, Math.round(Y[i] * 10) / 10]),
        stats: () => {
            let crossings = 0, hits = 0, laps = 0;
            for (let e = 0; e < m; e++) { crossings += crossSum[e]; for (let k = 0; k < n; k++) if (pass[e * n + k] > 0) hits++; }
            for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) if (lap[i * n + j] >= WEIGHT.overlap / 4) laps++;
            const hidden = links.filter((l, e) => { const L = Math.hypot(X[l.a] - X[l.b], Y[l.a] - Y[l.b]) || 1, ux = (X[l.b] - X[l.a]) / L, uy = (Y[l.b] - Y[l.a]) / L; return L - leave(l.a, ux, uy, 0) - leave(l.b, -ux, -uy, 0) < 20; }).length;
            return { crossings: crossings / 2, hits, laps, hidden, cost: Math.round(total), ms: Math.round(spent) };
        },
    };
}
