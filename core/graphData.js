import { getHeaders, isNameKeyedSheet, parseNameCell, stripColumnMark } from './rowIdentity.js';
import { collectNames, readRows } from './summaryManager.js';
import { isPairSheet } from './sendTiers.js';
import { buildGraph } from './relationGraph.js';
import { parseNumber } from './characterData.js';
import { cardState, getAvatar, statusNumber } from './characterStatus.js';

/**
 * @description 新画法的关系图要用的数据：人（头像、好感、对你的关系和态度）和人与人之间的线
 * @description 都是读现成的：角色表、社交表、角色关系表、大总结的「涉及角色」，加上角色资料卡里的头像和状态标签；不发给 AI
 */

const clean = (v) => String(v ?? '').trim();
/** 社交表里要用到的列 */
const FIELDS = { relation: /关系/, mood: /态度/, favour: /好感/, call: /称呼/ };

/**
 * @param {Object[]} sheets 表格实例
 * @param {number} max 最多画几个人（不含你），按出场多少挑
 * @returns {{
 *   people: { name: string, favour: number|null, relation: string, mood: string, call: string, avatar: string }[],
 *   pairs: { a: number, b: number, text: string, change: string, times: number }[],
 *   more: number }} pairs 里 times 大于 0 的是「同场几次」，不是写在表里的关系
 */
export function collectPeople(sheets, max = 40) {
    const graph = buildGraph(sheets, max + 1);
    const names = collectNames(sheets);
    const ids = graph.nodes.filter(n => !n.isUser).map(n => n.id);
    const at = new Map(ids.map((id, i) => [id, i]));
    const user = graph.nodes.find(n => n.isUser)?.id;
    const status = cardState().status || {};
    const people = ids.map(name => ({ name, favour: null, relation: '', mood: '', call: '', avatar: getAvatar(name) }));

    // 社交表：对你的关系、态度、好感、称呼；同一个人好几张表都有，用先写到的
    for (const sheet of sheets.filter(isNameKeyedSheet)) {
        const headers = getHeaders(sheet).map(stripColumnMark);
        const cols = Object.entries(FIELDS).map(([key, word]) => [key, headers.findIndex((h, i) => i > 0 && word.test(h))]).filter(([, col]) => col > 0);
        if (!cols.length) continue;
        for (const row of readRows(sheet)) {
            const { primary } = parseNameCell(row.values[0]);
            const person = people[at.get(primary) ?? at.get(names.get(primary))];
            if (!person) continue;
            for (const [key, col] of cols) {
                const value = clean(row.values[col]);
                if (!value) continue;
                if (key !== 'favour') person[key] ||= value;
                else if (person.favour === null && !Number.isNaN(parseNumber(value))) person.favour = parseNumber(value);
            }
        }
    }
    // 状态标签里的更新，优先用
    for (const person of people) {
        const favour = statusNumber(status[person.name], '好感');
        if (favour !== undefined) person.favour = favour;
    }

    // 角色关系表：人和人之间；写着你的那几行算对你的关系
    const change = new Map();
    for (const sheet of sheets.filter(isPairSheet)) {
        const col = getHeaders(sheet).findIndex((h, i) => i >= 2 && /关系变化/.test(stripColumnMark(h)));
        if (col < 0) continue;
        for (const row of readRows(sheet)) {
            const key = [0, 1].map(i => parseNameCell(row.values[i]).primary).map(n => names.get(n) || n).sort().join('\u0000');
            const last = clean(row.values[col]).split(/[；;]/).map(clean).filter(Boolean).pop();
            if (last && !change.has(key)) change.set(key, last);
        }
    }
    const pairs = [], linked = new Set();
    for (const e of graph.edges) {
        if (e.kind !== 'pair') continue;
        if (e.a === user || e.b === user) {
            const person = people[at.get(e.a === user ? e.b : e.a)];
            if (person) person.relation ||= e.full;
            continue;
        }
        const a = at.get(e.a), b = at.get(e.b);
        pairs.push({ a, b, text: e.full, change: change.get([e.a, e.b].sort().join('\u0000')) || '', times: 0 });
        linked.add(a).add(b);
    }
    // 和谁都没写关系的人，连一根最常同场的虚线，免得孤零零的
    const together = graph.edges.filter(e => e.kind === 'together').sort((x, y) => y.weight - x.weight);
    const drawn = new Set();
    people.forEach((_, i) => {
        if (linked.has(i)) return;
        const e = together.find(x => at.get(x.a) === i || at.get(x.b) === i);
        if (!e || drawn.has(e)) return;
        drawn.add(e);
        pairs.push({ a: at.get(e.a), b: at.get(e.b), text: e.label, change: '', times: e.weight });
    });
    return { people, pairs, more: new Set([...names.values(), ...ids]).size - ids.length };
}
