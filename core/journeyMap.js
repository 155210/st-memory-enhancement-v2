import { nodePath } from './locationTree.js';

/**
 * @description 路线地图：下面是去过的地方和最近走过的路，上面把当前地点放大，能从头回放
 * @description 全部由程序按地点树画，不花 token，也不存东西；换楼层、删楼层后再打开就是新的
 */

const MAX_AREAS = 16;       // 最多画这么多块地
const MAX_ROOMS = 7;        // 放大的那块地里最多画这么多处
const MAX_PEOPLE = 7;

const escapeHtml = (text) => String(text ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fixed = (v) => Math.round(v * 10) / 10;
const lerp = (a, b, u) => a + (b - a) * u;
const isInside = (node, top) => { for (let n = node; n; n = n.parent) if (n === top) return true; return false; };

/**
 * 把地点树分成「地」和地里的「处」
 * - 从最外层开始；只有一块地，或者一块地里去过的地方太多时，往里拆一层
 * - 超过 16 块时留下最近的路上和去得多的，其余只计数
 * @returns {{ areas: { name: string, rooms: { name: string }[] }[], stops: { a: number, r: number, floor: number }[], hidden: number } | null}
 */
export function buildJourney(tree) {
    if (!tree.current) return null;
    const stops = tree.stops?.length ? tree.stops : [{ node: tree.current, floor: -1 }];
    const placesIn = (top) => new Set(stops.filter(s => isInside(s.node, top)).map(s => s.node));
    const visited = new Set(stops.map(s => s.node));

    let tops = [...tree.root.children.values()];
    const split = (top) => {
        // 自己也停过的（「学校」和「学校天台」）拆开后自己仍算一块
        const inner = [...top.children.values()];
        return visited.has(top) ? [{ ...top, self: top }, ...inner] : inner;
    };
    for (;;) {
        const canSplit = tops.filter(t => !t.self && t.children.size);
        const target = tops.length === 1 ? canSplit[0]
            : canSplit.map(t => ({ t, n: placesIn(t).size })).filter(x => x.n > MAX_ROOMS && tops.length - 1 + split(x.t).length <= MAX_AREAS)
                .sort((x, y) => y.n - x.n)[0]?.t;
        if (!target) break;
        tops = tops.flatMap(t => (t === target ? split(t) : [t]));
    }
    const topOf = (node) => tops.findIndex(t => (t.self ? t.self === node : isInside(node, t)));
    const located = stops.map(s => ({ ...s, top: topOf(s.node) }));

    // 挑要画的地：先保最近六站，再按去过的次数
    const count = new Map();
    located.forEach(s => count.set(s.top, (count.get(s.top) || 0) + 1));
    const keep = new Set();
    for (let i = located.length - 1; i >= 0 && keep.size < 6; i--) keep.add(located[i].top);
    [...count.entries()].sort((x, y) => y[1] - x[1]).forEach(([top]) => { if (keep.size < MAX_AREAS) keep.add(top); });

    // 按第一次去的先后排，以后去了新地方，老地方的位置不会跳
    const shown = located.filter(s => keep.has(s.top));
    const ids = [...new Set(shown.map(s => s.top))];
    const areas = ids.map(top => {
        const nodes = [...new Set(shown.filter(s => s.top === top).map(s => s.node))];
        const own = tops[top].self || tops[top];
        if (nodes.length === 1 && nodes[0] === own) return { name: own.name, nodes: [], rooms: [] };
        const names = nodes.map(n => n.name);
        const rooms = nodes.map(n => ({ name: names.filter(x => x === n.name).length > 1 && n !== own ? n.parent.name + n.name : n.name, short: n.name, path: nodePath(n).join('>') }));
        return { name: own.name, nodes, rooms };
    });
    const list = [];
    for (const s of shown) {
        const a = ids.indexOf(s.top), r = areas[a].nodes.indexOf(s.node), last = list[list.length - 1];
        if (last && last.a === a && last.r === r) last.floor = s.floor;
        else list.push({ a, r, floor: s.floor });
    }
    return { areas: areas.map(({ name, rooms }) => ({ name, rooms })), stops: list, hidden: count.size - keep.size };
}

/** 主题强调色 → 整张图的配色；读不出来或太暗时用橙色 */
export function journeyColors(css = '') {
    let rgb = (String(css).match(/[\d.]+/g) || []).map(Number);
    if (!/^rgb/.test(css) || rgb.length < 3 || (rgb.length > 3 && rgb[3] < 0.5) || 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] < 95) rgb = [225, 138, 36];
    const mix = (to, k) => `rgb(${[0, 1, 2].map(i => Math.round(lerp(rgb[i], to[i], k))).join(',')})`;
    const black = [0, 0, 0], white = [255, 255, 255], ink = [23, 23, 23];
    return {
        accent: mix(ink, 0), light: mix(white, 0.45), pale: mix(white, 0.75), dark: mix(black, 0.88), track: mix(ink, 0.35),
        lit: { t: mix(ink, 0), l: mix(black, 0.35), r: mix(black, 0.51), s: mix(white, 0.45) },
        sel: { t: mix(ink, 0.7), l: mix(ink, 0.82), r: mix(ink, 0.88), s: mix(ink, 0) },
        selText: mix(ink, 0.55),
        base: { t: '#1F1E1C', l: '#1A1917', r: '#161513', s: mix(ink, 0.45) },
        off: { t: '#2D2C29', l: '#232220', r: '#1C1B19', s: '#5E5B53' },
    };
}

/** 名字按每行几个字折成最多两行，放不下的加省略号 */
export function wrapName(name, perLine) {
    const chars = [...name];
    if (chars.length <= perLine) return [name];
    if (chars.length > perLine * 2) return [chars.slice(0, perLine).join(''), `${chars.slice(perLine, perLine * 2 - 1).join('')}…`];
    const cut = Math.ceil(chars.length / 2);
    return [chars.slice(0, cut).join(''), chars.slice(cut).join('')];
}

const iso = (ox, oy, hw, hh) => (x, y, z = 0) => [ox + (x - y) * hw, oy + (x + y) * hh - z];
const polygon = (points, attrs) => `<path d="M${points.map(p => `${fixed(p[0])} ${fixed(p[1])}`).join('L')}Z" ${attrs}/>`;
const label = (x, y, text, size, fill, weight = 700, attrs = '') => `<text x="${fixed(x)}" y="${fixed(y + size * 0.36)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="middle" ${attrs}>${escapeHtml(text)}</text>`;
const labelLines = (x, y, lines, size, ...rest) => lines.map((line, i) => label(x, y + (i - (lines.length - 1) / 2) * size * 1.16, line, size, ...rest)).join('');
const outline = (color) => `paint-order="stroke" stroke="${color}" stroke-width="5" stroke-linejoin="round" pointer-events="none"`;
const button = (name) => `role="button" tabindex="0" aria-label="${escapeHtml(name)}" class="v2j-tap"`;

function block(p, x, y, w, d, z, h, c, attrs = '') {
    const s = `stroke="${c.s}" stroke-width="1.4" stroke-linejoin="round"`;
    const sides = h > 0.4
        ? polygon([p(x, y + d, z + h), p(x + w, y + d, z + h), p(x + w, y + d, z), p(x, y + d, z)], `fill="${c.l}" ${s}`)
        + polygon([p(x + w, y + d, z + h), p(x + w, y, z + h), p(x + w, y, z), p(x + w, y + d, z)], `fill="${c.r}" ${s}`)
        : '';
    return `<g ${attrs}>${sides}${polygon([p(x, y, z + h), p(x + w, y, z + h), p(x + w, y + d, z + h), p(x, y + d, z + h)], `fill="${c.t}" ${s}`)}</g>`;
}

/** 小人，名字写在脚下 */
function person(x, y, name, isUser) {
    const text = [...name].length > 6 ? `${[...name].slice(0, 5).join('')}…` : name;
    return `<g pointer-events="none"><ellipse cx="${fixed(x)}" cy="${fixed(y)}" rx="8" ry="3" fill="#000" fill-opacity=".3"/><path d="M${fixed(x - 6)} ${fixed(y)}q0-12 6-12t6 12Z" fill="${isUser ? '#FFF' : '#171717'}"/><circle cx="${fixed(x)}" cy="${fixed(y - 16)}" r="5" fill="${isUser ? '#FFF' : '#171717'}"/>${label(x, y + 9, text, 13, isUser ? '#FFF' : '#171717', 900)}</g>`;
}

/** 两点之间拱起来的一段路 */
function arc(from, to, up) {
    const straight = Math.abs(from[0] - to[0]) < 50 && Math.abs(from[1] - to[1]) > 50;
    const c = [(from[0] + to[0]) / 2 + (straight ? 110 : 0), (from[1] + to[1]) / 2 - up];
    return (u = 1) => Array.from({ length: 15 }, (_, k) => {
        const t = (k / 14) * u;
        return `${k ? 'L' : 'M'}${[0, 1].map(i => fixed((1 - t) * (1 - t) * from[i] + 2 * t * (1 - t) * c[i] + t * t * to[i])).join(' ')}`;
    }).join('');
}

/** 一块地里的几处怎么摆：正在看的占前面一整条，其他排在后面 */
function floorPlan(rooms, active) {
    const others = rooms.filter(i => i !== active);
    const rows = others.length > 3 ? 2 : others.length ? 1 : 0;
    const front = rows === 2 ? 0.54 : rows ? 0.56 : 1;
    const perRow = Math.ceil(others.length / (rows || 1));
    const out = [];
    for (let row = 0; row < rows; row++) {
        const line = others.slice(row * perRow, (row + 1) * perRow);
        line.forEach((i, k) => out.push({ i, x: k / line.length, y: (row * (1 - front)) / rows, w: 1 / line.length, d: (1 - front) / rows }));
    }
    out.push({ i: active, x: 0, y: 1 - front, w: 1, d: front });
    return out;
}

/** 下面那片地的格子：4 块以内 2×2，最多 4×4 */
function townLayout(count) {
    const [cols, rows] = count <= 4 ? [2, 2] : count <= 6 ? [3, 2] : count <= 12 ? [4, 3] : [4, 4];
    const cells = [];
    for (let sum = 0; sum < cols + rows; sum++) for (let y = 0; y < rows; y++) if (sum - y >= 0 && sum - y < cols) cells.push([sum - y, y]);
    const hw = Math.min(66, 392 / (cols + rows));
    return { cells: cells.slice(0, count), span: cols + rows, hw, hh: hw * 0.55, ox: 206 + ((rows - cols) * hw) / 2 };
}

/** 到第 t 站为止最近的路：同一块地里的几步并成一站，往回到走重复为止，最多六站 */
export function recentRoute(stops, t) {
    const areas = [];
    for (let k = 0; k <= t; k++) if (areas[areas.length - 1] !== stops[k].a) areas.push(stops[k].a);
    let from = areas.length - 1;
    while (from > 0 && areas.length - from < 6 && !areas.slice(from).includes(areas[from - 1])) from--;
    return areas.slice(from);
}

/**
 * 画一帧
 * @param {Object} journey buildJourney 的结果
 * @param {Object} view t 第几站、from 从哪一站走过来、a/r 正在看哪块地哪一处、open 放大到几成、walk 路走到几成
 */
export function renderJourney(journey, view, { colors, height, people = [], playing = false, still = false, id = 'v2j' }) {
    const { areas, stops } = journey, { t, from, a, r, open = 1, walk = 1 } = view;
    const now = stops[t], town = townLayout(areas.length);
    const oy = height - town.span * town.hh - 10;
    const p = iso(town.ox, oy, town.hw, town.hh);
    const visits = (upTo, i) => stops.slice(0, upTo + 1).filter(s => s.a === i).length;
    const heightAt = (upTo, i) => { const n = visits(upTo, i); return n ? 8 + Math.min(9, n) * 2.6 : 0; };
    const heights = areas.map((_, i) => lerp(heightAt(from, i), heightAt(t, i), walk));
    const nameLines = areas.map(x => wrapName(x.name, 4));

    // 放大的那块：从地上长到上面
    const [ax, ay] = town.cells[a];
    const start = p(ax + 0.07, ay + 0.07, heights[a]);
    const q = iso(lerp(start[0], 206, open), lerp(start[1], 34, open), lerp(town.hw * 0.86, 182, open), lerp(town.hh * 0.86, 84, open));

    let ground = '', labels = '', routes = '', badges = '';
    town.cells.forEach(([x, y]) => { ground += block(p, x, y, 1, 1, -6, 6, { t: '#1D1C1A', l: '#191816', r: '#151412', s: '#35332E' }); });
    const order = areas.map((_, i) => i).sort((i, j) => (town.cells[i][0] + town.cells[i][1]) - (town.cells[j][0] + town.cells[j][1]));
    for (const i of order) {
        const [x, y] = town.cells[i], h = heights[i];
        if (h < 1) { ground += polygon([p(x + 0.07, y + 0.07), p(x + 0.93, y + 0.07), p(x + 0.93, y + 0.93), p(x + 0.07, y + 0.93)], 'fill="none" stroke="#3C3A34" stroke-dasharray="3 5"'); continue; }
        const isNow = i === now.a, isSel = i === a;
        if (isSel) {
            const left = p(x + 0.07, y + 0.93, h), right = p(x + 0.93, y + 0.07, h), farLeft = q(-0.03, 1.03), farRight = q(1.03, -0.03);
            ground += polygon([left, farLeft, q(1.03, 1.03), farRight, right], `fill="url(#${id}-cone)" pointer-events="none"`)
                + `<path d="M${left}L${farLeft}M${right}L${farRight}" stroke="${colors.accent}" stroke-width="1.3" stroke-dasharray="2 5" fill="none"/>`;
        }
        ground += block(p, x + 0.07, y + 0.07, 0.86, 0.86, 0, h, isNow ? colors.lit : isSel ? { ...colors.sel, t: colors.selText } : colors.off, `data-a="${i}" ${button(areas[i].name)}`);
        const m = p(x + 0.5, y + 0.5, h);
        labels += labelLines(m[0], m[1] + 3, nameLines[i], 14, isNow ? colors.dark : '#F0F0E6', isNow || isSel ? 900 : 700, isNow ? 'pointer-events="none"' : outline(isSel ? colors.selText : '#2D2C29'));
    }

    // 走过的路和站号
    const route = recentRoute(stops, t);
    const spot = (i) => { const [x, y] = town.cells[i], m = p(x + 0.5, y + 0.5, heights[i]); return [m[0], m[1] - (nameLines[i].length > 1 ? 30 : 21)]; };
    let run = '';
    for (let k = 1; k < route.length; k++) {
        const A = spot(route[k - 1]), B = spot(route[k]), last = k === route.length - 1;
        const d = arc(A, B, 34 + Math.hypot(A[0] - B[0], A[1] - B[1]) * 0.22)(last && stops[from].a !== now.a ? walk : 1);
        run += k > 1 ? d.replace('M', 'L') : d;
        const near = k / (route.length - 1);
        routes += `<path d="${d}" fill="none" stroke="${colors.light}" stroke-width="${fixed(lerp(1.8, 3.2, near))}" stroke-opacity="${fixed(lerp(0.4, 1, near))}" stroke-linecap="round"/>`;
    }
    const numbered = route.filter((i, k) => route.lastIndexOf(i) === k);
    numbered.forEach((i, k) => {
        if (i === now.a) return;
        const m = spot(i);
        badges += `<circle cx="${fixed(m[0])}" cy="${fixed(m[1])}" r="9.5" fill="#171717" stroke="${colors.light}" stroke-width="1.6"/>${label(m[0], m[1], k + 1, 13, colors.pale, 900)}`;
    });
    if (walk >= 1) {
        const m = spot(now.a);
        badges += `<circle cx="${fixed(m[0])}" cy="${fixed(m[1])}" r="12" fill="#FFF" stroke="#171717" stroke-width="1.5"/>${label(m[0], m[1], '你', 14, '#171717', 900)}`;
        if (run && !playing && !still) badges += `<circle r="4.5" fill="#FFF"><animateMotion dur="${fixed(route.length * 0.9)}s" repeatCount="indefinite" path="${run}"/></circle>`;
    }

    // 放大的那块地
    const area = areas[a], isHere = a === now.a, shownRooms = roomsToShow(journey, a, r, t);
    const plan = floorPlan(shownRooms, r), roomVisits = (i) => stops.slice(0, t + 1).filter(s => s.a === a && s.r === i).length;
    const fade = Math.max(0, (open - 0.55) / 0.45);
    let plate = block(q, -0.03, -0.03, 1.06, 1.06, -9 * open, 9 * open, colors.base);
    for (const b of plan) {
        const active = b.i === r, isNow = isHere && b.i === now.r, n = roomVisits(b.i), g = 0.012;
        const name = b.i < 0 ? area.name : area.rooms[b.i].name;
        if (!n) { plate += polygon([q(b.x + g, b.y + g), q(b.x + b.w - g, b.y + g), q(b.x + b.w - g, b.y + b.d - g), q(b.x + g, b.y + b.d - g)], 'fill="none" stroke="#3C3A34" stroke-dasharray="3 5"'); continue; }
        const h = (active ? 15 : 5 + Math.min(4, n) * 3) * open;
        plate += block(q, b.x + g, b.y + g, b.w - 2 * g, b.d - 2 * g, 0, h, isNow ? colors.lit : active ? colors.sel : colors.off, `data-r="${b.i}" ${button(name)}`);
        if (!fade) continue;
        const whole = plan.length === 1;
        // 你在的那处只写最后一层，全称在下面的说明里
        const shown = isNow && b.i >= 0 ? area.rooms[b.i].short : name, length = [...shown].length;
        const m = q(b.x + b.w * (isNow ? 0.13 : 0.5), b.y + b.d * 0.5, h);
        const size = !active ? 13 : length > 8 ? 17 : isNow && length > 3 ? 16 : 21;
        plate += labelLines(m[0], m[1], wrapName(shown, !active || isNow ? 4 : 8), size, isNow ? colors.dark : active ? colors.pale : '#E6E6DC', active ? 900 : 700, `opacity="${fixed(fade)}" pointer-events="none"`);
        if (!isNow) continue;
        plate += insidePath(q, journey, t, plan, b, colors, open);
        // 两排交错站，名字之间才不会叠；你站在最右边
        const crowd = [...people.slice(0, MAX_PEOPLE).map(name => [name, false]), ['你', true]];
        const cols = Math.ceil(crowd.length / 2), left = whole ? 0.3 : 0.36, gap = Math.min(0.24, (0.92 - left) / Math.max(1, cols - 1));
        plate += `<g opacity="${fixed(fade)}">${crowd.map(([who, me], k) => [q(b.x + b.w * (left + Math.floor(k / 2) * gap), b.y + b.d * (k % 2 ? (whole ? 0.72 : 0.78) : (whole ? 0.38 : 0.26)), h), who, me])
            .sort((x, y) => x[0][1] - y[0][1]).map(([m, who, me]) => person(m[0], m[1], who, me)).join('')}</g>`;
    }
    return `<defs><linearGradient id="${id}-cone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${colors.accent}" stop-opacity=".07"/><stop offset="1" stop-color="${colors.accent}" stop-opacity=".4"/></linearGradient></defs>`
        + `${ground}<g pointer-events="none">${routes}${labels}${badges}</g>${plate}`;
}

/** 太多处时只画最近去过的几处，正在看的一定在里面 */
function roomsToShow(journey, a, r, t) {
    const count = journey.areas[a].rooms.length;
    if (!count) return [-1];
    if (count <= MAX_ROOMS) return [...Array(count).keys()];
    const keep = new Set([r]);
    for (let k = t; k >= 0 && keep.size < MAX_ROOMS; k--) if (journey.stops[k].a === a) keep.add(journey.stops[k].r);
    return [...keep].sort((x, y) => x - y);
}

/** 在同一块地里换了几处时，把刚走的一步画在放大图上 */
function insidePath(q, journey, t, plan, here, colors, open) {
    if (open < 1) return '';
    const { stops } = journey, steps = [];
    for (let k = t; k >= 0 && stops[k].a === stops[t].a && steps.length < 2; k--) steps.unshift(stops[k].r);
    let out = '';
    for (let j = 1; j < steps.length; j++) {
        const a = plan.find(b => b.i === steps[j - 1]), b = plan.find(x => x.i === steps[j]);
        if (!a || !b || a === here) continue;
        const A = q(a.x + a.w * 0.16, a.y + a.d * 0.5, 12);
        const B = b === here ? q(a.x + a.w * 0.16, b.y + b.d * 0.14, 15) : q(b.x + b.w * 0.16, b.y + b.d * 0.5, 12);
        out += `<path d="${arc(A, B, 22)()}" fill="none" stroke="${colors.light}" stroke-width="2.8" stroke-linecap="round" pointer-events="none"/><circle cx="${fixed(A[0])}" cy="${fixed(A[1])}" r="4" fill="${colors.light}"/><circle cx="${fixed(B[0])}" cy="${fixed(B[1])}" r="4.5" fill="#FFF" stroke="#171717"/>`;
    }
    return out;
}

const STYLE = `.v2j{max-width:min(560px,max(340px,60vh));text-shadow:none;margin:0 auto;padding:10px 0 6px;border-radius:10px;background:#171717;color:#dcdcd2;text-align:left;line-height:1.35;user-select:none;-webkit-user-select:none}
.v2j p{margin:0}.v2j>p{padding:0 6px;font-size:13px;color:#a9a9a1}.v2j svg{display:block;width:100%;height:auto}
.v2j-tap{cursor:pointer;outline:none}.v2j-tap:focus-visible{filter:brightness(1.35)}
.v2j-track{display:flex;height:28px;padding:11px 6px;box-sizing:border-box;cursor:pointer;touch-action:manipulation}.v2j-track i{flex:1;min-width:0;background:#3c3a34}.v2j-track .by{background:var(--v2j-track)}.v2j-track .on{flex:none;width:8px;background:#fff;transform:scaleY(2);border-radius:2px}
.v2j-bar{display:flex;align-items:center;gap:14px;min-height:62px;padding:0 6px 6px}.v2j-bar button{flex:none;width:52px;height:52px;margin:0;padding:0;border:0;border-radius:50%;background:var(--v2j-accent);color:#1d1206;font-size:19px;line-height:1;cursor:pointer}
.v2j-bar>div{min-width:0}.v2j-bar b{font-size:20px;font-weight:900;color:var(--v2j-light)}.v2j-bar span{display:inline-block;margin-left:8px;font-size:13px;color:#a9a9a1}.v2j-bar p{font-size:14px}`;

/**
 * 把地图放进弹窗里的空位并接上点按、回放
 * @param {HTMLElement} root
 * @param {Object} tree buildLocationTree 的结果
 * @param {string[]} present 在场的人（不含 <user>）
 */
export function mountJourneyMap(root, tree, present = []) {
    const journey = root && buildJourney(tree);
    if (!journey) return;
    const { areas, stops, hidden } = journey, end = stops.length - 1;
    const colors = journeyColors(getComputedStyle(root).getPropertyValue('--SmartThemeQuoteColor').trim());
    const still = !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const town = townLayout(areas.length);
    const height = Math.round(Math.max(286 + town.span * town.hh, Math.min(560, (window.innerHeight || 0) - 380)));
    const id = `v2j${Date.now()}`;
    root.className = 'v2j';
    root.style.setProperty('--v2j-accent', colors.accent);
    root.style.setProperty('--v2j-light', colors.light);
    root.style.setProperty('--v2j-track', colors.track);
    root.innerHTML = `<style>${STYLE}</style><p>${end ? '点一块地放大看，按 ▶ 从头走一遍' : '去过别的地方以后，这里会画出走过的路'}${hidden ? `。还有 ${hidden} 处去得少的没画出来` : ''}</p>`
        + `<svg viewBox="0 0 412 ${height}"></svg>${end ? `<div class="v2j-track" style="gap:${end < 60 ? 2 : 0}px">${stops.map(() => '<i></i>').join('')}</div>` : ''}<div class="v2j-bar">${end ? '<button type="button" aria-label="回放">▶</button>' : ''}<div></div></div>`;
    const svg = root.querySelector('svg'), track = root.querySelector('.v2j-track'), play = root.querySelector('.v2j-bar button'), info = root.querySelector('.v2j-bar div');

    const view = { t: end, from: end, a: stops[end].a, r: stops[end].r, open: 1, walk: 1 };
    let playing = false, timer = 0, frame = 0;
    const draw = () => {
        svg.innerHTML = renderJourney(journey, view, { colors, height, people: view.t === end ? present : [], playing, still, id });
        if (track) [...track.children].forEach((bar, k) => { bar.className = k === view.t ? 'on' : k < view.t ? 'by' : ''; });
        if (play) play.textContent = playing ? '❚❚' : '▶';
        const area = areas[view.a], room = area.rooms[view.r], now = stops[view.t];
        const seen = stops.slice(0, view.t + 1).filter(s => s.a === view.a), lastSeen = seen.filter(s => s.r === view.r).pop();
        const floor = lastSeen && lastSeen.floor >= 0 ? `第 ${lastSeen.floor} 楼` : '';
        const more = Math.max(0, area.rooms.length - MAX_ROOMS);
        const where = view.a !== now.a || view.r !== now.r ? `这里来过 ${seen.length} 次`
            : view.t < end ? `第 ${view.t + 1} 站，共 ${stops.length} 站`
                : present.length ? `在场 ${present.join('、')}` : '你在这里';
        info.innerHTML = `<b>${escapeHtml(room ? room.name : area.name)}</b><span>${escapeHtml([room && room.name !== area.name ? area.name : '', floor].filter(Boolean).join('，'))}</span><p>${escapeHtml(where)}${more ? `，里面还有 ${more} 处没画出来` : ''}</p>`;
    };
    const animate = (ms, step) => {
        cancelAnimationFrame(frame);
        if (still || !ms) { step(1); return draw(); }
        const began = performance.now();
        const tick = (time) => {
            if (!root.isConnected) return;
            const u = Math.min(1, Math.max(0, (time - began) / ms));
            step(u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
            draw();
            if (u < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
    };
    const goTo = (t, ms) => {
        const moved = stops[t].a !== view.a;
        Object.assign(view, { from: view.t, t, a: stops[t].a, r: stops[t].r });
        animate(ms, u => { view.walk = u; view.open = moved ? u : 1; });
    };
    // 站多时走快一点，整段回放大约不超过一分钟
    const pace = Math.max(180, Math.min(950, 60000 / stops.length));
    const stop = () => { playing = false; clearTimeout(timer); };
    const next = () => {
        if (!playing || !root.isConnected) return stop();
        if (view.t >= end) { stop(); return draw(); }
        goTo(view.t + 1, Math.min(460, pace * 0.6));
        timer = setTimeout(next, pace);
    };
    play?.addEventListener('click', () => {
        if (playing) { stop(); return draw(); }
        playing = true;
        if (view.t >= end) goTo(0, 0); else goTo(view.t, 0);
        timer = setTimeout(next, pace);
    });
    track?.addEventListener('click', (event) => {
        const box = track.getBoundingClientRect(), u = (event.clientX - box.left - 6) / (box.width - 12);
        stop();
        goTo(Math.max(0, Math.min(end, Math.floor(u * stops.length))), 460);
    });
    const pick = (target) => {
        const hit = target.closest?.('[data-a],[data-r]');
        if (!hit) return;
        stop();
        if (hit.dataset.r !== undefined) { view.r = Number(hit.dataset.r); return animate(0, () => { view.open = view.walk = 1; }); }
        const a = Number(hit.dataset.a);
        if (a === view.a) return;
        view.a = a;
        view.r = stops.slice(0, view.t + 1).filter(s => s.a === a).pop().r;
        view.from = view.t;
        animate(460, u => { view.open = u; view.walk = 1; });
    };
    svg.addEventListener('click', event => pick(event.target));
    svg.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault(); event.stopPropagation();
        pick(event.target);
    });
    draw();
}
