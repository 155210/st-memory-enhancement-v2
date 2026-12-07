import { V2 } from './v2keys.js';

/**
 * @description 剧情接回（第一步，纯数据）：分支插件把「原线 1..分支点 + 分支剧情 + 原线 Y53 之后的楼层」拼成一个新聊天文件，
 * @description 写文件之前调用这里，把新文件里表格2 的数据补齐、楼号对齐，并留一个待处理标记。
 * @description - 原线 Y53 之后每层的表格快照只存单元格 id，内容在原线聊天的主存储里：把这些格子复制进新文件
 * @description - 大总结的「楼层范围」、程序写大总结的楼层、资料卡的楼号：原线楼号 ≥ sourceStart 的加上偏移
 * @description - 撤回大总结的记录、请求缓存：清掉（楼层和内容都对不上了）
 * @description - 新复制进来的格子按分支插件给的日期平移函数平移日期
 * @description 不发请求、不弹窗、不碰当前打开的聊天。新聊天打开后由 branchMerge.js 检查标记，让用户选怎么处理表格。
 */

export const MERGE_KEY = V2.branchMerge || 'memory_enhancement_v2_branch_merge';

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const clean = (v) => String(v ?? '').trim();
const stripMark = (h) => clean(h).replace(/^[#!！]+/, '');

/** 表头叫这个的列存的是楼层号 */
export const FLOOR_RANGE_HEADERS = ['楼层范围', '楼层'];

/**
 * 按天数平移文本里的日期：2025年6月14日、2025-06-14、2025/6/14（保留原来的写法和补零）
 * @param {string} text
 * @param {number} days
 */
export function shiftDatesByDays(text, days) {
    if (!days || typeof text !== 'string') return text;
    const shift = (y, m, d) => {
        const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
        if (Number.isNaN(date.getTime())) return null;
        date.setUTCDate(date.getUTCDate() + days);
        return [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
    };
    const pad = (n, like) => (like.length >= 2 ? String(n).padStart(2, '0') : String(n));
    return text
        .replace(/(\d{4})年(\d{1,2})月(\d{1,2})日/g, (all, y, m, d) => {
            const r = shift(y, m, d);
            return r ? `${r[0]}年${pad(r[1], m)}月${pad(r[2], d)}日` : all;
        })
        .replace(/(\d{4})([-/])(\d{1,2})\2(\d{1,2})(?!\d)/g, (all, y, sep, m, d) => {
            const r = shift(y, m, d);
            return r ? `${r[0]}${sep}${pad(r[1], m)}${sep}${pad(r[2], d)}` : all;
        });
}

/** 楼层号文本（「53-80」「第 60 层」）里原线楼号 ≥ from 的加上 offset */
export function shiftFloorText(text, from, offset) {
    if (!offset || typeof text !== 'string') return text;
    return text.replace(/\d+/g, (n) => (Number(n) >= from ? String(Number(n) + offset) : n));
}

/** 一个快照里引用到的格子：{ sheetUid: Set(cellUid) } */
function collectRefs(hash, into) {
    if (!isObj(hash)) return into;
    for (const [sheetUid, rows] of Object.entries(hash)) {
        if (!Array.isArray(rows)) continue;
        const set = into[sheetUid] ||= new Set();
        rows.forEach(row => Array.isArray(row) && row.forEach(uid => uid && set.add(uid)));
    }
    return into;
}

/**
 * 写新聊天文件前调用
 * @param {{ metadata: Object, messages: Object[] }} merged 新文件的 chat_metadata（从分支文件复制）和消息数组，就地修改
 * @param {Object} options
 * @param {Object} options.sourceMetadata 原线聊天的 chat_metadata
 * @param {number} options.branchPoint 分支点在原线的楼号（新文件 0..branchPoint 和原线一样）
 * @param {number} options.sourceStart 原线被接回的第一层楼号
 * @param {number} options.mergedStart 这一层在新文件里的楼号
 * @param {number} options.count 接回的层数
 * @param {(text: string) => string} [options.shiftText] 日期平移函数（和分支插件平移正文用同一个）
 * @param {number} [options.dateShiftDays] 没有 shiftText 时按天数平移
 * @param {Object[]} [options.sourceMessages] 原线消息（可选，用来找原线 Y53 之前最后一份表格）
 * @returns {{ ok: boolean, notes: string[], copiedCells: number, offset: number }}
 */
export function prepareMergedChat(merged, options = {}) {
    const notes = [];
    const fail = (text) => ({ ok: false, notes: [...notes, text], copiedCells: 0, offset: 0 });
    const meta = merged?.metadata;
    const messages = merged?.messages;
    const src = options.sourceMetadata;
    if (!isObj(meta) || !Array.isArray(messages)) return fail('表格2：没收到新聊天的 metadata 或消息');
    if (!isObj(src)) return fail('表格2：没收到原线聊天的 metadata，没法复制表格内容');
    const branchPoint = Number(options.branchPoint);
    const sourceStart = Number(options.sourceStart);
    const mergedStart = Number(options.mergedStart);
    const count = Number(options.count ?? (messages.length - mergedStart));
    if (![branchPoint, sourceStart, mergedStart, count].every(Number.isInteger) || sourceStart <= branchPoint || mergedStart <= branchPoint || count < 0) {
        return fail(`表格2：楼号不对（分支点 ${options.branchPoint}，原线起点 ${options.sourceStart}，新文件起点 ${options.mergedStart}，层数 ${options.count}）`);
    }
    const offset = mergedStart - sourceStart;
    const userShift = typeof options.shiftText === 'function' ? options.shiftText : null;
    const days = Number(options.dateShiftDays) || 0;
    const shiftDate = (text) => {
        if (typeof text !== 'string' || !text) return text;
        try { return userShift ? String(userShift(text) ?? text) : shiftDatesByDays(text, days); } catch (e) { return text; }
    };

    const srcSheets = Array.isArray(src[V2.chatSheets]) ? src[V2.chatSheets] : [];
    if (!srcSheets.length) {
        notes.push('原线聊天没有表格2 的数据，表格不用处理');
        return { ok: true, notes, copiedCells: 0, offset };
    }
    const dstSheets = Array.isArray(meta[V2.chatSheets]) ? meta[V2.chatSheets] : (meta[V2.chatSheets] = []);

    // 原线 Y53 之前最后一份表格：有原线消息就从里面找，否则用新文件分支点以前的（两边一样）
    let basePrev = null;
    if (Array.isArray(options.sourceMessages)) {
        for (let i = Math.min(sourceStart, options.sourceMessages.length) - 1; i >= 0 && !basePrev; i--) {
            const m = options.sourceMessages[i];
            if (m && !m.is_user && isObj(m[V2.pieceHash])) basePrev = clone(m[V2.pieceHash]);
        }
    }

    // 1. 复制格子
    const refs = {};
    const end = Math.min(messages.length, mergedStart + count);
    for (let i = mergedStart; i < end; i++) collectRefs(messages[i]?.[V2.pieceHash], refs);
    if (basePrev) collectRefs(basePrev, refs);
    // 分支点以前的楼层、分支自己的楼层用到的格子：这些是共用的，不能动
    const kept = {};
    for (let i = 0; i < Math.min(mergedStart, messages.length); i++) collectRefs(messages[i]?.[V2.pieceHash], kept);

    const srcCellMaps = new Map(srcSheets.map(s => [s.uid, new Map((s.cellHistory || []).map(c => [c?.uid, c]))]));
    let copied = 0, adjusted = 0, missing = 0, addedSheets = 0, shiftedRanges = 0;
    for (const [sheetUid, uids] of Object.entries(refs)) {
        const srcSheet = srcSheets.find(s => s.uid === sheetUid);
        let dst = dstSheets.find(s => s.uid === sheetUid);
        if (!dst) {
            if (!srcSheet) { missing += uids.size; continue; }
            // 分支文件里没有这张表（分支之后才加的）：整张表搬过来，格子在下面按「新格子」处理
            dst = clone(srcSheet);
            dst.cellHistory = (dst.cellHistory || []).filter(c => !uids.has(c?.uid) || c?.type === 'sheet_origin');
            dstSheets.push(dst);
            addedSheets++;
        }
        dst.cellHistory ||= [];
        const have = new Map(dst.cellHistory.map(c => [c?.uid, c]));
        const srcCells = srcCellMaps.get(sheetUid) || new Map();
        const keptCells = kept[sheetUid] || new Set();
        // 哪些格子在楼层范围列：看原线快照里的表头
        const rangeCells = rangeColumnCells(messages, mergedStart, end, sheetUid, (uid) => srcCells.get(uid) || have.get(uid));
        for (const uid of uids) {
            // 分支文件里已经有这个格子：先把原线写长了、再回头开分支时，酒馆会把原线的全部格子一起带进分支文件。
            // 只有接回的楼层在用的（前面的楼层都没引用），和新复制的一样要平移；前面楼层也在用的不动
            const own = have.get(uid);
            if (own && keptCells.has(uid)) continue;
            const cell = own || srcCells.get(uid);
            if (!cell) { missing++; continue; }
            const copy = own || clone(cell);
            const isData = !copy.type || copy.type === 'cell';
            let changed = false;
            if (isData && copy.data && typeof copy.data.value === 'string') {
                let value = shiftDate(copy.data.value);
                if (rangeCells.has(uid)) {
                    const shifted = shiftFloorText(value, sourceStart, offset);
                    if (shifted !== value) shiftedRanges++;
                    value = shifted;
                }
                changed = value !== copy.data.value;
                copy.data.value = value;
            }
            if (own) { if (changed) adjusted++; continue; }
            dst.cellHistory.push(copy);
            have.set(uid, copy);
            copied++;
        }
    }
    if (missing) notes.push(`有 ${missing} 个格子在原线里也找不到，那几格会显示为空`);
    if (addedSheets) notes.push(`分支文件里没有的 ${addedSheets} 张表从原线搬了过来`);

    // 2. 楼号：程序写大总结的楼层、资料卡
    const mapFloor = (f) => (Number.isInteger(f) && f >= sourceStart ? f + offset : null);
    const dstSummary = isObj(meta[V2.summaryState]) ? meta[V2.summaryState] : null;
    const srcSummary = isObj(src[V2.summaryState]) ? src[V2.summaryState] : null;
    if (dstSummary || srcSummary) {
        const own = (dstSummary?.summaryFloors || []).filter(f => Number.isInteger(f) && f < mergedStart);
        const moved = (srcSummary?.summaryFloors || []).map(mapFloor).filter(f => f !== null);
        meta[V2.summaryState] = { ...(dstSummary || {}), summaryFloors: [...new Set([...own, ...moved])].sort((a, b) => a - b).slice(-50), cache: {} };
    }
    delete meta[V2.summaryUndo];
    mergeCharacterCard(meta, src, { sourceStart, mergedStart, offset });

    // 3. 标记：打开新聊天后让用户选怎么处理表格
    meta[MERGE_KEY] = {
        version: 1,
        status: 'pending',
        at: new Date().toISOString(),
        branchPoint, sourceStart, mergedStart, count: end - mergedStart, offset,
        dateShiftDays: days || null,
        sourceChatName: options.sourceChatName ?? null,
        branchChatName: options.branchChatName ?? null,
        basePrev,
        copiedCells: copied,
        adjustedCells: adjusted,
        shiftedRanges,
    };
    notes.push(`表格2：复制了 ${copied} 个格子${adjusted ? `，分支文件里原有的 ${adjusted} 个格子改了日期或楼号` : ''}${shiftedRanges ? `，${shiftedRanges} 处楼层范围加了 ${offset}` : ''}；打开新聊天后会问你怎么接表格`);
    return { ok: true, notes, copiedCells: copied, offset };
}

/** 这些楼层的快照里，表头是「楼层范围」那一列的格子 */
function rangeColumnCells(messages, from, to, sheetUid, findCell) {
    const out = new Set();
    for (let i = from; i < to; i++) {
        const rows = messages[i]?.[V2.pieceHash]?.[sheetUid];
        if (!Array.isArray(rows) || !rows.length) continue;
        const header = rows[0] || [];
        header.forEach((uid, col) => {
            if (col === 0) return;
            const name = stripMark(findCell(uid)?.data?.value);
            if (!FLOOR_RANGE_HEADERS.includes(name)) return;
            for (let r = 1; r < rows.length; r++) rows[r]?.[col] && out.add(rows[r][col]);
        });
    }
    return out;
}

/** 资料卡：分支的数据保留，原线 sourceStart 之后的曲线、出场、最新状态、书签挪过来并改楼号 */
function mergeCharacterCard(meta, src, { sourceStart, mergedStart, offset }) {
    const key = V2.characterCard;
    const theirs = src[key];
    if (!isObj(theirs)) return;
    const mine = isObj(meta[key]) ? meta[key] : (meta[key] = {});
    const later = (f) => Number.isFinite(Number(f)) && Number(f) >= sourceStart;
    const move = (f) => Number(f) + offset;
    const kept = (f) => Number.isFinite(Number(f)) && Number(f) < mergedStart;

    // 最新状态：原线后面的更新
    mine.status = isObj(mine.status) ? mine.status : {};
    for (const [name, st] of Object.entries(theirs.status || {})) {
        if (!isObj(st) || !later(st.floor)) continue;
        const own = mine.status[name];
        const copy = clone(st);
        copy.floor = move(st.floor);
        if (later(st.prevFloor)) copy.prevFloor = move(st.prevFloor);
        else if (own) { copy.prev = own.fields ?? null; copy.prevFloor = own.floor ?? null; }
        else { copy.prev = null; copy.prevFloor = null; }
        mine.status[name] = copy;
    }
    // 曲线
    mine.history = isObj(mine.history) ? mine.history : {};
    for (const [name, fields] of Object.entries(theirs.history || {})) {
        if (!isObj(fields)) continue;
        const target = mine.history[name] ||= {};
        for (const [field, points] of Object.entries(fields)) {
            if (!Array.isArray(points)) continue;
            const moved = points.filter(p => p && later(p.f)).map(p => ({ ...p, f: move(p.f) }));
            if (!moved.length) continue;
            const own = (target[field] || []).filter(p => p && kept(p.f));
            target[field] = [...own, ...moved].sort((a, b) => a.f - b.f).slice(-50);
        }
    }
    // 出场
    mine.appear = isObj(mine.appear) ? mine.appear : {};
    for (const [name, a] of Object.entries(theirs.appear || {})) {
        if (!isObj(a)) continue;
        const moved = (a.recent || []).filter(later).map(move);
        if (!moved.length) continue;
        const own = mine.appear[name];
        const recent = [...new Set([...(own?.recent || []).filter(kept), ...moved])].sort((x, y) => x - y).slice(-30);
        mine.appear[name] = {
            first: Math.min(own?.first ?? moved[0], moved[0]),
            last: Math.max(own?.last ?? 0, moved[moved.length - 1]),
            count: (own?.count || 0) + moved.length,
            recent,
        };
    }
    // 书签
    mine.bookmarks = Array.isArray(mine.bookmarks) ? mine.bookmarks : [];
    const ids = new Set(mine.bookmarks.map(b => b?.id));
    for (const b of theirs.bookmarks || []) {
        if (!isObj(b) || !later(b.floor) || ids.has(b.id)) continue;
        const copy = clone(b);
        const old = b.floor;
        copy.floor = move(old);
        if (typeof copy.label === 'string') copy.label = copy.label.replace(`第 ${old} 楼`, `第 ${copy.floor} 楼`);
        if (isObj(copy.status)) for (const st of Object.values(copy.status)) if (isObj(st) && later(st.floor)) st.floor = move(st.floor);
        mine.bookmarks.push(copy);
    }
    mine.bookmarks.sort((a, b) => (a.at || 0) - (b.at || 0));
    // 置顶、标签、备注、头像：分支没有的从原线补
    if (Array.isArray(theirs.pins)) mine.pins = [...new Set([...(Array.isArray(mine.pins) ? mine.pins : []), ...theirs.pins])];
    for (const k of ['tags', 'notes', 'avatars', 'avatarFull', 'viewed']) {
        if (!isObj(theirs[k])) continue;
        mine[k] = isObj(mine[k]) ? mine[k] : {};
        for (const [p, v] of Object.entries(theirs[k])) if (mine[k][p] === undefined) mine[k][p] = clone(v);
    }
}
