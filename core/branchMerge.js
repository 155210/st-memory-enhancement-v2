import { isSystemNotice } from './chatText.js';
import { BASE, USER } from './manager.js';
import { V2 } from './v2keys.js';
import { Cell } from './table/cell.js';
import { completePieceHash } from './sheetRepair.js';
import { isArchiveSheet, shouldIgnoreAiEdit } from './summaryManager.js';
import { getHeaders, isNameKeyedSheet, parseNameCell, stripColumnMark } from './rowIdentity.js';
import { isPairSheet } from './sendTiers.js';
import { MERGE_KEY } from './branchMergePrepare.js';

/**
 * @description 剧情接回（第二步，在新聊天里）：prepareMergedChat 留下待处理标记后，用户打开新聊天时选一种处理表格的办法
 * @description A 重放（推荐）：从分支最后一层的表格出发，把接回的每一层里的 <tableEdit> 指令按顺序重新执行一遍；
 * @description   原线那层表格里有、但指令解释不了的变化（程序写的大总结、清掉的任务、两步填表、手动改的格子）列出来，默认补上；
 * @description   updateRow/deleteRow 的行号在分支后可能指向别的行：按原线那一行的内容找到对应行再执行，找不到的跳过并列出来
 * @description B 原样：接回的楼层用原线的表格（分支里新记的东西从接回那层起就看不到了）
 * @description C AI 补填：清掉接回楼层的表格，用「从头回填表格」让 AI 重新填
 * @description 全程不发请求（C 除外），确认前不存盘。
 */

const clean = (v) => String(v ?? '').trim();
const copyHash = (hash) => Object.fromEntries(Object.entries(hash || {}).map(([uid, rows]) => [uid, (rows || []).map(row => [...row])]));
const rowText = (values) => values.join('\u0001');

/** 当前聊天的接回标记 */
export function mergeMarker() {
    return USER.getContext()?.chatMetadata?.[MERGE_KEY] || null;
}

export function pendingMerge() {
    const marker = mergeMarker();
    return marker && marker.status === 'pending' ? marker : null;
}

/** 接回的楼层号 */
function mergedFloors(marker) {
    const chat = USER.getContext().chat || [];
    const end = Math.min(chat.length, marker.mergedStart + marker.count);
    const floors = [];
    for (let i = marker.mergedStart; i < end; i++) floors.push(i);
    return floors;
}

// ---------------------------------------------------------------- 读表

/** 表格实例当前状态的数据行 */
function liveRows(sheet) {
    const rows = [];
    for (let r = 1; r < sheet.getRowCount(); r++) rows.push((sheet.getCellsByRowIndex(r) || []).slice(1).map(c => clean(c?.data?.value)));
    return rows;
}

/** 快照里某张表的数据行（不改表格实例） */
function snapshotRows(hash, sheet) {
    const rows = hash?.[sheet.uid];
    if (!Array.isArray(rows)) return [];
    return rows.slice(1).map(row => (row || []).slice(1).map(uid => clean(sheet.cells.get(uid)?.data?.value)));
}

function rowKey(sheet, values) {
    const first = clean(values[0]);
    if (!first) return '';
    // 角色关系表：同一个「角色A」有很多行，要两个人一起才认得出是哪一行
    if (isPairSheet(sheet)) return [values[0], values[1]].map(v => parseNameCell(v).primary.replace(/\s+/g, '').toLowerCase()).join('→');
    return isNameKeyedSheet(sheet) ? parseNameCell(first).primary.replace(/\s+/g, '').toLowerCase() : first;
}

function indexesWhere(rows, test) {
    const out = [];
    rows.forEach((row, i) => { if (test(row)) out.push(i); });
    return out;
}

/** 第一列会重复的表（物品表的「拥有人」、任务表的「角色」、时空表的「日期」）：第一列相同不等于同一行 */
const REPEATED_FIRST = /^(角色|人物|对象|日期|时间)$|拥有人|持有人|所属/;
function firstColumnRepeats(sheet) {
    if (isNameKeyedSheet(sheet) || isPairSheet(sheet)) return false;
    return REPEATED_FIRST.test(stripColumnMark(getHeaders(sheet)[0] ?? ''));
}

/** 除第一列外，填了内容的格子有几成一样（0-1） */
function similarity(a, b) {
    let total = 0, same = 0;
    for (let col = 1; col < Math.max(a.length, b.length); col++) {
        const x = clean(a[col]), y = clean(b[col]);
        if (!x && !y) continue;
        total++;
        if (x === y) same++;
    }
    return total ? same / total : 1;
}

/** 候选行里挑最像的那一行：至少一半的格子一样，而且只有一行最像；否则 -1 */
function mostSimilar(rows, candidates, values) {
    let best = -1, bestScore = 0, tie = false;
    for (const i of candidates) {
        const score = similarity(rows[i], values);
        if (score > bestScore) { best = i; bestScore = score; tie = false; }
        else if (score === bestScore) tie = true;
    }
    return bestScore >= 0.5 && !tie ? best : -1;
}

// ---------------------------------------------------------------- 差异

/**
 * 两份数据行之间的变化：相同的行抵消，剩下的按第一列配对成「改格子」，配不上的是「加行」「删行」
 * @returns {{ changes: {key, col, from, to, fromRow, toRow}[], added: {values, after}[], removed: {values}[] }}
 */
export function diffRows(sheet, prev, cur) {
    const prevLeft = prev.map((values, i) => ({ values, i }));
    const curLeft = [];
    const pool = new Map();
    prevLeft.forEach(item => { const t = rowText(item.values); (pool.get(t) || pool.set(t, []).get(t)).push(item); });
    const used = new Set();
    cur.forEach((values, i) => {
        const list = pool.get(rowText(values));
        if (list && list.length) used.add(list.shift());
        else curLeft.push({ values, i });
    });
    const prevRest = prevLeft.filter(item => !used.has(item));
    const keyCount = (items) => { const m = new Map(); items.forEach(x => { const k = rowKey(sheet, x.values); if (k) m.set(k, (m.get(k) || 0) + 1); }); return m; };
    const pk = keyCount(prevRest), ck = keyCount(curLeft);
    const changes = [], added = [], removed = [];
    const paired = new Set();
    const repeats = firstColumnRepeats(sheet);
    for (const c of curLeft) {
        const k = rowKey(sheet, c.values);
        const same = k ? prevRest.filter(x => !paired.has(x) && rowKey(sheet, x.values) === k) : [];
        let p = null;
        if (k && !repeats && pk.get(k) === 1 && ck.get(k) === 1) p = same[0];
        else if (same.length) p = same[mostSimilar(same.map(x => x.values), same.map((_, i) => i), c.values)] ?? null;
        if (p) {
            paired.add(p);
            const width = Math.max(p.values.length, c.values.length);
            for (let col = 0; col < width; col++) {
                if ((p.values[col] ?? '') !== (c.values[col] ?? '')) changes.push({ key: k, col, from: p.values[col] ?? '', to: c.values[col] ?? '', fromRow: p.values, toRow: c.values });
            }
        } else {
            added.push({ values: c.values, after: c.i > 0 ? cur[c.i - 1] : null });
        }
    }
    prevRest.filter(p => !paired.has(p)).forEach(p => removed.push({ values: p.values }));
    return { changes, added, removed };
}

/** 在当前表里找「就是这一行」：内容完全一样，或第一列（关系表按两个人）唯一对上。第一列本来就会重复的表只认完全一样的 */
function locateExact(sheet, rows, values) {
    const same = indexesWhere(rows, r => rowText(r) === rowText(values));
    if (same.length) return same[0];
    const k = rowKey(sheet, values);
    if (!k || firstColumnRepeats(sheet)) return -1;
    const byKey = indexesWhere(rows, r => rowKey(sheet, r) === k);
    return byKey.length === 1 ? byKey[0] : -1;
}

/**
 * 要改的那一行在哪：先按 locateExact 找，找不到再在第一列相同的行里挑最像的（新版小说可能改过这行的几个格子）
 * 只用来改格子；删行、判断加的行在不在，都不能靠「像」
 * @param {string[][]} others 原线里的其他行：现在的表里和它们一模一样的，就是那些行，不能认成这一行
 */
function locateSimilar(sheet, rows, values, others = []) {
    const exact = locateExact(sheet, rows, values);
    if (exact >= 0) return exact;
    const k = rowKey(sheet, values);
    if (!k) return -1;
    const taken = new Set(others.map(rowText));
    return mostSimilar(rows, indexesWhere(rows, r => rowKey(sheet, r) === k && !taken.has(rowText(r))), values);
}

/**
 * 原线这层的变化里，重放没做到的部分 → 可以补的操作
 * @param {Set<string>} aiTypes 这层 AI 指令对这张表做过的操作（update/insert/delete）
 */
function unexplained(sheet, delta, mergedNow, aiTypes, origRows) {
    const ops = [];
    // 重放后已经有了没有：一模一样的行可能不止一行，数量要够
    const count = (rows, text) => rows.filter(r => rowText(r) === text).length;
    const has = (values) => { const text = rowText(values); return count(mergedNow, text) >= Math.max(1, count(origRows, text)); };
    // 同一行的几处改动共用一份「这行现在的样子」：补一处就跟着更新，下一处才找得到
    const live = new Map();
    const liveRow = (index) => live.get(index) || live.set(index, [...mergedNow[index]]).get(index);
    for (const ch of delta.changes) {
        // 重放后已经有和原线一模一样的行：这处改动已经做到了
        if (has(ch.toRow)) continue;
        const { fromRow, toRow, ...cell } = ch;
        const source = rowText(fromRow);
        const others = origRows.filter(r => rowText(r) !== rowText(toRow));
        let index = indexesWhere(mergedNow, r => rowText(r) === source)[0] ?? -1;
        if (index < 0) index = locateSimilar(sheet, mergedNow, toRow, others);
        if (index < 0) index = locateSimilar(sheet, mergedNow, fromRow, others);
        if (index < 0) { ops.push({ kind: 'lost', what: 'change', ...cell, source, defaultOn: false }); continue; }
        const now = mergedNow[index][ch.col] ?? '';
        if (now === ch.to) continue;
        ops.push({ kind: 'set', ...cell, source, row: liveRow(index), now, defaultOn: !aiTypes.has('update') && !aiTypes.has('insert') });
    }
    for (const add of delta.added) {
        if (has(add.values)) continue;
        const index = count(mergedNow, rowText(add.values)) ? -1 : locateExact(sheet, mergedNow, add.values);
        if (index >= 0) {
            const row = mergedNow[index];
            const source = rowText(add.values);
            add.values.forEach((v, col) => {
                if (v && (row[col] ?? '') !== v) ops.push({ kind: 'set', key: rowKey(sheet, add.values), col, from: row[col] ?? '', to: v, source, row: liveRow(index), now: row[col] ?? '', defaultOn: !aiTypes.has('insert') && !aiTypes.has('update') });
            });
        } else {
            ops.push({ kind: 'add', values: add.values, after: add.after, defaultOn: !aiTypes.has('insert') });
        }
    }
    for (const rem of delta.removed) {
        if (locateExact(sheet, mergedNow, rem.values) === -1) continue;
        ops.push({ kind: 'remove', values: rem.values, defaultOn: !aiTypes.has('delete') });
    }
    return ops;
}

function opSignature(floor, sheet, op) {
    return [floor, sheet.uid, op.kind, op.key ?? '', op.col ?? '', op.to ?? '', op.source ?? '', op.values ? rowText(op.values) : ''].join('|');
}

/** 把一条补丁写到表格实例上 */
function applyOp(sheet, op) {
    const rows = liveRows(sheet);
    if (op.kind === 'set') {
        const index = locateExact(sheet, rows, op.row);
        if (index < 0) return false;
        const cell = sheet.findCellByPosition(index + 1, op.col + 1);
        if (!cell) return false;
        cell.newAction(Cell.CellAction.editCell, { value: op.to }, false);
        op.row[op.col] = op.to;
        return true;
    }
    if (op.kind === 'add') {
        // 放在原线里它前面那一行的后面，找不到就放最后
        // 原线里它是第一行：插到最前面
        const afterIndex = op.after ? locateExact(sheet, rows, op.after) : -1;
        const first = op.after === null;
        const insertAbove = first && rows.length > 0;
        // 表格坐标（第 0 行是表头）：在 anchorRow 下面插入
        const anchorRow = first ? 0 : (afterIndex >= 0 ? afterIndex + 1 : rows.length);
        const anchor = sheet.findCellByPosition(insertAbove ? 1 : anchorRow, 0);
        if (!anchor) return false;
        anchor.newAction(insertAbove ? Cell.CellAction.insertUpRow : Cell.CellAction.insertDownRow, {}, false);
        const newRow = insertAbove ? 1 : anchorRow + 1;
        const cells = sheet.getCellsByRowIndex(newRow) || [];
        op.values.forEach((value, col) => { const c = cells[col + 1]; if (c) c.data.value = value; });
        return true;
    }
    if (op.kind === 'remove') {
        const index = locateExact(sheet, rows, op.values);
        if (index < 0) return false;
        sheet.findCellByPosition(index + 1, 0)?.newAction(Cell.CellAction.deleteSelfRow, {}, false);
        return true;
    }
    return false;
}

// ---------------------------------------------------------------- 重放

/**
 * 方案 A：重放接回楼层的表格指令
 * @param {{ parseActions: (text: string) => Object[], executeActions: (actions: Object[], sheets: Object[]) => number }} engine index.js 提供的指令解析和执行
 * @param {{ decisions?: Map<string, boolean>, originals?: Map<number, Object> }} options decisions 用户改过的勾选；originals 上一次重放前的原线快照
 * @returns {{ originals: Map, floors: Object[], items: Object[], stats: Object }}
 */
export function replayMerge(engine, { decisions = new Map(), originals = null } = {}) {
    const marker = mergeMarker();
    if (!marker) throw new Error('这个聊天不是剧情接回生成的');
    const chat = USER.getContext().chat || [];
    const floors = mergedFloors(marker);
    // 先把接回楼层上的原线快照取下来，重放时这些楼层往上找表格才会找到分支最后一层
    if (!originals) {
        originals = new Map();
        for (const i of floors) if (chat[i]?.[V2.pieceHash]) originals.set(i, copyHash(chat[i][V2.pieceHash]));
    }
    for (const i of floors) {
        if (!chat[i]) continue;
        delete chat[i][V2.pieceHash];
        delete chat[i][V2.tableEditMatches];
    }

    // 原线 Y53 之前最后一份表格
    let origPrev = marker.basePrev || null;
    if (!origPrev) {
        for (let i = Math.min(marker.branchPoint, chat.length - 1); i >= 0 && !origPrev; i--) {
            if (!chat[i]?.is_user && BASE.getPieceHash(chat[i])) origPrev = copyHash(BASE.getPieceHash(chat[i]));
        }
    }

    const items = [];
    const stats = { floors: 0, commands: 0, remapped: 0, skipped: 0, patched: 0, offered: 0 };
    try {
        replayFloors();
    } catch (error) {
        // 中途出错：接回楼层放回原线快照，不留半截
        restoreOriginals(originals);
        throw error;
    }
    return { originals, items, stats };

    function replayFloors() {
    for (const i of floors) {
        const piece = chat[i];
        if (!piece || piece.is_user || isSystemNotice(piece)) continue;
        const origCur = originals.get(i);
        const text = String(piece.mes ?? '');
        const actions = engine.parseActions(text);
        if (!origCur && !actions.length) continue;
        stats.floors++;

        const { piece: prePiece } = BASE.getLastSheetsPiece(i - 1, 1000, false);
        const prevHash = copyHash(BASE.getPieceHash(prePiece) || {});
        const all = BASE.hashSheetsToSheets(prevHash);
        const sendable = all.filter(sheet => sheet.enable && sheet.sendToContext !== false && !isArchiveSheet(sheet));
        const mergedPrevRows = new Map(all.map(sheet => [sheet.uid, liveRows(sheet)]));

        // 行号对齐：原线那一行在现在的表里是第几行
        const aiTypes = new Map();
        const kept = [];
        for (const action of actions) {
            const sheet = sendable[action.action?.tableIndex];
            if (!sheet) { kept.push(action); continue; }
            const types = aiTypes.get(sheet.uid) || aiTypes.set(sheet.uid, new Set()).get(sheet.uid);
            // 程序管的大总结 / 事件历史：AI 的这类指令本来就不执行，那里的变化是程序做的，照样默认补上
            if (!shouldIgnoreAiEdit(sheet, action.type)) types.add(action.type);
            const r = action.action.rowIndex;
            if ((action.type !== 'update' && action.type !== 'delete') || !Number.isInteger(r)) { kept.push(action); continue; }
            const orig = origPrev ? snapshotRows(origPrev, sheet)[r] : undefined;
            const now = mergedPrevRows.get(sheet.uid) || [];
            if (!orig || (now[r] && rowText(now[r]) === rowText(orig))) { kept.push(action); continue; }
    const target = action.type === 'delete' ? locateExact(sheet, now, orig)
                : locateSimilar(sheet, now, orig, snapshotRows(origPrev, sheet).filter((_, i) => i !== r));(sheet, now, orig);
            const label = `${action.type === 'update' ? 'updateRow' : 'deleteRow'}(${action.action.tableIndex}, ${r})`;
            if (target >= 0) {
                if (target !== r) {
                    action.action.rowIndex = target;
                    stats.remapped++;
                    items.push({ floor: i, sheet: sheet.name, kind: 'remap', text: `${label} 原线指的是「${orig.filter(Boolean).slice(0, 3).join(' / ')}」，现在是第 ${target} 行，已改成第 ${target} 行` });
                }
                kept.push(action);
            } else if (action.type === 'update' && isNameKeyedSheet(sheet)) {
                kept.push(action);   // 角色类表执行时按名字找人
            } else {
                stats.skipped++;
                items.push({ floor: i, sheet: sheet.name, kind: 'skip', text: `${label} 原线指的是「${orig.filter(Boolean).slice(0, 3).join(' / ')}」，分支后的表里找不到这一行，已跳过` });
            }
        }
        stats.commands += engine.executeActions(kept, sendable) || 0;

        // 原线这层的变化里，指令解释不了的部分
        if (origCur && origPrev) {
            for (const sheet of all) {
                if (!origCur[sheet.uid]) continue;
                const delta = diffRows(sheet, snapshotRows(origPrev, sheet), snapshotRows(origCur, sheet));
                if (!delta.changes.length && !delta.added.length && !delta.removed.length) continue;
                const ops = unexplained(sheet, delta, liveRows(sheet), aiTypes.get(sheet.uid) || new Set(), snapshotRows(origCur, sheet));
                for (const op of ops) {
                    const sig = opSignature(i, sheet, op);
                    if (op.kind === 'lost') {
                        items.push({ floor: i, sheet: sheet.name, kind: 'info', text: `原线把「${op.key}」第 ${op.col} 列改成了「${op.to}」，现在的表里认不出是哪一行，没有补` });
                        continue;
                    }
                    const on = decisions.has(sig) ? decisions.get(sig) : op.defaultOn;
                    stats.offered++;
                    const applied = on ? applyOp(sheet, op) : false;
                    if (applied) stats.patched++;
                    items.push({ floor: i, sheet: sheet.name, kind: 'patch', sig, on, applied, defaultOn: op.defaultOn, text: describeOp(op) });
                }
            }
        }

        all.forEach(sheet => sheet.save(piece, true));
        completePieceHash(piece, V2.pieceHash);
        if (origCur) origPrev = origCur;
    }
    }
}

function describeOp(op) {
    const short = (v) => { const s = clean(v); return s.length > 40 ? `${s.slice(0, 40)}…` : s || '（空）'; };
    if (op.kind === 'set') return `把「${short(op.key)}」第 ${op.col} 列从「${short(op.now)}」改成原线的「${short(op.to)}」`;
    if (op.kind === 'add') return `补上原线这层新增的行：${short(op.values.filter(Boolean).join(' / '))}`;
    if (op.kind === 'remove') return `删掉原线这层删掉的行：${short(op.values.filter(Boolean).join(' / '))}`;
    return '';
}

/** 撤销重放：接回楼层放回原线快照（= 方案 B） */
export function restoreOriginals(originals) {
    const marker = mergeMarker();
    if (!marker) return;
    const chat = USER.getContext().chat || [];
    for (const i of mergedFloors(marker)) {
        if (!chat[i]) continue;
        if (originals?.has(i)) chat[i][V2.pieceHash] = copyHash(originals.get(i));
        else delete chat[i][V2.pieceHash];
    }
}

/** 方案 C：清掉接回楼层的表格，交给「从头回填表格」 */
export function clearMergedTables() {
    const marker = mergeMarker();
    if (!marker) return 0;
    const chat = USER.getContext().chat || [];
    let n = 0;
    for (const i of mergedFloors(marker)) {
        if (chat[i]?.[V2.pieceHash]) { delete chat[i][V2.pieceHash]; n++; }
        if (chat[i]) delete chat[i][V2.tableEditMatches];
    }
    return n;
}

/**
 * 外部模块（小说导入改写的「接续导入」）用：按方案 A 的默认勾选重放一次，直接确认，不弹窗。
 * 出错时放回原线快照，标记留着，用户之后还能点「处理剧情接回」手动处理。
 * @returns {{ stats: Object, skipped: Object[], lost: Object[], remapped: Object[], patches: Object[] }}
 */
export function autoReplayMerge(engine) {
    const marker = mergeMarker();
    if (!marker) throw new Error('这个聊天不是剧情接回生成的');
    if (marker.status !== 'pending') throw new Error(`这次接回已经按方案 ${marker.mode} 处理过了`);
    const before = JSON.parse(JSON.stringify(marker));
    const result = replayMerge(engine);
    finishMerge('A', result.stats);
    return {
        // 存盘失败时调 undo：接回楼层放回原线快照、标记恢复成处理前（还是 pending），可以再试
        undo: () => {
            restoreOriginals(result.originals);
            const meta = USER.getContext().chatMetadata;
            if (meta) meta[MERGE_KEY] = before;
        },
        stats: result.stats,
        skipped: result.items.filter(item => item.kind === 'skip'),
        // 指令没跳过，只是原线这处变化在现在的表里认不出对应哪一行
        lost: result.items.filter(item => item.kind === 'info'),
        remapped: result.items.filter(item => item.kind === 'remap'),
        patches: result.items.filter(item => item.kind === 'patch'),
    };
}

/** 处理完：记下用的方案，去掉不再需要的数据 */
export function finishMerge(mode, stats = null) {
    const meta = USER.getContext().chatMetadata;
    const marker = meta?.[MERGE_KEY];
    if (!marker) return;
    marker.status = 'done';
    marker.mode = mode;
    marker.doneAt = new Date().toISOString();
    if (stats) marker.stats = stats;
    // 选 B 时原线的表格原样留着，之后还能改选 A：基准也留着，重放时才对比得准
    if (mode !== 'B') delete marker.basePrev;
}
