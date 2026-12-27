/**
 * @description 关系图新画法共用的台子：平时整张网都看得见；点人，线上出关系词；点线，只看这两个人
 * @description 画面宽固定 412，高看屏幕，整张按宽度缩放。每种样子只管自己的底、线、人和字（见 graphScenes.js）
 */

export const W = 412;
const clean = (v) => String(v ?? '').trim();

// ---------------------------------------------------------------- 画图小工具

export const f = (v) => Math.round(v * 10) / 10;
export const lerp = (a, b, u) => a + (b - a) * u;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/** 固定的随机数：同一张图每次画出来都一样 */
export const dice = (seed) => () => (seed = seed * 16807 % 2147483647) / 2147483647;

/** 一行字，(x, y) 是字的正中间。o：a 对齐，w 粗细，o 透明度，halo 描边颜色，hw 描边粗细，ff 字体，x 其他属性 */
export function text(x, y, s, size, fill, o = {}) {
    const more = `${o.ff ? ` font-family="${o.ff}"` : ''}${o.o === undefined ? '' : ` opacity="${o.o}"`}${o.halo ? ` paint-order="stroke" stroke="${o.halo}" stroke-width="${o.hw || 4}" stroke-linejoin="round"` : ''}${o.x ? ` ${o.x}` : ''}`;
    return `<text x="${f(x)}" y="${f(y + size * 0.36)}" font-size="${f(size)}" fill="${fill}" text-anchor="${o.a || 'middle'}" font-weight="${o.w || 500}"${more}>${esc(s)}</text>`;
}

/** 几行字，(x, y) 是整块的正中间 */
export const rows = (x, y, list, size, fill, o = {}) => list.map((s, k) => text(x, y + (k - (list.length - 1) / 2) * size * (o.lh || 1.14), s, size, fill, o)).join('');

/** 几行字里最宽的一行 */
export const widest = (list) => Math.max(...list.map(wide));

/** 小画布画的纹理，画过一次就记着 */
const painted = new Map();
export function texture(key, w, h, paint, type = 'image/png') {
    if (!painted.has(key)) {
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        paint(canvas.getContext('2d'), w, h);
        painted.set(key, canvas.toDataURL(type, 0.92));
        if (painted.size > 12) painted.delete(painted.keys().next().value);
    }
    return painted.get(key);
}

/** 纸面、胶片那种细颗粒 */
export const speck = (size, base, amount, seed) => texture(`speck-${base}-${amount}-${seed}`, size, size, (g) => {
    const r = dice(seed), d = g.createImageData(size, size);
    for (let k = 0; k < size * size * 4; k += 4) {
        const v = (r() - 0.5) * amount;
        for (let c = 0; c < 3; c++) d.data[k + c] = base[c] + v;
        d.data[k + 3] = 255;
    }
    g.putImageData(d, 0, 0);
}, 'image/jpeg');

// ---------------------------------------------------------------- 字和圈子

/** 占几个字宽：中文 1，字母数字按 0.56 */
export const wide = (text) => {
    let w = 0;
    for (const c of String(text ?? '')) w += c.codePointAt(0) < 0x2e80 ? 0.56 : 1;
    return w;
};

/** 从前面截到 max 个字宽；英文不从单词中间断开 */
const cut = (text, max) => {
    let w = 0, out = '';
    for (const c of text) {
        w += wide(c);
        if (w > max) return /[a-z]/i.test(c) && /\s/.test(out.trim()) ? out.replace(/\s+[a-z'’]*$/i, '') : out.trim();
        out += c;
    }
    return out;
};

/** 线上写的短关系词：放得下就原样，放不下取第一小句，还长就截断 */
export function brief(text, max = 10) {
    const t = clean(text).replace(/\s+/g, ' ');
    if (wide(t) <= max) return t;
    const first = t.split(/[，,。；;、/／|｜（(）)【】[\]：:\n]+/).map(clean).filter(Boolean)[0] || t;
    return wide(first) <= max + 1 ? first : `${cut(first, max - 1)}…`;
}

/** 折成两行：从中间断开，附近有空格或标点就断在那里 */
export function halve(text) {
    const chars = [...text], half = wide(text) / 2;
    let at = 1, best = Infinity, w = 0;
    for (let i = 1; i < chars.length; i++) {
        w += wide(chars[i - 1]);
        // 后半行最多比前半行短一点；断在空格、间隔号后面最好看
        const c = Math.abs(w - half) - (/[\s·・/／、，-]/.test(chars[i - 1]) ? 2 : 0) + (w < half ? 0.1 : 0);
        if (c < best) { best = c; at = i; }
    }
    return [chars.slice(0, at).join('').trim(), chars.slice(at).join('').trim()].filter(Boolean);
}

/**
 * 分圈子：彼此连线多、和外面连线少的人算一圈。从一人一圈开始，每次把最该合的两圈合起来，合不出更好的就停
 * @param {number} count 几个人
 * @param {{ a: number, b: number }[]} pairs
 * @returns {number[]} 每个人的圈子号，人多的圈子在前
 */
export function circles(count, pairs) {
    const group = Array.from({ length: count }, (_, i) => i), between = new Map(), size = group.map(() => 1), ends = group.map(() => 0);
    const key = (a, b) => (a < b ? a * count + b : b * count + a);
    for (const { a, b } of pairs) { ends[a]++; ends[b]++; between.set(key(a, b), (between.get(key(a, b)) || 0) + 1); }
    for (;;) {
        let best = 0, pick = null;
        for (const [k, n] of between) {
            const a = Math.floor(k / count), b = k % count, gain = n - ends[a] * ends[b] / (2 * pairs.length);
            if (gain > best + 1e-9) { best = gain; pick = [a, b]; }
        }
        if (!pick) break;
        const [a, b] = pick;
        for (const [k, n] of [...between]) {
            const x = Math.floor(k / count), y = k % count;
            if (x !== b && y !== b) continue;
            between.delete(k);
            const other = x === b ? y : x;
            if (other !== a) between.set(key(a, other), (between.get(key(a, other)) || 0) + n);
        }
        ends[a] += ends[b]; size[a] += size[b]; size[b] = 0;
        group.forEach((g, i) => { if (g === b) group[i] = a; });
    }
    const order = size.map((n, g) => [n, g]).filter(([n]) => n).sort((x, y) => y[0] - x[0] || x[1] - y[1]).map(([, g]) => g);
    return group.map(g => order.indexOf(g));
}

// ---------------------------------------------------------------- 数据整理成好画的样子

/** 人越少画得越大 */
const scaleOf = (count) => (count <= 5 ? 1.35 : count <= 10 ? 1.25 : count <= 16 ? 1.15 : count <= 32 ? 1 : 0.88);

/**
 * @param {ReturnType<import('../../core/graphData.js').collectPeople>} data
 * @param {string} myPicture 你的头像地址，没有就是空串
 */
export function cast(data, myPicture = '') {
    const { people, pairs, more } = data, n = people.length;
    const names = [...people.map(p => p.name), '你'];
    const split = new Map();
    const G = {
        n, me: n, more, people,
        all: names.map((_, i) => i),
        Z: scaleOf(n),
        name: i => names[i],
        /** 名字全写出来，长的折成两行 */
        rows: (i, max = 6) => {
            const key = `${i}-${max}`;
            if (!split.has(key)) split.set(key, wide(names[i]) <= max ? [names[i]] : halve(names[i]));
            return split.get(key);
        },
        initial: i => [...names[i]][0] || '',
        picture: i => (i === n ? myPicture : people[i].avatar),
        /** 好感：原样的数；没有就是 null */
        favour: i => people[i]?.favour ?? null,
        /** 好感压到 0 到 100，决定颜色和高低 */
        level: i => (people[i]?.favour === null || people[i]?.favour === undefined ? null : clamp(people[i].favour, 0, 100)),
        scored: people.some(p => p.favour !== null),
        circle: circles(n, pairs.filter(p => !p.times)),
        pairs: pairs.map(p => ({ ...p, word: p.times ? p.text : brief(p.text) })),
        yours: people.map(p => (p.relation ? brief(p.relation) : '')),
        short: people.map(p => (p.relation ? brief(p.relation, 6) : '')),
    };
    // 名字占的地方：top 是名字上沿，size 是字号；长名字的字小一点
    G.nameSize = (i, size, max) => Math.max(size * 0.72, size * Math.min(1, 7.6 / widest(G.rows(i, max))));
    G.nameBox = (i, top, size = 13, height = 16) => {
        const r = G.rows(i), s = G.nameSize(i, size), w = widest(r) * s / 2 + 2;
        return [-w, top, w, top + height + (r.length - 1) * s * 1.14];
    };
    G.nameText = (i, y, size, fill, o = {}) => {
        const s = G.nameSize(i, size);
        return G.rows(i).map((t, k) => text(0, y + k * s * 1.14, t, s, fill, { ...o, x: 'class="nm"' })).join('');
    };
    /** 头像；还没画头像的人用名字第一个字 */
    G.photo = (i, x, y, w, h, extra = '') => `<image href="${esc(G.picture(i))}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMin slice" ${extra}/>`;
    /** 有人的说明长到要写两行，上面就多留一点 */
    G.headroom = G.all.some(i => wide(about(G, i)) > 27) ? 12 : 0;
    G.face = (i, r, clip, bg, fg) => (G.picture(i) ? G.photo(i, -r, -r, r * 2, r * 2, `clip-path="url(#${clip})"`) : `<circle r="${r}" fill="${bg}"/>${text(0, 0, G.initial(i), r * 0.98, fg, { w: 700 })}`);
    return G;
}

/** 某个人占的方框，按大小缩放后放到他的位置上，四周留 pad */
export const placed = (G, foot, P, pad = [0, 0, 0, 0]) => G.all.flatMap(i => foot(i).map(b => [P[i][0] + b[0] * G.Z - pad[0], P[i][1] + b[1] * G.Z - pad[1], P[i][0] + b[2] * G.Z + pad[2], P[i][1] + b[3] * G.Z + pad[3]]));

// ---------------------------------------------------------------- 找空地放装饰

/** 记着哪里有人、哪里有线；能很快算出一块地方有多挤 */
export function ground(G, P, boxes, H) {
    const S = 4, nx = Math.ceil(W / S), ny = Math.ceil(H / S), cell = new Float32Array(nx * ny), sum = new Float64Array((nx + 1) * (ny + 1));
    const fill = (b, v) => { for (let y = Math.max(0, Math.floor(b[1] / S)); y < Math.min(ny, Math.ceil(b[3] / S)); y++) for (let x = Math.max(0, Math.floor(b[0] / S)); x < Math.min(nx, Math.ceil(b[2] / S)); x++) cell[y * nx + x] = Math.max(cell[y * nx + x], v); };
    const add = () => { for (let y = 0; y < ny; y++) { let row = 0; for (let x = 0; x < nx; x++) { row += cell[y * nx + x]; sum[(y + 1) * (nx + 1) + x + 1] = sum[y * (nx + 1) + x + 1] + row; } } };
    for (const { a, b } of G.pairs) {
        const [x0, y0] = P[a], [x1, y1] = P[b], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4);
        for (let q = 0; q <= n; q++) { const x = lerp(x0, x1, q / n), y = lerp(y0, y1, q / n); fill([x - 3, y - 3, x + 3, y + 3], 6); }
    }
    boxes.forEach(b => fill(b, 40));
    add();
    /** 以 (x, y) 为中心、宽 w 高 h 的一块有多挤，0 是全空 */
    const crowd = (x, y, w, h) => {
        const x0 = clamp(Math.floor((x - w / 2) / S), 0, nx), x1 = clamp(Math.ceil((x + w / 2) / S), 0, nx), y0 = clamp(Math.floor((y - h / 2) / S), 0, ny), y1 = clamp(Math.ceil((y + h / 2) / S), 0, ny), K = nx + 1;
        return sum[y1 * K + x1] - sum[y0 * K + x1] - sum[y1 * K + x0] + sum[y0 * K + x0];
    };
    const taken = (x, y, w, h) => { fill([x - w / 2, y - h / 2, x + w / 2, y + h / 2], 40); add(); };
    return {
        crowd, taken,
        /** 找最空的一块，占住它；返回 [x, y, 有多挤]，地方不够高就是 null */
        gap: (w, h, y0, y1, x0 = 0, x1 = W) => {
            let best = null;
            for (let y = y0 + h / 2; y <= y1 - h / 2; y += 5) for (let x = x0 + w / 2; x <= x1 - w / 2; x += 5) { const c = crowd(x, y, w, h); if (!best || c < best[2]) best = [x, y, c]; }
            if (best) taken(best[0], best[1], w, h);
            return best;
        },
        /** 找几块全空的地方，彼此离得远一点 */
        spots: (count, w, h, y0, y1, x0, x1, seed) => {
            const r = dice(seed), free = [], out = [];
            for (let y = y0 + h / 2; y <= y1 - h / 2; y += 7) for (let x = x0 + w / 2; x <= x1 - w / 2; x += 7) if (!crowd(x, y, w, h)) free.push([x, y]);
            while (out.length < count && free.length) {
                let best = null, far = -1;
                for (const p of free) { const d = Math.min(150, ...out.map(q => Math.hypot(p[0] - q[0], p[1] - q[1]))) + r() * 26; if (d > far) { far = d; best = p; } }
                if (far < Math.hypot(w, h)) break;
                out.push(best);
            }
            return out;
        },
    };
}

// ---------------------------------------------------------------- 线和字

/** 一根线；at(t) 是线上的点 */
const wire = (A, B) => ({ A, B, L: Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, d: `M${A.map(f)}L${B.map(f)}`, at: t => [lerp(A[0], B[0], t), lerp(A[1], B[1], t)] });

/** 从 P 朝 Q 走，走出头像和名字以后的那一点 */
function leave(P, Q, r, boxes, pad) {
    const dx = Q[0] - P[0], dy = Q[1] - P[1];
    let t = (r + pad) / (Math.hypot(dx, dy) || 1);
    for (const b of boxes) {
        let a = 0, z = 9;
        for (const [d, lo, hi] of [[dx, b[0] - pad, b[2] + pad], [dy, b[1] - pad, b[3] + pad]]) {
            if (Math.abs(d) < 1e-6) { if (lo > 0 || hi < 0) z = -1; continue; }
            a = Math.max(a, Math.min(lo / d, hi / d));
            z = Math.min(z, Math.max(lo / d, hi / d));
        }
        if (z > a && z > 0 && a < 0.6) t = Math.max(t, z);
    }
    t = Math.min(t, 0.47);
    return [P[0] + dx * t, P[1] + dy * t];
}

const cover = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
const around = (x, y, w, h, pad = 0) => [x - w / 2 - pad, y - h / 2 - pad, x + w / 2 + pad, y + h / 2 + pad];

/**
 * 给线上的字找位置：尽量压在自己那根线上，不压相关的人，不压别的字
 * @param {{ g: Object, box: number[], forms: { T: string[], W: number, H: number, c?: number, z?: number }[] }[]} items forms 是几种写法（一行、两行、小一号）
 * @param {number[][]} solid 不能压的人
 * @param {number[][]} soft 压到也行、最好不压的人
 */
function seatWords(items, solid, soft, top, bottom, prefer) {
    const n = items.length, along = items.map(q => Array.from({ length: 25 }, (_, k) => q.g.at((k + 0.5) / 25)));
    const cand = items.map(({ g, box, forms }, k) => {
        const out = [], ux = (g.B[0] - g.A[0]) / g.L, uy = (g.B[1] - g.A[1]) / g.L;
        for (const form of forms) {
            const { W: w, H: h } = form, e = Math.abs(uy) * w / 2 + Math.abs(ux) * h / 2;
            const push = (x, y, c) => {
                const b = around(x, y, w, h, 1);
                if (b[0] < 3 || b[2] > W - 3 || b[1] < top || b[3] > bottom) return;
                c += form.c || 0;
                for (const o of solid) c += cover(b, o) * 1.3;
                for (const o of soft) c += cover(b, o) * 0.025;
                along.forEach((s, j) => { if (j !== k) for (const p of s) if (p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3]) c += 3; });
                out.push({ x, y, b, c, form });
            };
            for (let t = 0.04; t < 0.97; t += 0.04) {
                const [px, py] = g.at(t), c = Math.abs(t - prefer) * 30;
                for (const u of [0, 0.35, -0.35, 0.7, -0.7, 1, -1, 1.4, -1.4]) push(px - uy * e * u, py + ux * e * u, c + (Math.abs(u) < 0.8 ? Math.abs(u) * 16 : 45 + (Math.abs(u) - 1) * 130));
            }
            // 线上实在放不下，就贴着对方放
            const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
            push(cx, box[3] + h / 2 + 1, 75); push(cx, box[1] - h / 2 - 1, 77); push(box[2] + w / 2 + 2, cy, 82); push(box[0] - w / 2 - 2, cy, 82);
        }
        if (!out.length) { const [x, y] = g.at(prefer), form = forms[0]; out.push({ x, y, b: around(x, y, form.W, form.H), c: 900, form }); }
        return out.sort((a, b) => a.c - b.c);
    });
    const pick = (k, res) => {
        let best = null, low = Infinity;
        for (const o of cand[k]) {
            if (o.c >= low) break;
            let v = o.c;
            for (let j = 0; j < n; j++) if (j !== k && res[j]) v += cover(o.b, res[j].b) * 1.6;
            if (v < low) { low = v; best = o; }
        }
        return best;
    };
    const attempt = (order) => {
        const res = [];
        for (const k of order) res[k] = pick(k, res);
        for (let z = 0, go = n > 1; z < 8 && go; z++) { go = false; for (const k of order) { const o = pick(k, res); if (o !== res[k]) { res[k] = o; go = true; } } }
        let sum = 0;
        res.forEach((o, k) => { sum += o.c; for (let j = 0; j < k; j++) sum += cover(o.b, res[j].b) * 1.6; });
        return { sum, res };
    };
    const base = items.map((_, k) => k).sort((a, b) => cand[b][0].c - cand[a][0].c), r = dice(5);
    let best = attempt(base);
    for (let q = 0; q < 30 && n > 1; q++) { const t = attempt([...base].sort(() => r() - 0.5)); if (t.sum < best.sum) best = t; }
    return best.res;
}

/** 点「你」的时候一次标很多人：字贴着各人的名字放，上下左右挑一个不挡人的 */
function seatTags(items, people, top, bottom) {
    const attempt = (order) => {
        const taken = [...people], res = [];
        let sum = 0;
        for (const k of order) {
            const { box: b, form } = items[k], { W: w, H: h } = form, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
            let best = null;
            for (const [x, y, c0] of [[cx, b[3] + h / 2, 0], [cx, b[1] - h / 2, 4], [cx + 14, b[3] + h / 2, 5], [cx - 14, b[3] + h / 2, 5], [cx + 14, b[1] - h / 2, 8], [cx - 14, b[1] - h / 2, 8], [b[2] + w / 2 + 2, cy, 9], [b[0] - w / 2 - 2, cy, 9]]) {
                const q = [x - w / 2, y - h / 2 + 1, x + w / 2, y + h / 2 - 1];
                let c = c0 + (q[0] < 2 || q[2] > W - 2 || q[1] < top || q[3] > bottom ? 500 : 0);
                for (const o of taken) c += cover(q, o) * 1.5;
                if (!best || c < best.c) best = { c, x, y, b: q, form };
            }
            sum += best.c; taken.push(best.b); res[k] = best;
        }
        return { sum, res };
    };
    const base = items.map((_, k) => k), r = dice(8);
    let best = attempt(base);
    for (let q = 0; q < 40 && best.sum > 5; q++) { const t = attempt([...base].sort(() => r() - 0.5)); if (t.sum < best.sum) best = t; }
    return best.res;
}

// ---------------------------------------------------------------- 搭台

/** 关系词的几种写法占多大，排座位时要给它留地方：[一行宽, 一行高, 两行宽, 两行高]，用不上的是 0 */
export function roomFor(word, size) {
    const one = wide(word) <= 5.6 ? size([word], false) : null, two = wide(word) > 3.2 ? size(halve(word), false) : null;
    return [one?.W || 0, one?.H || 0, two?.W || 0, two?.H || 0];
}

/** 名字底下那行：对你的关系、态度、好感、怎么叫你 */
function about(G, i) {
    if (i === G.me) return `${G.n} 个人各自和你的关系`;
    const p = G.people[i], parts = [p.relation, p.mood, p.favour === null ? '' : `好感 ${p.favour}`, p.call ? `叫你「${p.call}」` : ''].filter(Boolean);
    return parts.join(' · ') || '表里还没写和你的关系';
}

/**
 * 画一张图，挂上点击
 * @param {HTMLElement} host
 * @param {Object} o 某种样子给的画法（graphScenes.js 里 draw 的返回值）
 * @param {ReturnType<typeof cast>} G
 * @param {number} H 画面高
 * @param {number[][]} P 每个人的位置
 */
export function stage(host, o, G, H, P) {
    const { Z, all, me, pairs } = G, R = i => (o.radius ? o.radius(i) : 0) * Z, pad = o.pad ?? 2;
    const foot = all.map(i => o.foot(i).map(b => b.map(v => v * Z)));
    const boxes = all.map(i => foot[i].map(b => [P[i][0] + b[0], P[i][1] + b[1], P[i][0] + b[2], P[i][1] + b[3]]));
    const hull = i => [0, 1, 2, 3].map(k => Math[k < 2 ? 'min' : 'max'](...boxes[i].map(b => b[k])));
    const top = o.top || 60, bottom = H - (o.low || 6);
    // 两个人之间的线：两头让开头像和名字；红线墙的线直接系在图钉上
    const wireOf = (a, b) => {
        if (o.pin) return wire([P[a][0], P[a][1] + o.pin], [P[b][0], P[b][1] + o.pin]);
        const from = R(a) ? 1 : 0;
        return wire(leave(P[a], P[b], R(a), foot[a].slice(from), pad), leave(P[b], P[a], R(b), foot[b].slice(from), pad));
    };
    const wires = pairs.map(p => wireOf(p.a, p.b));
    const node = i => {
        const b = hull(i).map((v, k) => f((v - P[i][k % 2]) / Z));
        return `<g data-i="${i}" role="button" tabindex="0" aria-label="${esc(G.name(i))}" transform="translate(${P[i].map(f)})${Z === 1 ? '' : ` scale(${Z})`}"><rect x="${b[0]}" y="${b[1]}" width="${f(b[2] - b[0])}" height="${f(b[3] - b[1])}" fill="none" pointer-events="all"/>${o.node(i)}</g>`;
    };
    host.innerHTML = `<svg viewBox="0 0 ${W} ${H}">${o.back}
<g class="ln">${pairs.map((p, k) => o.rest(wires[k], p, k)).join('')}</g>
<g>${pairs.map((p, k) => `<path data-q="${k}" d="${wires[k].d}" fill="none" stroke="#000" stroke-opacity="0" stroke-width="15" pointer-events="stroke"/>`).join('')}</g>
<g class="hi" pointer-events="none"></g><g class="ns">${(o.order || all).map(node).join('')}</g>${o.front || ''}<g class="wd" pointer-events="none"></g></svg>
<header><div class="v2g-title"></div><div class="v2g-note"></div></header>`;
    const [hi, ns, wd] = ['.hi', '.ns', '.wd'].map(s => host.querySelector(s)), nodes = [...ns.children];
    const title = host.querySelector('.v2g-title'), note = host.querySelector('.v2g-note');
    const say = (a, b, brush = '') => { if (brush) title.innerHTML = brush; else title.textContent = a; note.textContent = b; };

    const mark = (on, near) => {
        nodes.forEach(e => {
            const k = Number(e.dataset.i);
            e.classList.toggle('on', on.includes(k));
            e.classList.toggle('by', near.has(k));
            e.classList.toggle('off', on.length > 0 && !on.includes(k) && !near.has(k));
        });
        host.classList.toggle('sel', on.length > 0);
    };
    /** ties：{ g 线, o 对方, w 关系词, seed } */
    const show = (ties, i) => {
        const many = i === me, near = new Set([i, ...ties.map(l => l.o)]);
        const form = (T, l) => ({ T, ...o.size(T, many, l) });
        let seats;
        if (many) {
            seats = seatTags(ties.map(l => ({ box: hull(l.o), form: form(wide(l.w) <= 4.6 ? [l.w] : halve(l.w), l) })), boxes.flat(), top, bottom);
        } else {
            const inset = o.edge ?? (R(i) ? 4 : 2);
            const solid = [...near].flatMap(k => boxes[k].map((b, z) => (z ? [b[0] + 2, b[1] + 1, b[2] - 2, b[3] - 1] : [b[0] + inset, b[1] + inset, b[2] - inset, b[3] - inset])));
            const soft = all.filter(k => !near.has(k)).flatMap(k => boxes[k]);
            seats = seatWords(ties.map(l => {
                const forms = wide(l.w) <= 5.6 ? [form([l.w], l)] : [];
                if (wide(l.w) > 3.2) forms.push({ ...form(halve(l.w), l), c: forms.length ? 7 : 0 });
                return { g: l.g, box: hull(l.o), forms: [...forms, ...forms.map(a => ({ ...a, z: 0.87, W: a.W * 0.87, H: a.H * 0.87, c: (a.c || 0) + 20 }))] };
            }), solid, soft, top, bottom, o.prefer || 0.5);
        }
        hi.innerHTML = `${o.glow ? o.glow(i) : ''}${ties.map(l => o.hot(l.g, l, many)).join('')}`;
        wd.innerHTML = `<g class="pop">${ties.map((l, k) => {
            const { x, y, form: a } = seats[k], w = o.word(x, y, a.T, l, many);
            return a.z ? `<g transform="translate(${f(x * (1 - a.z))} ${f(y * (1 - a.z))}) scale(${a.z})">${w}</g>` : w;
        }).join('')}</g>`;
    };
    const clear = () => {
        mark([], new Set());
        hi.innerHTML = wd.innerHTML = '';
        say(o.title, `${o.hint}${G.more ? `，还有 ${G.more} 个很少出场的人没画` : ''}`, o.brush);
    };
    const person = (i) => {
        const ties = i === me
            ? all.filter(k => k !== me && G.short[k]).map(k => ({ g: wireOf(me, k), o: k, w: G.short[k] }))
            : [...(G.yours[i] ? [{ g: wireOf(i, me), o: me, w: G.yours[i] }] : []), ...pairs.filter(p => p.a === i || p.b === i).map(p => { const k = p.a === i ? p.b : p.a; return { g: wireOf(i, k), o: k, w: p.word }; })];
        mark([i], new Set(ties.map(l => l.o)));
        say(G.name(i), about(G, i));
        show(ties, i);
    };
    const pair = (k) => {
        const p = pairs[k];
        mark([p.a, p.b], new Set());
        say(`${G.name(p.a)} 和 ${G.name(p.b)}`, p.times ? `表里没写他们的关系，在大总结里一起出现过 ${p.times} 次` : `${p.text}${p.change ? `，最近：${p.change}` : ''}`);
        show([{ g: wires[k], o: p.b, w: p.word }], p.a);
    };

    // 手机浏览器会把落点挪到旁边的人身上，所以自己看手指真正落在哪：在线上、又离人够远，就算点线
    let touch = null;
    host.onpointerdown = (e) => { touch = [e.clientX, e.clientY]; };
    const lineUnder = () => {
        const q = touch && document.elementFromPoint(...touch);
        if (!q?.dataset?.q || !host.contains(q)) return null;
        return nodes.some(e => { const r = e.firstElementChild.getBoundingClientRect(); return Math.hypot(Math.max(r.x - touch[0], 0, touch[0] - r.right), Math.max(r.y - touch[1], 0, touch[1] - r.bottom)) < 6; }) ? null : q;
    };
    const choose = (target, line) => {
        const n = line ? null : target.closest('[data-i]'), q = line || target.closest('[data-q]');
        if (n) return n.classList.contains('on') ? clear() : person(Number(n.dataset.i));
        return q ? pair(Number(q.dataset.q)) : clear();
    };
    host.onclick = (e) => { const line = e.detail ? lineUnder() : null; touch = null; choose(e.target, line); };
    host.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-i]')) { e.preventDefault(); choose(e.target); } };
    clear();
}
