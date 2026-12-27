import { W, clamp, dice, esc, f, ground, lerp, placed, rows, speck, text, texture, widest } from './graphStage.js';

/**
 * @description 关系图的六种新样子：深海、红线墙、四季、邮票、头像网、黑板
 * @description 每种分两步：plan 说清每个人占多大、能站在哪（给 core/graphLayout.js 排座位），draw 拿到位置以后给出底、线、人和字的画法
 * @description 都是拼 SVG 字符串，不用图片文件；画完就不动，不占性能
 */

/** 好感 75、50、25 三条线 */
const STEPS = [75, 50, 25];
const zoneOf = (level) => (level >= 75 ? 0 : level >= 50 ? 1 : level >= 25 ? 2 : 3);

/** 好感换成高度，越喜欢你越高：人多时一半看数、一半看名次，数挤在一起也摊得开 */
function depths(G, top, bottom) {
    const known = G.all.filter(i => i !== G.me && G.level(i) !== null).sort((a, b) => G.level(b) - G.level(a));
    const n = known.length, byValue = n < 5 ? 1 : n < 10 ? 0.75 : 0.45;
    const y = new Map(known.map((i, k) => [i, lerp(top, bottom, byValue * (100 - G.level(i)) / 100 + (1 - byValue) * (n > 1 ? k / (n - 1) : 0))]));
    const line = [[100, top], ...known.map(i => [G.level(i), y.get(i)]), [0, bottom]];
    const marks = STEPS.map(v => {
        const k = Math.max(1, line.findIndex(([level]) => level < v)), [a, A] = line[k - 1], [b, B] = line[k];
        return lerp(A, B, (a - v) / (a - b || 1));
    });
    return { y, marks };
}

/** 半宽、字高这些：关系词和标签的方块占多大 */
const plate = (T, size, padX, padY, lh = 1.14) => ({ W: widest(T) * size + padX, H: T.length * size * lh + padY });

// ---------------------------------------------------------------- 深海

const sea = {
    label: '深海',
    bg: '#0b2b4c',
    css: `.v2g-sea{color:#0c3a4a}.v2g-sea header{right:auto;width:calc(258*var(--u))}.v2g-sea .v2g-note{color:#3c6570}
.v2g-sea .on .rg{stroke:#ffe9a0;stroke-width:3;stroke-opacity:1}.v2g-sea .on .nm{fill:#ffe9a0;font-weight:900}.v2g-sea .by .rg{stroke:#ffe9a0;stroke-width:1.8;stroke-opacity:1}.v2g-sea .by .nm{font-weight:700}`,
    size: (T, many) => plate(T, many ? 12.8 : 16, 4, 2),
    foot: G => i => (i === G.me ? [[-31, -18, 31, 15]] : [[-20, -20, 20, 20], G.nameBox(i, 20)]),
    plan(G, H) {
        const region = [6, 106, W - 6, H - 43], { y, marks } = depths(G, 128, H - 83);
        const lanes = [[region[1], marks[0] - 14], [marks[0] + 12, marks[1] - 14], [marks[1] + 12, marks[2] - 14], [marks[2] + 12, region[3]]].map(([a, b]) => (a > b ? [(a + b) / 2, (a + b) / 2] : [a, b]));
        return {
            region, marks,
            fixed: G.all.map(i => (i === G.me ? [322, 72] : null)),
            // 没写好感的人待在半深不浅的地方
            aim: G.scored ? G.all.map(i => (i === G.me ? null : y.get(i) ?? marks[1])) : null,
            lanes: G.scored ? G.all.map(i => (i === G.me || G.level(i) === null ? null : lanes[zoneOf(G.level(i))])) : null,
        };
    },
    draw(G, H, P, plan) {
        const top = 84, r = dice(52), foot = this.foot(G);
        const DEEP = [[0, [150, 218, 210]], [0.16, [84, 180, 190]], [0.42, [34, 118, 154]], [0.72, [17, 66, 108]], [1, [7, 24, 50]]];
        // 某个深度的水色，字的描边用它，看着像直接写在水里
        const water = (y) => {
            const u = clamp((y - top) / (H - top), 0, 1), k = Math.max(1, DEEP.findIndex(d => d[0] >= u)), [a, A] = DEEP[k - 1], [b, B] = DEEP[k];
            return `rgb(${A.map((v, q) => Math.round(lerp(v, B[q], (u - a) / (b - a))))})`;
        };
        const land = ground(G, P, placed(G, foot, P, [5, 4, 5, 4]), H);
        const wave = (y, a, l, p) => { let d = `M-4 ${y}`; for (let x = -4; x <= 420; x += 8) d += `L${x} ${f(y + a * Math.sin(x / l + p))}`; return d; };
        const fish = (x, y, s, c, o) => `<path d="M-9 0C-5-5 3-5 7-1L12-5V5L7 1C3 5-5 5-9 0Z" transform="translate(${f(x)} ${f(y)}) scale(${s})" fill="${c}" fill-opacity="${o}"/>`;
        const school = ([x, y], n, c, s, o) => Array.from({ length: n }, (_, k) => fish(x - 24 + (k % 3) * 21 + r() * 7, y - 12 + Math.floor(k / 3) * 12 + r() * 4, s, c, o)).join('');
        const jelly = ([x, y]) => `<g transform="translate(${f(x)} ${f(y - 10)})" fill="#d9f3ff" fill-opacity=".2" stroke="#d9f3ff" stroke-opacity=".34"><path d="M-16 0C-16-22 16-22 16 0 12-4 8 3 4 0 0-3-4 3-8 0-11-3-14 2-16 0Z"/><path d="M-11 2C-14 14-6 20-10 34M-4 2C-6 16 2 22-3 40M4 2C8 14 1 24 5 38M11 2C14 12 7 20 11 32" fill="none"/></g>`;
        const angler = ([x, y]) => `<g transform="translate(${f(x)} ${f(y)})"><circle cx="-33" cy="-19" r="22" fill="url(#v2g-lamp)" opacity=".8"/><path d="M-26 4C-24-12 0-18 18-7L31-15C29-5 29 5 32 14L18 7C4 18-16 16-26 9L-13 5Z" fill="#040d1b"/><path d="M-25 5l3 3 2-3.5 2.5 3.5 2.5-3.5" stroke="#c9d8de" fill="none"/><circle cx="-11" cy="-3" r="2" fill="#e8f6ff"/><path d="M-9-11C-14-25-26-28-33-20" stroke="#040d1b" stroke-width="1.8" fill="none"/><circle cx="-33" cy="-19" r="3" fill="#fff4b8"/></g>`;
        let floor = `M0 ${H}`;
        for (let x = 0; x <= W; x += 10) floor += `L${x} ${f(H - 15 - 7 * Math.sin(x / 40 + 1) - 4 * Math.sin(x / 13))}`;
        // 刻度线旁边写好感多少，挑没人的地方；两条线挨得太近就只写一条
        let last = -99;
        const scale = G.scored ? plan.marks.map((y, k) => {
            if (y - last < 24) return '';
            last = y;
            const [x] = land.gap(58, 18, y - 20, y - 2);
            return `<path d="M0 ${f(y)}H${W}" stroke="#fff" stroke-opacity=".28" stroke-dasharray="2 6"/>${text(x, y - 9, `好感 ${STEPS[k]}`, 13, '#fff', { o: 0.8 })}`;
        }).join('') : '';
        const near = land.gap(74, 42, H * 0.2, H * 0.5, 8, W - 8), far = land.gap(74, 32, H * 0.42, H * 0.72, 8, W - 8), soft = land.gap(36, 62, H * 0.4, H * 0.92, 6, W - 6), lamp = land.gap(86, 44, H * 0.74, H - 12, 8, W - 4);
        const free = (spot, limit) => spot && spot[2] < limit;
        const beams = [[40, 26, 120], [130, 40, 60], [215, 24, 30], [300, 46, -40], [380, 22, -90]].map(([x, w, d]) => `<path d="M${x} ${top + 3}h${w}L${f(x + w * 1.9 + d)} ${f(H * 0.52)}h${f(-w * 1.7)}Z"/><path d="M${f(x + w * 0.3)} ${top + 3}h${w * 0.5}L${f(x + w * 1.5 + d)} ${f(H * 0.46)}h${f(-w * 0.9)}Z"/>`).join('');
        const bubbles = Array.from({ length: 22 }, () => `<circle cx="${f(r() * W)}" cy="${f(top + 20 + r() * (H - top - 50))}" r="${f(1 + r() * 2.4)}"/>`).join('');
        return {
            title: '深海', hint: G.scored ? '越深的人越不喜欢你，点一个人看关系' : '点一个人看关系', prefer: 0.56, top: top - 26, foot, size: this.size,
            radius: i => (i === G.me ? 0 : 19),
            back: `<defs><linearGradient id="v2g-sea" gradientUnits="userSpaceOnUse" x1="0" y1="${top}" x2="0" y2="${H}">${DEEP.map(d => `<stop offset="${d[0]}" stop-color="rgb(${d[1]})"/>`).join('')}</linearGradient><radialGradient id="v2g-lamp"><stop offset="0" stop-color="#fff3b8" stop-opacity=".8"/><stop offset=".35" stop-color="#ffe9a0" stop-opacity=".3"/><stop offset="1" stop-color="#ffe9a0" stop-opacity="0"/></radialGradient><linearGradient id="v2g-beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><radialGradient id="v2g-bubble"><stop offset=".78" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".6"/></radialGradient><clipPath id="v2g-clip"><circle r="17.5"/></clipPath></defs>
<rect width="${W}" height="${H}" fill="#eef4ee"/><path d="${wave(top - 2, 3, 26, 0.6)}V${H}H-4Z" fill="#c9ebe6"/><path d="${wave(top + 1, 2.4, 19, 2)}V${H}H-4Z" fill="url(#v2g-sea)"/><g fill="url(#v2g-beam)">${beams}</g>
${free(near, 300) ? school(near, 8, '#0e4a66', 0.75, 0.45) : ''}${free(far, 200) ? school(far, 5, '#0a3350', 0.7, 0.6) : ''}${free(soft, 300) ? jelly(soft) : ''}<path d="${floor}L${W} ${H}Z" fill="#040d1b"/>${free(lamp, 500) ? angler(lamp) : ''}<g fill="none" stroke="#fff" stroke-opacity=".3">${bubbles}</g><g class="mk">${scale}</g>`,
            rest: (g, p) => `<path d="${g.d}" fill="none" stroke="#eefdff" stroke-width="1.25" stroke-opacity="${p.times ? 0.55 : 0.7}"${p.times ? ' stroke-dasharray="3 5"' : ''}/>`,
            node: i => (i === G.me ? `<path d="M-30-3H30C28 8 22 14 14 14H-14C-22 14-28 8-30-3Z" fill="#c8472e"/><path d="M-30-3H30L29 1H-29Z" fill="#fff"/><path d="M-6-3V-15H8L12-3Z" fill="#fff" stroke="#b9c7c5" stroke-width=".8"/><rect x="-2" y="-11.5" width="7" height="5" fill="#2b6f86"/>${text(0, 6.5, '你', 13.5, '#fff', { w: 900 })}`
                : `${G.face(i, 17.5, 'v2g-clip', 'rgba(255,255,255,.2)', '#fff')}<circle r="19.5" fill="url(#v2g-bubble)"/><circle class="rg" r="19.5" fill="none" stroke="#fff" stroke-width="1.2" stroke-opacity=".9"/><path d="M-15.3-7.5A17 17 0 0 1-7-15.5" stroke="#fff" stroke-width="2.2" stroke-linecap="round" fill="none" stroke-opacity=".95"/>${G.nameText(i, 28, 13, '#fff', { halo: water(P[i][1] + 28), hw: 3.4 })}`),
            glow: i => (i === G.me ? '' : `<circle cx="${f(P[i][0])}" cy="${f(P[i][1])}" r="120" fill="url(#v2g-lamp)"/>`),
            hot: (g, l, many) => `<path class="grow" pathLength="1" d="${g.d}" fill="none" stroke="#ffe9a0" stroke-width="${many ? 0.9 : 2.2}" stroke-opacity="${many ? 0.5 : 1}"/>`,
            word: (x, y, T, l, many) => rows(x, y, T, many ? 12.8 : 16, '#fff0b0', { w: 700, halo: water(y), hw: many ? 4 : 5.5 }),
        };
    },
};

// ---------------------------------------------------------------- 红线墙

const wall = {
    label: '红线墙',
    bg: '#7d5630',
    css: `.v2g-wall{--ln:.16;--off:.5}.v2g-wall .on .pp{fill:#ffe98f}
.v2g-wall header{left:calc(22*var(--u));right:calc(24*var(--u));top:calc(8*var(--u));height:calc(34*var(--u));display:flex;align-items:center;gap:calc(11*var(--u))}
.v2g-wall .v2g-title{color:#26221d;font-size:calc(19*var(--u));flex:none;max-width:60%}.v2g-wall .v2g-note{color:#6b5a45;margin:0;font-size:calc(12.5*var(--u));line-height:1.2}`,
    size: (T, many) => plate(T, many ? 12.5 : 16, 12, 7),
    tall: (G, i) => 69 + (G.rows(i, 4.4).length - 1) * 13,
    foot: G => i => [[-27, -6, 27, wall.tall(G, i) - 5]],
    plan: (G, H) => ({ region: [7, 60, W - 7, H - 9], gap: 6, anchor: [0, 1], minLength: 116 }),
    draw(G, H, P) {
        const r = dice(41), tilt = G.all.map(() => (r() - 0.5) * 8), cw = 54;
        const pin = i => { const v = G.level(i); return v === null ? '#f4f1e8' : v >= 65 ? '#d9222c' : v >= 45 ? '#f0a51e' : v >= 25 ? '#2f7fc4' : '#25262b'; };
        const note = (x, y, T, s, a) => {
            const { W: w, H: h } = plate(T, s, 12, 7);
            return `<g transform="translate(${f(x)} ${f(y)}) rotate(${a})"><rect x="${f(-w / 2 + 2)}" y="${f(-h / 2 + 3)}" width="${f(w)}" height="${f(h)}" fill="#1c0d04" fill-opacity=".38"/><rect x="${f(-w / 2)}" y="${f(-h / 2)}" width="${f(w)}" height="${f(h)}" fill="#fff6b8"/>${rows(0, 0, T, s, '#a5121d', { w: 700 })}</g>`;
        };
        const cork = texture('cork', 160, 160, (g, w, h) => {
            const q = dice(9);
            g.fillStyle = '#b98a58'; g.fillRect(0, 0, w, h);
            for (let k = 0; k < 2600; k++) { g.fillStyle = ['#a2733f', '#cfa371', '#8b5f33', '#d9b184', '#c0925f'][Math.floor(q() * 5)]; g.globalAlpha = 0.25 + q() * 0.4; g.fillRect(q() * w, q() * h, 1 + q() * 3, 1 + q() * 2); }
        }, 'image/jpeg');
        const paper = 'M12 10 397 6l3 33-60-1-4 2-90-1-70 2-92-1-3-2-70 2Z';
        const names = (i, ch) => { const R = G.rows(i, 4.4), s = Math.max(9, Math.min(12.8, 50 / widest(R))); return rows(0, ch - 15.5 - (R.length - 1) * 6.5, R, s, '#26221d', { w: 700, lh: 13 / s }); };
        return {
            title: '人物关系', hint: G.scored ? '红钉亲近，黄钉一般，蓝钉冷淡，黑钉敌意' : '点一个人看关系', top: 52, pin: 1, foot: this.foot(G), size: this.size,
            order: [...G.all].sort((a, b) => P[a][1] - P[b][1]),
            back: `<defs><pattern id="v2g-cork" width="160" height="160" patternUnits="userSpaceOnUse"><image href="${cork}" width="160" height="160"/></pattern><radialGradient id="v2g-shade" gradientUnits="userSpaceOnUse" cx="130" cy="120" r="${f(H * 0.93)}"><stop offset="0" stop-color="#ffe9c0" stop-opacity=".38"/><stop offset=".45" stop-color="#7a4a1e" stop-opacity=".1"/><stop offset="1" stop-color="#1d0e04" stop-opacity=".62"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#v2g-cork)"/><rect width="${W}" height="${H}" fill="url(#v2g-shade)"/>`,
            rest: (g, p) => (p.times ? `<path d="${g.d}" fill="none" stroke="#f0dfc4" stroke-width="1.3" stroke-opacity=".8" stroke-dasharray="4 4"/>` : `<path d="${g.d}" fill="none" stroke="#1c0d04" stroke-opacity=".28" stroke-width="1.6" transform="translate(1.5 3)"/><path d="${g.d}" fill="none" stroke="#cf1f2b" stroke-width="1.7"/>`),
            node: (i) => {
                const ch = this.tall(G, i), x = -cw / 2, v = G.favour(i);
                const photo = G.picture(i) ? G.photo(i, x + 3.5, -2, cw - 7, cw - 7) : `<rect x="${x + 3.5}" y="-2" width="${cw - 7}" height="${cw - 7}" fill="#b9ad97"/>${text(0, 23, G.initial(i), 26, '#6e6350', { w: 700 })}`;
                const flag = v === null ? '' : `<path d="M${cw / 2 - 25} 45V34a4 4 0 0 1 4-4H${cw / 2 - 3.5}V45Z" fill="${pin(i)}"/>${text(cw / 2 - 13.5, 37.8, v, String(v).length > 2 ? 10.5 : 12.5, '#fff', { w: 700 })}`;
                return `<g transform="rotate(${f(tilt[i])})"><rect x="${x + 2.5}" y="-2" width="${cw}" height="${ch}" fill="#2a1608" fill-opacity=".34"/><rect class="pp" x="${x}" y="-6" width="${cw}" height="${ch}" fill="${i === G.me ? '#fff' : '#f7f4ec'}"/>${photo}${flag}${names(i, ch)}</g><ellipse cx="2.2" cy="1.6" rx="4.6" ry="3.6" fill="#1c0d04" fill-opacity=".4"/><circle r="4.8" cy="-2" fill="${pin(i)}" stroke="#1c0d04" stroke-opacity=".25" stroke-width=".6"/><circle cx="-1.5" cy="-3.7" r="1.5" fill="#fff" fill-opacity=".8"/>`;
            },
            front: `<path d="${paper}" fill="#1c0d04" fill-opacity=".3" transform="translate(2 3)"/><path d="${paper}" fill="#f7f3e6"/>`,
            hot: (g, l, many) => `<path d="${g.d}" fill="none" stroke="#1c0d04" stroke-opacity=".34" stroke-width="${many ? 1.6 : 3}" transform="translate(2 4)"/><path class="grow" pathLength="1" d="${g.d}" fill="none" stroke="#e8202e" stroke-width="${many ? 1.3 : 3}"/>`,
            word: (x, y, T, l, many) => note(x, y, T, many ? 12.5 : 16, (l.o * 37 % 7) - 3),
        };
    },
};

// ---------------------------------------------------------------- 四季

/** 毛笔字「春夏秋冬四季」的轮廓（马善政体，SIL OFL 1.1），250 格一个字 */
const BRUSH = {
    春: 'M101-188q0-5 2-11 3-5 5-7 2 0 2-1 0 0 2 1 2 0 6 5 2 3 3 5 1 2 1 5v5h10l28 0q12 0 15 0 3 0 4 2 2 2 2 8 0 6-1 7-2 2-8 1-7 0-27-1-20-1-21-2-1-1-3 0-2 1-4 7-1 6-1 8 1 1 12 1 12 0 13 1 3 1 0 12-1 4-2 5-1 1-3 1-3 0-5 0-2-1-8-2-6 0-7 0-2 0-3 3-4 9-3 10 0 1 5 0 2 0 3 0 1-1 1-1-1-2 2-3 2-2 4-2 2 0 5 3l3 4h15q15 0 17 1 2 1 2 6 1 4-1 8 0 2-1 3-1 0-3 0-2 0-6-2-2-2-8-2-4 0-4 0-1 0-1 2 0 2 1 2 2 0 2 1 0 2 4 8 6 6 11 11 16 16 29 22 5 3 5 4 0 0 1 0 2 0 9 4 7 3 7 3 1 0 4 1 2 2 11 5 9 3 10 5 0 2 3 3 4 2 2 8-1 2-3 3-2 0-8 0-7 0-12 3-6 3-9 3-3 0-8-2-11-5-18-11-1-1-6-6-6-5-14-12l-8-7-1 2q-1 2-3 13-1 11 0 16 2 10 0 24-2 14-5 22-1 2-6 8-5 5-6 5-1 0-6-6-5-6-5-7 0-1-2-3-2-3-2-4 0-1-1-1-2 0-1-3 0-2 5-3 5-2 7-3 4-4 4-42 0-27-1-30l0-4-10 0q-9-1-11 0-1 1-8 2-6 0-10 3l-4 3-1 9q-1 9 0 10 0 0 4-1 5-2 12-4 8-2 9-1 4 2 2 12 0 4-2 5-1 1-7 2-6 2-11 3-4 1-6 1-1 0-2 6 0 14 1 15 0 1 3-1 4-1 12-3 9-2 11-2 3 0 4 3 2 6-1 11-1 3-4 4-2 1-11 2-8 1-9 2-1 1-3 1-1 0-1 2 0 2-1 6-1 5-3 6-1 1-3-1-2-2-3-6-2-3-2-7-1-5-2-6-1 0 1-4 1-4 2-8 0-5 1-25 0-20 0-24-1-4-2-5-2-2-2-3 1-2 0-1-2 0-4 2-4 3-14 13-11 11-17 14-6 3-10 6-5 3-5 3-1 0-9 4-9 5-9 4 0-1 0-2 0-2 9-9 9-8 12-11 2-2 12-13 11-11 14-15 3-4 5-6 2-3 8-12 5-9 5-10-1 0-4 2-3 2-5 2-2 0-4-2-3-2-3-5 0-2 1-3 0-1 3-2 3-3 12-6 9-2 11-4 0 0 2-5 2-4 2-6 0-3-4-1-2 1-3 2-5 4-11 0-4-2-4-5 0-2-1-3-1-2 3-4 4-4 8-5 4-2 11-3l6-1 2-7q1-6 1-9 0-2 0-2-1 0-4 0-3 1-13 3-9 2-11 2-2 0-7 3-5 2-6 3-5 5-13-3-2-2-3-3 0-1 0-4 1-4 3-5 2-1 4-3 3-1 12-2 9-1 14-2 19-4 23-4 3 0 5-1 1-1 1-3zm29 89q-2-3-5-7-2-4-5-5-3-1-4-1-1 1-6 1-2 1-4 1-1 1-3 4-3 4-4 5-14 17-12 17 2 0 3 0 3-3 18-6 15-2 17 0 1 0 3 0 3 1 5 1 1 1 2 0 0-1-2-4-2-3-3-6z',
    夏: 'M164-200q1-1 6-1 4 1 7 1 5 2 7 4 2 3 2 8 0 4-2 7-2 2-4 2-2 0-6-1-6-2-25-4-5 0-13 0-8 0-15 0-6 0-6 0 0 0 1 2 2 1 0 4-2 4-8 8-6 4-6 5 0 1 8 1 8 0 16 0 8 0 9-1 1-1 7 1 6 1 10 3 3 2 4 4 0 2 0 34l1 32-4 3q-3 4-5 7-3 3-5 3-2 0-5-3-4-4-4-5 0-2-1-3-1-1-3 3-2 3-6 5-5 3-5 4 0 1-11 14-4 4-2 5 1 0 2-2 4-4 17-6 6-1 9-2 3-2 9 0 6 1 9 4 2 1 2 4 0 2-2 8l-3 8q-1 4-3 9-4 7-2 9 1 1 12 7 14 7 23 9 12 3 29 8 3 1 7 2 5 1 7 2 2 2 0 5 0 2-2 3-2 2-4 2-2 0-7 4-5 2-9 6-6 4-20 0-14-4-33-16-11-8-14-11-3-3-5-3-3 0-6 3-3 2-4 2 0 0-4 2-4 2-5 3-2 1-9 4-6 3-8 4-2 0-5 1-4 1-6 3-2 1-7 2-4 2-7 2-3 0-4-1 0-3 11-9 14-9 25-19l10-10 3-3-4-4q-4-4-9-10-7-8-7-5 0 1-6 8-7 8-11 12-3 3-12 10-8 7-8 8 0 1-7 5-6 4-9 6-2 3-7 5-4 2-5 1-2-2 31-38 9-9 24-31 16-21 16-24 0-1-7 1-2 1-6 3-12 4-13 4-2 0-13 6-11 6-12 6-1 0-7-2-5-3-6-4-2-3 5-7 6-4 21-10l12-4 0-7q1-8 2-16 1-8 1-25 0-12 1-14 0-2 2-4 3-3 5-4 1 0 7-10 6-10 6-12 0-1-1-1-3 0-9 1-6 2-8 2-2 2-8 3-6 1-7 3-1 2-3 1-3-1-9-4-9-5-9-8 0-3 9-6 6-2 18-4l21-3q13-2 54-4 20 0 20 0zm-33 50q-1-1-7-2-7-1-8-2-2 0-2 0-1 1-12 1-11 1-14 3-3 1-4 2 0 1-1 5-1 5 0 6 1 1 5-2 8-5 23-5 3 0 4 1 1 0 2 2 3 7-1 10-1 1-16 1-15 0-16 1-1 1-1 3 0 4 0 6 0 3 0 3 1 0 5-2 4-2 14-4 10-3 12-3 2 0 4 0 2 2 1 12 0 2-3 4-3 1-8 1-4 0-10 1-6 2-10 0-4-1-5 0-1 1 0 4 1 3 0 8 0 4 0 4 0 1 1 1 3 0 14-3 11-3 13-4 4-3 14-2 5 1 6 0 1-2 1-26 0-23-1-24zm-17 96q-4 1-7-2-4-2-4 0-1 1 4 5 4 3 8 7 5 3 6 3 1 0 3-5 2-5 2-8 0-2-1-2-1 0-11 2z',
    秋: 'M110-122q4-9 5-9 1 0 3-3 3-2 3-2 1 0 2 5 2 6 2 11 1 6 2 8 3 2 1 13-2 10-6 15-2 2-6 1-3-1-6-4l-4-4v-11q0-9 0-12 1-2 4-8zm-43-22q2-2 2-2 1 0 2 2 3 2 5 6 2 3 4 5 3 2 4 1 1 0 7 0 7 0 8 0 1 1 3 6 2 5 1 7-1 3-3 3-1 0-5 0-5 0-9 2-4 1-5 2-1 2-1 12l0 8 4 0q3 0 8 1 4 1 8 2 4 1 6 5 2 4 2 15 0 3-2 5-1 1-5 2l-3 2-6-6q-6-6-10-9-3-3-4-3 0 1 0 2-2 8-2 41 0 19-2 27-2 9-6 17-4 6-7 1-2-3-3-11-1-8 0-11 1-2 1-28 1-27-1-27-1 0-14 15-9 8-13 12-5 3-11 7-10 5-10 5 0 0 0 0 0-1 2-3 1-3 4-7 3-4 8-10 13-18 15-21 1-4 3-5 0-2 1-4 1-1 3-4 2-4 7-13 4-9 3-9 0-1-10 5-9 6-13 9-5 4-7 4-3 0-7-2-5-2-5-4 0-5 2-8 1-2 21-12 20-10 23-10 0 0 2-3 0-3 0-7 0-3 2-6 2-2 2-4 0 0 1-2zm75-30q4-1 4-2 2 0 8 8l4 3 0 13q0 12 0 18-3 16-1 16 1 0 6-5 18-19 21-22 1-2 4-3 3 0 6 1 3 1 3 2 0 1 3 5l4 4-1 4q-1 2-4 5-2 3-4 3-1 0-5 2-4 4-18 10-11 6-14 8-4 2-4 4 0 2 6 9 7 11 9 16 3 4 7 9 4 6 6 8 6 8 43 29 7 4 10 6 2 2 4 6 1 3 1 4 0 1-3 1-15 2-24 6-8 4-10 3-4-1-17-12-14-12-19-19-8-10-14-20-5-9-5-12 0-3-3 0-1 1-2 4-5 8-19 26-7 11-12 15-4 5-10 9-4 2-10 5-7 3-8 3-4 0 0-5 2-1 3-3 4-4 11-12 6-8 9-10 11-12 23-56 2-5 5-23 3-18 3-35 0-1 0-4-1-15 0-18 0-3 3-4 1 0 1 0zm-65-13q1-2 3-2 0 1 5 3 4 4 5 4 1 0 4 3 3 3 2 5-2 2-1 2 1 0-3 5-4 5-5 5-1 0-3 1-10 9-24 14-23 7-24 5-1-2 1-4 2-3 5-5 4-2 10-7 5-4 8-9 2-3 7-8 5-5 6-7 2-3 4-5z',
    冬: 'M86-21q5-3 15-2 9 1 16 5 9 4 13 12 5 8 2 16-1 4-3 6-2 1-9 0-6 0-8-2-2-2-10-11-10-11-18-14-2-1-3-2-1-1-1-3 1-2 2-3 1-1 4-2zm6-37q-3-3-4-6-1-2-2-3-1-1 0-2 2-1 2-3 0-1 0-2 0-1 9-1 9 1 16 5 7 3 9 6 2 4 2 13 0 5-10 9-2 2-5 1-2-1-8-8zm-9-121l7-14h4q4 0 7 2 3 2 7 9l2 3-2 5q-4 7-7 11-3 3-3 4 0 1-2 1-1 0-4 3-2 3-4 5-2 2 0 3 1 1 2 1 2 0 2 1 0 1 2 3 3 1 6 3l2 3 2-4q5-6 6-10 1-2 2-2 3-2-3-5-5-1-5-3 0-2 3-4 7-4 16-5 8-1 12 2 9 7 11 11 2 4-4 8-10 8-10 10 0 1-5 6-4 4-5 8-2 2-1 2 0 1 3 4 4 2 11 7 7 4 8 4 1 0 1 1 0 1 4 3l12 5q7 4 11 5 4 1 20 6 16 5 23 6 6 1 12 3 6 2 9 2 3 1 3 2 0 1-4 4-4 4-5 4-1 0-5 2-4 2-9 4-5 1-10 3-5 2-5 4-1 1-6 1-6 0-12-3-6-2-16-6-8-5-10-7 0 0-6-4-15-8-34-27-7-6-9-7-1-1-7 6-7 6-8 6 0 0-4 3-3 3-4 3-1 0-3 2-1 2-15 10-14 9-22 13-11 6-22 8-10 1-9-1 0-2 7-6 11-6 29-19 9-7 10-7 2 0 17-16 16-15 16-17 0-2-7-8-6-7-6-7 0-6-13 6 0 0 0 1-4 3-11 8-7 5-9 5-4 0 6-13 6-8 7-9 2-2 10-15 8-13 14-26z',
    四: 'M116-64q4-1 14-1 7 0 9 0 1 1 3 3 2 3 2 8 1 5-1 9l-2 4-23 0q-16 0-21 1-5 0-7 2-10 4-16-1-5-5-3-13 0-2 16-7 16-5 29-5zm-92-57q-2-6-1-8 1-2 2-2 5 0 12 6 5 4 6 9 2 4 3 16 1 14 5 27 3 14 6 17 3 3 3 10 0 13-6 16-3 2-4 2-4 0-10-13-5-9-5-17-1-8-1-10-2-3-4-24-2-17-6-29zm56-14q1-3 2-4 0 0 4 0 8 2 11 6 2 3 2 9 0 5-2 8-2 3-2 6 0 4-4 11-3 5-9 13-6 8-8 8-2 0-8 5-6 5-8 5-2 0-1 0 0-1 3-6 2-4 4-7 1-3 2-4 4-6 8-20 4-14 4-20 0-6 2-10zm35-9q6-3 11 0 4 4 2 18-2 10-1 12 1 2 9 2 8-1 14 2 6 3 8 5 1 2 1 9 1 10-1 12-2 2-12 2-14 1-18 0-4 0-7-3-3-2-5-10-3-5-4-16-2-11-3-19 0-7 2-8 1 0 1-2 0-2 3-4zm-59-11q13-3 17-5 4-1 14-2 10 0 12 0 1 0 21 2 20 1 30 2 10 1 28 6 20 4 25 6 5 2 11 4 12 6 13 15 0 5-1 14-1 9-2 13-2 3-2 7 0 5-5 23-6 17-7 19-2 1-2 3 0 2-4 7-4 5-8 9-5 4-7 6-3 3-7 6-4 3-6 3-4 0-6 2-2 1-6-1-4-2-4-2 0-1-4-5-4-3-5-3-1 0-3-3-2-3-2-5-1-2 2-3 2-2 8-5 10-5 14-9 4-4 9-13 7-15 10-27 1-9 3-17 4-17 0-21-2-3-18-7-16-4-29-7-18-3-40-4-22-1-32 1-19 4-26 6-7 2-11 6-2 3-4 3-2 0-4-2-2-3-2-5 0-10 30-17z',
    季: 'M118-206q2-4 12 2 5 4 7 7 2 3 2 7 0 3-1 3 0 1-2 1-2 0-4 1-2 1-7 3-5 2-5 3 0 0 2 2 2 3 2 4 0 2 2 4 2 1 3 2 2 0 13-1 13-2 17-4 13-7 25 3 8 7 3 10-2 1-17 2-12 1-26 2-14 2-14 2-1 1 4 5 2 2 7 6 8 6 13 9 4 3 17 9 46 23 49 26 0 0 0 2 1 2 0 2 0 1-2 2-2 0-4 0-1-1-10 0-10 1-10 2 0 1-3 2-4 1-5 1-2 0-10-5-9-6-10-6 0 0 0 0 0-1-3-3-3-2-8-6-5-4-7-5-3-3-11-11-7-9-9-12-1-1-2-2-1 0-1 1-1 1 0 6 0 6 0 18-1 11-2 14 0 2 0 2 1 0 3 0 4 0 6-1 1-2 7-1 4 1 5 2 2 1 3 2 4 8-1 12-2 2-8 6-7 5-9 7-1 1-1 2 0 1 2 3 4 4 5 7 1 2 1 3 1 0 3 0 3-1 14-2 11 0 14-2 3-2 6-2 3 0 6 2 3 1 5 2 5 2 6 7 2 4-1 8-3 5-13 1-10-4-27-2-3 0-6 0h-3l0 16q1 16 0 21-2 4-2 5 0 1-1 5-2 3-3 5-1 2-1 3-1 2-1 2-1 0-5 5-3 5-5 5-1 0-2 1 0 1-6 3-7 1-10 1-2 1-2-2-5-8-5-10 0-1-4-4-5-4-10-10-6-5-10-8-4-2-5-3 0-1 1-1 1 0 3 2 10 4 15 8 3 2 4 1 1-1 6 1 9 3 16 0 2-2 3-3 1-1 2-6 3-7 3-19 0-13-1-14 0-1-4 0-4 2-15 4-15 3-20 5-5 1-7 4-3 3-13-2-9-5-5-8 6-4 37-12 17-4 21-5 3 0 4-1 0 0-1-2-1-2-3-1-1 1-2-1-1-3-2-3-2-2-2-6 0-1 3-2 3-2 6-2 3 0 3-1 0-1 2-4 2-2 4-5 2-4 2-5 0 0-4 0-4 0-6 2-1 2-4 3-2 0-2-1-2-2-11 2-5 3-7 3-1 0-4-2-3-1-4-2-1 0 0-2 2-1 4-3 2-2 6-3 4-3 6-4 1-1 1-2-1-2 0-4 2-6 5-28 0-6-2-5-2 1-4 5-3 4-11 11-7 7-10 9-3 1-6 5-5 6-19 13l-10 6q-16 9-16 8-1 0-1-1 0-1 8-8 25-21 42-40 19-22 18-23 0 0-9 2-10 3-14 5-14 6-20 5-10-3-9-6 1-2 3-3 4-3 20-8 17-6 30-9 8-2 10-3 1-1 1-7 0-4 0-5-1-1-2-1-3 0-5 2-3 2-10 3-7 1-10 2-2 1-3 0 0 0 0-2 1-2 7-7 8-6 11-9 3-3 3-4 0-2 2-2 2 0 6-4 5-5 5-6 0-1 2-1 1 0 3-2z',
};
const brush = (chars, size, fill) => [...chars].map((c, k) => `<path d="${BRUSH[c]}" transform="translate(${f(k * size)} 0) scale(${f(size * 40) / 10000})" fill="${fill}"/>`).join('');

const season = {
    label: '四季',
    bg: '#f5bfcb',
    css: `.v2g-season{color:#4a2832;--ln:.2;--off:.45}.v2g-season header{right:calc(100*var(--u))}.v2g-season .v2g-title svg{display:block;width:calc(56*var(--u));height:calc(27*var(--u))}.v2g-season .v2g-note{color:#86505f}
.v2g-season .on .rg{fill:#c8322b}.v2g-season .by .nm{font-weight:900}.v2g-season .on .nm{font-weight:900;fill:#b3261e}`,
    size: (T, many) => (many ? plate(T, 12.5, 5, 1) : plate(T, 15.5, 13, 7)),
    foot: G => i => (i === G.me ? [[-23, -23, 23, 23]] : [[-18.5, -18.5, 18.5, 18.5], G.nameBox(i, 18.5)]),
    plan(G, H) {
        const region = [6, 98, W - 6, H - 11];
        // 哪一季人多，哪一季就高一点；没写好感的人在夏天和秋天里随便站
        const count = [1, 1, 1, 1];
        for (const i of G.all) if (i !== G.me) { const v = G.level(i); if (v === null) { count[1] += 0.5; count[2] += 0.5; } else count[zoneOf(v)]++; }
        const total = count.reduce((a, b) => a + b, 0), low = 62 * Math.max(1, G.Z), rest = H - 98 - low * 4;
        let y = 98;
        const edges = count.slice(0, 3).map(c => (y += low + rest * c / total));
        const under = 35 * G.Z + 22, lanes = [[104, edges[0] - under], [edges[0] + 11, edges[1] - under], [edges[1] + 11, edges[2] - under], [edges[2] + 13, H - 11 - 34 * G.Z]];
        return {
            region, edges,
            fixed: G.all.map(i => (i === G.me ? [352, 62] : null)),
            lanes: G.scored ? G.all.map(i => { if (i === G.me) return null; const v = G.level(i); return v === null ? [lanes[1][0], lanes[2][1]] : lanes[zoneOf(v)]; }) : null,
        };
    },
    draw(G, H, P, plan) {
        const r = dice(77), foot = this.foot(G), Y = plan.edges, top = [0, ...Y], bottom = [...Y, H];
        const S = [['春', '#fbe0e4', '#f5bfcb', '#c96a80', '好感 75 以上'], ['夏', '#cfe9c4', '#9ccf9f', '#4d8f5c', '50 到 75'], ['秋', '#f7d79a', '#eaa25c', '#b5622a', '25 到 50'], ['冬', '#e6eff6', '#b9cde0', '#6d8cab', '25 以下']];
        const land = ground(G, P, [...placed(G, foot, P, [4, 4, 4, 3]), [0, 0, 300, 62]], H);
        // 撕纸的毛边
        const torn = (y, a, seed) => { const q = dice(seed); let d = '', v = 0; for (let x = -6; x <= 418; x += 4) { v = v * 0.7 + (q() - 0.5) * a; d += `${d ? 'L' : 'M'}${x} ${f(y + Math.sin(x / 61 + seed) * 5 + v)}`; } return d; };
        const layers = Y.map((y, k) => { const d = torn(y, 5, 11 + k * 6), e = torn(y - 5, 6.5, 31 + k * 9); return `<path d="${e}V${H}H-6Z" fill="#6a4a52" fill-opacity=".1" transform="translate(0 -5)"/><path d="${e}V${H}H-6Z" fill="#fffdf9"/><path d="${d}V${H}H-6Z" fill="url(#v2g-season${k + 1})"/>`; }).join('');
        const turn = (x, y, a, s, body, extra = '') => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(a)}) scale(${f(s * 10) / 10})"${extra}>${body}</g>`;
        const star = (step, body) => Array.from({ length: 360 / step }, (_, k) => `<path d="${body}" transform="rotate(${k * step})"/>`).join('');
        const bits = [
            (x, y, s, a) => turn(x, y, a, s, `<g fill="#fff4f7">${star(72, 'M0 0C-7-5-6-14-1.5-15L0-13 1.5-15C6-14 7-5 0 0Z')}</g><circle r="2.2" fill="#e0607e"/>`),
            (x, y, s, a, k) => turn(x, y, a, s, `<path d="M0 14C-10 6-9-8 0-16 9-8 10 6 0 14Z" fill="${['#74b57c', '#8cc68d', '#5fa56e'][k % 3]}"/><path d="M0 18V-10M0 6l-5-4M0 6l5-4M0-1l-4-4M0-1l4-4" stroke="#fff" stroke-opacity=".6" fill="none"/>`),
            (x, y, s, a, k) => turn(x, y, a, s, `<path d="M0-16 3-8 9-11 7.5-3 15-2 9 3 11 8 3 6 1 8V15H-1V8L-3 6-11 8-9 3-15-2-7.5-3-9-11-3-8Z" fill="${['#d3622e', '#c94f2f', '#e08a3a'][k % 3]}"/>`),
            (x, y, s, a) => turn(x, y, a, s, star(60, 'M0 0V-13M0-8l-3.5-3.5M0-8l3.5-3.5'), ' stroke="#fff" stroke-width="1.7" stroke-linecap="round" fill="none"'),
        ];
        const names = S.map(([name, , , ink, range], k) => {
            const spot = land.gap(92, 62, top[k] + (k ? 8 : 60), Math.max(top[k] + 72, bottom[k] - 6), 4, W - 4);
            if (!spot || spot[2] > 1600) return '';
            const [x, y] = spot;
            return `<g transform="translate(${f(x - 22)} ${f(y + 12)})" opacity=".62">${brush(name, 44, ink)}</g>${G.scored ? text(x, y + 24, range, 13, ink) : ''}`;
        }).join('');
        // 花、叶、雪随手撒在没人的地方，大小和方向都不一样
        const scatter = S.map((_, k) => Array.from({ length: [7, 7, 9, 6][k] }, (__, n) => {
            const s = [0.5, 1, 0.7, 0.4][n % 4] * (0.85 + r() * 0.4), z = 17 * s;
            let best = null;
            for (let t = 0; t < 60; t++) { const x = 8 + r() * (W - 16), y = top[k] + 12 + r() * Math.max(1, bottom[k] - top[k] - 22), c = land.crowd(x, y, z * 2 + 4, z * 2 + 4); if (!best || c < best[2]) best = [x, y, c]; }
            const angle = r() * 360;
            if (best[2] > 60) return '';
            land.taken(best[0], best[1], z * 2 + 18, z * 2 + 18);
            return bits[k](best[0], best[1], s, angle, n);
        }).join('')).join('');
        const petals = Array.from({ length: 34 }, () => { const x = r() * W, y = 8 + r() * (Y[0] - 14), a = r() * 180, o = 0.5 + r() * 0.4; return land.crowd(x, y, 8, 8) > 12 ? '' : `<path d="M0-3.6C3-2 3 2 0 3.6-3 2-3-2 0-3.6Z" transform="translate(${f(x)} ${f(y)}) rotate(${f(a)})" fill="#fff" fill-opacity="${f(o)}"/>`; }).join('');
        const flakes = Array.from({ length: 46 }, () => `<circle cx="${f(r() * W)}" cy="${f(Y[2] + 14 + r() * (H - Y[2] - 16))}" r="${f(0.8 + r() * 1.5)}"/>`).join('');
        // 关系词写在撕下来的小纸条上
        const slip = (x, y, T, s) => {
            const { W: w, H: h } = plate(T, s, 13, 7), q = dice(Math.round(x * 7 + y) + 1), j = () => (q() - 0.5) * 2.4, d = [];
            for (let a = 0; a <= w; a += 5) d.push([x - w / 2 + a, y - h / 2 + j()]);
            for (let a = 0; a <= h; a += 5) d.push([x + w / 2 + j(), y - h / 2 + a]);
            for (let a = w; a >= 0; a -= 5) d.push([x - w / 2 + a, y + h / 2 + j()]);
            for (let a = h; a >= 0; a -= 5) d.push([x - w / 2 + j(), y - h / 2 + a]);
            const path = `M${d.map(p => p.map(f).join(' ')).join('L')}Z`;
            return `<path d="${path}" fill="#6a4a52" fill-opacity=".28" transform="translate(1 2.5)"/><path d="${path}" fill="#fffdf8"/>${rows(x, y, T, s, '#b3261e', { w: 900 })}`;
        };
        const ground4 = y => { let k = 0; while (k < 3 && y > Y[k]) k++; return S[k][1]; };
        return {
            title: '四季', brush: `<svg viewBox="0 0 56 27"><g transform="translate(0 23)">${brush('四季', 28, '#4a2832')}</g></svg>`,
            hint: G.scored ? '喜欢你的在春天，讨厌你的在冬天' : '点一个人看关系', prefer: 0.52, top: 58, foot, size: this.size,
            radius: i => (i === G.me ? 22 : 18),
            back: `<defs><clipPath id="v2g-clip"><circle r="16"/></clipPath><pattern id="v2g-paper" width="140" height="140" patternUnits="userSpaceOnUse"><image href="${speck(140, [128, 120, 116], 190, 5)}" width="140" height="140"/></pattern>${S.map(([, a, b], k) => `<linearGradient id="v2g-season${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('')}</defs>
<rect width="${W}" height="${H}" fill="url(#v2g-season0)"/>${layers}${scatter}${names}${petals}<g fill="#fff" fill-opacity=".85">${flakes}</g><rect width="${W}" height="${H}" fill="url(#v2g-paper)" opacity=".07"/>`,
            rest: (g, p) => `<path d="${g.d}" fill="none" stroke="#5b3b47" stroke-width="1.2" stroke-opacity="${p.times ? 0.5 : 0.62}"${p.times ? ' stroke-dasharray="3 4"' : ''}/>`,
            node: i => (i === G.me ? `<circle r="22" fill="#d8432f"/>${text(0, 0, '你', 20, '#fff', { w: 900 })}`
                : `<circle r="18.5" cy="2" fill="#5b3b47" fill-opacity=".22"/><circle class="rg" r="18.5" fill="#fffdf9"/>${G.face(i, 16, 'v2g-clip', '#efe3dc', '#7a5a5f')}${G.nameText(i, 27, 13, '#33242a', { w: 600, halo: ground4(P[i][1] + 20), hw: 3.4 })}`),
            hot: (g, l, many) => `<path class="grow" pathLength="1" d="${g.d}" fill="none" stroke="#c8322b" stroke-width="${many ? 1 : 2.5}" stroke-opacity="${many ? 0.6 : 1}"/>`,
            word: (x, y, T, l, many) => (many ? rows(x, y, T, 12.5, '#b3261e', { w: 700, halo: '#fffdf8', hw: 4 }) : slip(x, y, T, 15.5)),
        };
    },
};

// ---------------------------------------------------------------- 邮票

const stamp = {
    label: '邮票',
    bg: '#f3e9d5',
    css: `.v2g-stamp{color:#2c2a26;--ln:.2;--off:.42}.v2g-stamp header{left:calc(22*var(--u));top:calc(15*var(--u))}.v2g-stamp .v2g-title{font-family:"Noto Serif SC","Songti SC",STSong,serif}.v2g-stamp .v2g-note{color:#6a5c48}
.v2g-stamp .on .rg{fill:#ffd84d}`,
    size: (T, many) => (many ? plate(T, 12.5, 6, 2) : plate(T, 15.5, 14, 9)),
    tall: (G, i) => 68 + (G.rows(i, 4.2).length - 1) * 12,
    foot: G => i => (i === G.me ? [[-25, -25, 25, 25]] : [[-28, -34, 28, stamp.tall(G, i) - 34]]),
    plan: (G, H) => ({ region: [16, 70 + G.headroom, W - 16, H - 19], gap: 7, minLength: 118 }),
    draw(G, H, P) {
        const r = dice(88), tilt = G.all.map(() => (r() - 0.5) * 6), INK = ['#1f7a78', '#b8343c', '#6a7a2a', '#2f4f93', '#b8701c'];
        // 齿孔边
        const teeth = new Map();
        const perforated = (h) => {
            if (teeth.has(h)) return teeth.get(h);
            const w = 56, nx = 9, ny = Math.round(h / 6.2), sx = w / nx / 2, sy = h / ny / 2, q = 1.75, a = `a${q} ${q} 0 0 0 `;
            const side = (n, move, bite) => Array.from({ length: n }, () => move + bite + move).join('');
            const d = `M${-w / 2} -34${side(nx, `h${f(sx - q)}`, `${a}${q * 2} 0`)}${side(ny, `v${f(sy - q)}`, `${a}0 ${q * 2}`)}${side(nx, `h${f(q - sx)}`, `${a}${-q * 2} 0`)}${side(ny, `v${f(q - sy)}`, `${a}0 ${-q * 2}`)}Z`;
            teeth.set(h, d);
            return d;
        };
        // 航空信封的红蓝边
        const border = ['#cf3d3d', '#2f5fa8'].map((color, c) => {
            let d = '';
            const bar = (x, y, across, n) => { for (let k = c * 1.5; k < n; k += 3) d += across ? `M${x + k * 12} ${y}h7l-5 7h-7Z` : `M${x} ${y + k * 12}v7l7-5v-7Z`; };
            bar(0, 0, true, 40); bar(5, H - 7, true, 40); bar(0, 6, false, H / 12); bar(405, 6, false, H / 12);
            return `<path d="${d}" fill="${color}"/>`;
        }).join('');
        const postmark = (x, y, a) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${a})" fill="none" stroke="#2b2f3a" stroke-opacity=".3"><circle r="21"/><circle r="15"/><path d="M22-9q6-4 12 0t12 0 12 0M22-3q6-4 12 0t12 0 12 0M22 3q6-4 12 0t12 0 12 0M22 9q6-4 12 0t12 0 12 0M-15-3H15M-15 4H15"/></g>`;
        const marks = [[Math.floor(G.n / 4), 40, -40, -14], [Math.floor(G.n / 2), -40, 36, 10]].filter(([i]) => i !== G.me && i < G.n).map(([i, dx, dy, a]) => postmark(P[i][0] + dx, P[i][1] + dy, a)).join('');
        const seal = (() => {
            const n = 16, at = (q, a) => `${f(q * Math.cos(a))} ${f(q * Math.sin(a))}`, step = 2 * Math.PI / n;
            const wax = `M${at(22.5, 0)}${Array.from({ length: n }, (_, k) => `Q${at(28, (k + 0.5) * step)} ${at(22.5, (k + 1) * step)}`).join('')}Z`;
            return `<path d="${wax}" fill="#6d1117" transform="translate(1 2.5)" fill-opacity=".4"/><path d="${wax}" fill="#b3222b"/><circle r="17" fill="#a01c25" stroke="#7d1119" stroke-width="1.4"/><path d="M-12-12A17 17 0 0 1 6-16" stroke="#f0898c" stroke-width="1.6" fill="none" stroke-linecap="round"/>${text(0, 0, '你', 19, '#ffd9d2', { w: 900 })}`;
        })();
        const price = (i) => {
            const v = G.favour(i);
            if (v === null) return '';
            const s = String(v), size = s.length > 2 ? 11 : 12.5;
            return `<text x="-20.5" y="-17" font-size="${size}" font-weight="900" fill="#fff">${esc(s)}<tspan font-size="9.6" dx=".3">分</tspan></text>`;
        };
        return {
            title: '邮票', hint: G.scored ? '面值几分，就是对你几分好感' : '点一个人看关系', pad: 1, top: 58, edge: 7, foot: this.foot(G), size: this.size,
            order: [...G.all].sort((a, b) => P[a][1] - P[b][1]),
            back: `<defs><pattern id="v2g-paper" width="150" height="150" patternUnits="userSpaceOnUse"><image href="${speck(150, [120, 100, 74], 200, 5)}" width="150" height="150"/></pattern></defs><rect width="${W}" height="${H}" fill="#f3e9d5"/><rect width="${W}" height="${H}" fill="url(#v2g-paper)" opacity=".06"/>${border}${marks}${postmark(330, 34, -8)}`,
            rest: (g, p) => `<path d="${g.d}" fill="none" stroke="#2f4f86" stroke-width="1.5" stroke-opacity="${p.times ? 0.6 : 0.78}" stroke-dasharray="${p.times ? '1.5 5' : '6 4'}"/>`,
            node: (i) => {
                if (i === G.me) return seal;
                const h = this.tall(G, i), d = perforated(h), ink = INK[G.circle[i] % INK.length], R = G.rows(i, 4.2), s = Math.max(9, Math.min(13, 47 / widest(R)));
                const photo = G.picture(i) ? G.photo(i, -22.5, -28.5, 45, 42) : `<rect x="-22.5" y="-28.5" width="45" height="42" fill="#fff" fill-opacity=".82"/>${text(3, -6, G.initial(i), 25, ink, { w: 700, o: 0.8 })}`;
                return `<g transform="rotate(${f(tilt[i])})"><path d="${d}" fill="#4a3a22" fill-opacity=".3" transform="translate(1.5 2.5)"/><path class="rg" d="${d}" fill="#fffdf6"/><rect x="-24" y="-30" width="48" height="${h - 8}" fill="${ink}"/>${photo}${G.favour(i) === null ? '' : `<path d="M-22.5-28.5h26l-6 13.5h-20Z" fill="${ink}"/>`}${price(i)}${rows(0, 22 + (R.length - 1) * 6, R, s, '#fff', { w: 700, lh: 12.6 / s })}</g>`;
            },
            hot: (g, l, many) => `<path class="grow" pathLength="1" d="${g.d}" fill="none" stroke="#cf2f2f" stroke-width="${many ? 1 : 2.8}" stroke-opacity="${many ? 0.75 : 1}"/>`,
            word: (x, y, T, l, many) => {
                const s = many ? 12.5 : 15.5, { W: w, H: h } = plate(T, s, many ? 6 : 13, many ? 2 : 8), a = many ? 0 : (l.o * 37 % 9) - 4;
                return `<g transform="translate(${f(x)} ${f(y)}) rotate(${a})"><rect x="${f(-w / 2)}" y="${f(-h / 2)}" width="${f(w)}" height="${f(h)}" rx="${many ? 2 : 4}" fill="#fffaf0"${many ? '' : ' stroke="#cf2f2f" stroke-width="2"'}/>${many ? '' : `<rect x="${f(-w / 2 + 2.5)}" y="${f(-h / 2 + 2.5)}" width="${f(w - 5)}" height="${f(h - 5)}" rx="2" fill="none" stroke="#cf2f2f" stroke-width=".7"/>`}${rows(0, 0, T, s, '#c22727', { w: 900 })}</g>`;
            },
        };
    },
};

// ---------------------------------------------------------------- 头像网

const net = {
    label: '头像网',
    bg: '#17181a',
    css: `.v2g-net{color:#f4f2ee;--ln:.2;--off:.36}.v2g-net .v2g-note{color:#a9a69f}
.v2g-net .on .rg{stroke:#fff}.v2g-net .on .nm{font-weight:900;fill:#ffc27a}.v2g-net .by .nm{font-weight:700;fill:#fff}`,
    size: (T, many) => (many ? plate(T, 12.8, 4, 1) : plate(T, 16, 10, 4)),
    foot: G => i => [[-20.5, -20.5, 20.5, 20.5], G.nameBox(i, 20.5, 13, 17.5), ...(G.favour(i) === null ? [] : [[5, -23.5, 27, -7.5]])],
    plan: (G, H) => ({ region: [8, 66 + G.headroom, W - 8, H - 13], gap: 3 }),
    draw(G, H, P) {
        const back = '#17181a';
        const ring = (i) => {
            const v = G.favour(i);
            if (v === null) return '<circle class="rg" r="19" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="2.4"/>';
            const level = G.level(i), w = String(v).length > 2 ? 24 : 20;
            return `<circle r="19" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="2.4"/>${level ? `<circle class="rg" r="19" fill="none" stroke="#f09a35" stroke-width="2.6" pathLength="100" stroke-dasharray="${level} 200" stroke-linecap="round" transform="rotate(-90)"/>` : ''}<g transform="translate(15.5 -15.5)"><rect x="${-w / 2}" y="-7.5" width="${w}" height="15" rx="7.5" fill="${back}" stroke="#f09a35" stroke-opacity=".7" stroke-width=".9"/>${text(0, 0, v, 11, '#ffc98a', { w: 700 })}</g>`;
        };
        return {
            title: '人物关系', hint: G.scored ? '圈越满越喜欢你，点一个人看关系' : '点一个人看关系', foot: this.foot(G), size: this.size, radius: () => 20.5,
            back: `<defs><clipPath id="v2g-clip"><circle r="17"/></clipPath><radialGradient id="v2g-dark" gradientUnits="userSpaceOnUse" cx="206" cy="${f(H * 0.45)}" r="${f(H * 0.59)}"><stop offset="0" stop-color="#232528"/><stop offset="1" stop-color="#141517"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#v2g-dark)"/>`,
            rest: (g, p) => `<path d="${g.d}" fill="none" stroke="#e4e1da" stroke-width="1.25" stroke-opacity="${p.times ? 0.5 : 0.68}"${p.times ? ' stroke-dasharray="4 4"' : ''}/>`,
            node: i => `${G.face(i, 17, 'v2g-clip', '#2c2e32', '#cfccc4')}${i === G.me ? '<circle class="rg" r="19" fill="none" stroke="#fff" stroke-width="2.2"/>' : ring(i)}${G.nameText(i, 29.5, 13, i === G.me ? '#fff' : '#f0eee9', { w: i === G.me ? 700 : 500, halo: back, hw: 3.6 })}`,
            hot: (g, l, many) => `<path class="grow" pathLength="1" d="${g.d}" fill="none" stroke="#f09a35" stroke-width="${many ? 1 : 2.4}" stroke-opacity="${many ? 0.7 : 1}" stroke-linecap="round"/>`,
            word: (x, y, T, l, many) => rows(x, y, T, many ? 12.8 : 16, '#ffc27a', { w: 700, halo: '#1c1d20', hw: many ? 4 : 9 }),
        };
    },
};

// ---------------------------------------------------------------- 黑板

const CHALK = "'ZCOOL KuaiLe',sans-serif";

const chalk = {
    label: '黑板',
    bg: '#23463b',
    /** 粉笔字体，只有选了黑板才读；没有的字用系统字体 */
    font: ['ZCOOL KuaiLe', new URL('../../assets/fonts/ZCOOLKuaiLe.woff2', import.meta.url).href],
    css: `.v2g-chalk{color:#f4f6ee;--ln:.24;--off:.38}.v2g-chalk header{left:calc(22*var(--u));right:calc(22*var(--u));top:calc(18*var(--u));font-family:${CHALK}}.v2g-chalk .v2g-title{font-weight:400;font-size:calc(26*var(--u));letter-spacing:.04em}.v2g-chalk .v2g-note{color:#cfe0d6;font-size:calc(14*var(--u))}
.v2g-chalk .on .rg{fill:#ffe06e}.v2g-chalk .on .nm{fill:#ffe06e}`,
    size: (T, many) => (many ? plate(T, 13.5, 3, 2, 1.12) : plate(T, 18, 6, 2, 1.12)),
    foot: G => i => [[-19, -21, G.favour(i) === null ? 19 : 31, 19], G.nameBox(i, 19, 14.2, 18)],
    plan: (G, H) => ({ region: [18, 80 + G.headroom, W - 18, H - 43], minLength: 106 }),
    draw(G, H, P) {
        const r = dice(45), foot = this.foot(G), tilt = G.all.map(() => (r() - 0.5) * 7);
        // 粉笔的颗粒，当作画笔颜色用
        const grain = (name, color, seed) => `<pattern id="v2g-chalk-${name}" width="64" height="64" patternUnits="userSpaceOnUse"><image href="${texture(`chalk-${name}`, 192, 192, (g, w, h) => {
            const q = dice(seed), d = g.createImageData(w, h);
            for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
                const a = q() < 0.17 ? 40 + q() * 90 : 190 + q() * 65;
                for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) d.data.set([...color, a], ((y + v) * w + x + u) * 4);
            }
            g.putImageData(d, 0, 0);
        })}" width="64" height="64"/></pattern>`;
        const board = texture(`board-${H}`, W, H, (g, w, h) => {
            const q = dice(15);
            g.fillStyle = '#23463b'; g.fillRect(0, 0, w, h); g.lineCap = 'round';
            for (let k = 0; k < 34; k++) {
                g.strokeStyle = `rgba(214,232,222,${0.012 + q() * 0.022})`; g.lineWidth = 22 + q() * 34; g.beginPath();
                const x = q() * w, y = q() * h, a = -0.5 + q() * 0.5;
                g.moveTo(x, y); g.quadraticCurveTo(x + 90, y + 90 * a, x + 60 + q() * 180, y + 160 * a); g.stroke();
            }
            for (let k = 0; k < 2600; k++) { g.fillStyle = `rgba(236,246,240,${q() * 0.09})`; g.fillRect(q() * w, q() * h, 1, 1); }
        }, 'image/jpeg');
        // 手画的线，有一点抖
        const hand = (g, seed, a) => {
            const q = dice(seed + 3), n = Math.max(3, Math.round(g.L / 16)), o = Array.from({ length: n + 1 }, (_, k) => g.at(k / n).map(v => v + (q() - 0.5) * a));
            let d = `M${o[0].map(f)}`;
            for (let k = 1; k < n; k++) d += `Q${o[k].map(f)} ${f((o[k][0] + o[k + 1][0]) / 2)} ${f((o[k][1] + o[k + 1][1]) / 2)}`;
            return `${d}L${o[n].map(f)}`;
        };
        const magnet = i => { const v = G.level(i); return v === null ? '#fff' : ['#4b5563', '#3c7fc0', '#39a06a', '#e8b02e', '#e2493b'][Math.min(4, Math.floor(v / 20))]; };
        const petals = (step, body) => Array.from({ length: 360 / step }, (_, k) => `<g transform="rotate(${k * step})">${body}</g>`).join('');
        const DOODLE = ['<path d="M-9 7C-11-3-8-9-7-10L-3-6H3L7-10C8-9 11-3 9 7ZM-4-1v1M4-1v1M-1.5 3q1.5 1.5 3 0M-15 1l5 1M-15 5l5-1M15 1l-5 1M15 5l-5-1"/>', `<circle r="6"/>${petals(45, '<path d="M0-9.5V-13"/>')}`, `${petals(72, '<ellipse cy="-6.5" rx="3.4" ry="4.6"/>')}<circle r="2"/>`];
        const doodles = ground(G, P, placed(G, foot, P, [4, 4, 4, 4]), H).spots(7, 28, 24, 82, H - 48, 18, W - 18, 5).map(([x, y], k) => `<g transform="translate(${f(x)} ${f(y)})">${DOODLE[k % 3]}</g>`).join('');
        return {
            title: '人物关系', hint: G.scored ? '粉色数字是对你的好感' : '点一个人看关系', pad: 1, top: 76, low: 34, foot, size: this.size,
            back: `<defs>${grain('white', [246, 248, 240], 3)}${grain('yellow', [255, 224, 110], 7)}${grain('pink', [255, 164, 186], 11)}<linearGradient id="v2g-wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c99a63"/><stop offset="1" stop-color="#94673a"/></linearGradient></defs>
<image href="${board}" width="${W}" height="${H}" preserveAspectRatio="none"/><g class="dd" fill="none" stroke="url(#v2g-chalk-white)" stroke-width="1.5" stroke-linecap="round" opacity=".5">${doodles}</g><path d="M0 0H${W}V${H}H0ZM9 9V${H - 26}H${W - 9}V9Z" fill-rule="evenodd" fill="url(#v2g-wood)"/><path d="M9 ${H - 26}V9H${W - 9}V${H - 26}" fill="none" stroke="#0f241d" stroke-opacity=".6" stroke-width="2.5"/><rect y="${H - 26}" width="${W}" height="7" fill="#7a5128"/><g stroke-linecap="round" stroke-width="7"><path d="M60 ${H - 29}h30" stroke="#f6f8f0"/><path d="M106 ${H - 29}h20" stroke="#ffe06e"/><path d="M142 ${H - 29}h26" stroke="#ffa4ba"/></g><rect x="306" y="${H - 42}" width="62" height="16" rx="2.5" fill="#3f4d63"/><rect x="306" y="${H - 31}" width="62" height="6" fill="#e9e4d6"/>`,
            rest: (g, p, k) => `<path d="${hand(g, k * 5, 1.4)}" fill="none" stroke="url(#v2g-chalk-white)" stroke-width="1.7" stroke-opacity="${p.times ? 0.6 : 0.8}" stroke-linecap="round"${p.times ? ' stroke-dasharray="3 6"' : ''}/>`,
            node: (i) => {
                const photo = G.picture(i) ? G.photo(i, -17, -16, 34, 33) : `<rect x="-17" y="-16" width="34" height="33" fill="#cfd8cf"/>${text(0, 1.5, G.initial(i), 19, '#47594f', { w: 700 })}`;
                return `<g transform="rotate(${f(tilt[i])})"><rect x="-17" y="-15.5" width="36" height="36" fill="#0c1f18" fill-opacity=".45"/><rect class="rg" x="-19" y="-18" width="38" height="37" fill="#fbf9f1"/>${photo}</g><ellipse cx="1" cy="-17" rx="4.8" ry="4.2" fill="#0c1f18" fill-opacity=".4"/><circle cy="-18.5" r="4.6" fill="${magnet(i)}"/><circle cx="-1.4" cy="-20" r="1.4" fill="#fff" fill-opacity=".75"/>${G.favour(i) === null ? '' : text(20.5, -12, G.favour(i), String(G.favour(i)).length > 2 ? 12 : 14, 'url(#v2g-chalk-pink)', { a: 'start', ff: CHALK })}${G.nameText(i, 28.5, 14.2, 'url(#v2g-chalk-white)', { ff: CHALK, halo: '#264a3f', hw: 3.6 })}`;
            },
            hot: (g, l, many) => `<path d="${hand(g, l.o * 3, many ? 1 : 1.8)}" fill="none" stroke="url(#v2g-chalk-yellow)" stroke-width="${many ? 1.2 : 3.4}" stroke-linecap="round"/>${many ? '' : `<path d="${hand(g, l.o * 3 + 50, 3)}" fill="none" stroke="url(#v2g-chalk-yellow)" stroke-width="1.3" stroke-opacity=".6" stroke-linecap="round"/>`}`,
            word: (x, y, T, l, many) => rows(x, y, T, many ? 13.5 : 18, 'url(#v2g-chalk-yellow)', { ff: CHALK, w: 400, lh: 1.1, halo: '#264a3f', hw: many ? 4 : 9 }),
        };
    },
};

export const SCENES = { sea, wall, season, stamp, net, chalk };
