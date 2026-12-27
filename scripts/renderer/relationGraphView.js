import { BASE, EDITOR, USER } from '../../core/manager.js';
import { attachGraphInteraction, buildGraph, layoutGraph, renderGraphSvg } from '../../core/relationGraph.js';
import { collectPeople } from '../../core/graphData.js';
import { createLayout } from '../../core/graphLayout.js';
import { loadSheetsFilled } from '../../core/sheetRepair.js';
import { SCENES } from './graphScenes.js';
import { W, cast, roomFor, stage } from './graphStage.js';

/**
 * @description 人物关系图的窗口：上面一个选框换样子，下面是图。选了什么记在设置里（v2_graph_style）
 * @description - 原版：圆点加线，能拖能缩放，和以前一样
 * @description - 其余六种：带头像和好感的整张画，占满屏幕（样子在 graphScenes.js，点击在 graphStage.js）
 * @description 点开关系图才加载这个文件；只画选中的那一种，关掉就没了；不发给 AI
 */

/** 设置里的值 → 选框里的名字 */
export const STYLES = [['classic', '原版'], ...['sea', 'wall', 'season', 'stamp', 'net', 'chalk'].map(k => [k, SCENES[k].label])];
export const graphStyle = () => (STYLES.some(([k]) => k === USER.tableBaseSetting.v2_graph_style) ? USER.tableBaseSetting.v2_graph_style : 'classic');

/** 新样子最多画几个人（不含你） */
const MAX_PEOPLE = 40;
const SEATS_KEY = 'v2_graph_seats';
const nextTurn = () => new Promise(resolve => setTimeout(resolve));

export async function openRelationGraph() {
    const { piece } = BASE.getLastSheetsPiece();
    const sheets = piece ? loadSheetsFilled(piece) : [];
    const graph = buildGraph(sheets, 30);
    if (graph.nodes.length <= 1) return EDITOR.error('角色表里还没有角色');

    const root = document.createElement('div');
    root.className = 'v2g-root';
    root.innerHTML = `<div class="v2g-bar"><label>样子 <select class="text_pole v2g-style">${STYLES.map(([k, name]) => `<option value="${k}">${name}</option>`).join('')}</select></label>
<div class="menu_button menu_button_icon v2g-reset"><i class="fa-solid fa-arrows-rotate"></i><a>重置位置</a></div>
<div class="menu_button v2g-close" role="button" tabindex="0" title="关闭" aria-label="关闭"><i class="fa-solid fa-xmark"></i></div></div><div class="v2g-holder"></div>`;
    const holder = root.querySelector('.v2g-holder'), select = root.querySelector('.v2g-style');
    let people = null, turn = 0;
    const draw = async () => {
        const style = graphStyle(), dialog = root.closest('dialog, .popup'), mine = ++turn;
        select.value = style;
        dialog?.classList.toggle('v2g-full', style !== 'classic');
        root.classList.toggle('is-classic', style === 'classic');
        holder.className = 'v2g-holder';
        holder.style.background = '';
        if (style === 'classic') return drawClassic(root, holder, graph);
        people ??= cast(collectPeople(sheets, MAX_PEOPLE), myPicture());
        await drawScene(holder, SCENES[style], style, people, () => mine === turn && root.isConnected);
    };
    select.addEventListener('change', () => {
        USER.tableBaseSetting.v2_graph_style = select.value;
        $('#table_v2_graph_style').val(select.value);
        draw();
    });
    root.querySelector('.v2g-reset').addEventListener('click', draw);
    // 占满屏幕时酒馆自己的「确定」藏起来了，用右上角的叉关
    root.querySelector('.v2g-close').addEventListener('click', () => root.closest('dialog, .popup')?.querySelector('.popup-button-ok')?.click());
    // 手机转了方向就按新的大小重画
    let width = window.innerWidth;
    const resized = () => { if (Math.abs(window.innerWidth - width) > 40) { width = window.innerWidth; draw(); } };
    window.addEventListener('resize', resized);
    const closed = EDITOR.callGenericPopup(root, EDITOR.POPUP_TYPE.TEXT, '', { wide: true, large: true });
    await nextTurn();
    draw();
    await closed;
    turn = -1;
    window.removeEventListener('resize', resized);
}

/** 你的头像：最近一条你说的话旁边那张，没有就用人设里选中的那张 */
function myPicture() {
    const pics = document.querySelectorAll('#chat .mes[is_user="true"] .avatar img');
    return (pics[pics.length - 1] || document.querySelector('#user_avatar_block .avatar-container.selected img'))?.getAttribute('src') || '';
}

/** 原版：按最初的布局画；拖动、缩放、聚焦都在这张图里，重置就是重画 */
function drawClassic(root, holder, graph) {
    // 画布按屏幕大小来：手机竖屏就画成竖的，1 个单位约等于 1 像素，字不会被缩得太小
    const width = Math.max(320, Math.round(Math.min(window.innerWidth, 1000) - 48));
    const height = Math.max(400, Math.round(window.innerHeight * 0.68));
    const pos = layoutGraph(graph, width, height);
    const touch = window.matchMedia?.('(pointer: coarse)')?.matches;
    const hint = (graph.nodes.length > 10 ? '点一个人只看他的关系和关系词，再点一次复原。' : '') + (touch ? '拖圆点调位置，单指拖空白处平移，双指捏合缩放。' : '拖圆点调位置，拖空白处平移，滚轮缩放。');
    holder.innerHTML = `<p style="margin:0 0 4px;font-size:13px">灰色实线：对你的关系；彩色实线：角色关系表里角色之间的关系；虚线：在大总结里一起出现过，越深越常一起。${hint}</p>${renderGraphSvg(graph, pos, width, height)}`;
    attachGraphInteraction(holder.querySelector('svg'), graph, pos);
}

// ---------------------------------------------------------------- 新样子

/** 人多的图要高一点才摆得开 */
const leastHeight = (n) => (n <= 8 ? 520 : n <= 16 ? 600 : n <= 24 ? 660 : n <= 32 ? 700 : 733);

async function drawScene(holder, scene, style, G, alive) {
    holder.classList.add('v2g-scene', `v2g-${style}`);
    holder.style.background = scene.bg;
    holder.innerHTML = `<style>${scene.css}</style><div class="v2g-wait">正在给 ${G.n} 个人排座位…</div>`;
    await nextTurn();
    if (!alive()) return;
    // 手机上占满宽度；电脑上按窗口高度放大，像一张竖着的画
    const roomy = window.innerWidth > 700, bar = holder.previousElementSibling?.offsetHeight || 0;
    const wideRoom = roomy ? window.innerWidth * 0.9 : Math.max(280, holder.clientWidth), highRoom = Math.max(360, window.innerHeight * (roomy ? 0.94 : 1) - bar);
    const u = Math.min(wideRoom / W, Math.max(1, highRoom / 733));
    const seats = await seatsFor(scene, style, G, Math.max(leastHeight(G.n), Math.round(highRoom / u)), alive);
    if (!seats || !alive()) return;
    if (scene.font) await loadFont(...scene.font);
    if (!alive()) return;
    const canvas = document.createElement('div');
    canvas.className = 'v2g-canvas';
    canvas.style.width = `${Math.floor(W * u)}px`;
    canvas.style.setProperty('--u', `${u}px`);
    stage(canvas, scene.draw(G, seats.H, seats.P, seats.plan), G, seats.H, seats.P);
    holder.querySelector('.v2g-wait').replaceWith(canvas);
}

/** 粉笔字体；读不到就算了，用系统字体 */
async function loadFont(name, url) {
    if ([...document.fonts].some(x => x.family.replace(/["']/g, '') === name)) return;
    try {
        const face = new FontFace(name, `url("${url}")`);
        await Promise.race([face.load(), new Promise((_, no) => setTimeout(no, 4000, new Error('太慢')))]);
        document.fonts.add(face);
    } catch (e) { console.warn('[v2 关系图] 粉笔字体没读到', e); }
}

/**
 * 排座位，或者拿上次排好的
 * - 什么都没变：直接用
 * - 人还是差不多那些人：从上次的位置出发小调，大家不会满屏乱跑
 * - 头一回：从头排，一小段一小段地算，页面不卡
 */
async function seatsFor(scene, style, G, wanted, alive) {
    const saved = savedSeats(), who = G.all.map(G.name);
    const last = saved.find(s => s.style === style && s.names.filter(n => who.includes(n)).length >= Math.max(s.names.length, who.length) * 0.6);
    // 手机的地址栏收起放下，高度会差几十像素，照旧用上次的高度
    const H = last && Math.abs(last.H - wanted) <= 60 ? last.H : wanted;
    const plan = scene.plan(G, H), foot = scene.foot(G), size = (T) => scene.size(T, false);
    const problem = {
        ...plan,
        boxes: G.all.map(i => foot(i).map(b => b.map(v => Math.round(v * G.Z * 10) / 10))),
        links: G.pairs.map(p => ({ a: p.a, b: p.b, room: roomFor(p.word, size) })),
        you: { who: G.me, room: G.yours.map(w => (w ? roomFor(w, size) : null)) },
        limitMs: 400 + 42 * G.n,
    };
    const print = fingerprint(JSON.stringify(problem));
    if (last?.print === print) return { H, plan, P: who.map(n => last.seats[last.names.indexOf(n)]) };
    if (last && last.H === H) problem.start = who.map(n => last.seats[last.names.indexOf(n)] || null);
    const layout = createLayout(problem);
    while (!layout.run(24)) { await nextTurn(); if (!alive()) return null; }
    const P = layout.places();
    try {
        localStorage.setItem(SEATS_KEY, JSON.stringify([{ style, H, print, names: who, seats: P }, ...saved.filter(s => s !== last)].slice(0, 14)));
    } catch { /* 存不下就下次再排 */ }
    return { H, plan, P };
}

function savedSeats() {
    try {
        const list = JSON.parse(localStorage.getItem(SEATS_KEY) || '[]');
        return Array.isArray(list) ? list.filter(s => Array.isArray(s?.names) && Array.isArray(s.seats) && s.names.length === s.seats.length) : [];
    } catch { return []; }
}

/** 一段文字的指纹，用来看表格变了没有 */
function fingerprint(text) {
    let a = 5381, b = 52711;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = (a * 33 ^ c) >>> 0; b = (b * 31 + c) >>> 0; }
    return `${a.toString(36)}-${b.toString(36)}`;
}
