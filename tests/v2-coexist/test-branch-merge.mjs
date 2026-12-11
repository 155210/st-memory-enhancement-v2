// 用法：node --import ./tests/v2-coexist/register.mjs tests/v2-coexist/test-branch-merge.mjs "$PWD"
// 剧情接回：原线 Y6 之后的楼层接在分支末尾，复制格子、楼号偏移、日期平移、重放指令、行号对齐、补程序改动
import assert from 'node:assert/strict';
const REPO = process.argv[2];
const chain = () => { const f = function(){}; const p = new Proxy(f, { get: (t, k) => k === 'then' ? undefined : (k === Symbol.toPrimitive ? () => '' : (k === 'length' ? 0 : p)), apply: () => p, construct: () => p }); return p; };
globalThis.$ = globalThis.jQuery = new Proxy(function(){}, { apply: () => chain(), get: () => chain() });
globalThis.document = chain(); globalThis.window = globalThis; globalThis.toastr = { warning(){}, success(){}, error(){}, info(){} };
globalThis.localStorage = { getItem: () => null, setItem(){} };
const power_user = {}; const extension_settings = { disabledExtensions: [] }; const extensionNames = ['third-party/st-memory-enhancement-v2'];
const context = { chat: [], chatMetadata: {}, registerMacro(){}, macros: null };
globalThis.__ST = {
  DOMPurify: { sanitize: x => x }, Bowser: {}, slideToggle(){}, LoadLocal(){}, SaveLocal(){}, LoadLocalBool(){},
  POPUP_TYPE: { CONFIRM: 1, TEXT: 2 }, Popup: class {}, callGenericPopup: async () => true,
  extensionNames, extension_settings, getContext: () => context, renderExtensionTemplateAsync: async () => '',
  getCurrentLocale: () => 'zh-cn', power_user, applyPowerUserSettings(){}, getContextSettings(){}, loadPowerUserSettings(){},
  reloadCurrentChat(){}, saveSettingsDebounced(){}, saveSettings(){}, getSlideToggleOptions(){}, generateRaw(){}, saveChat: async () => {},
  eventSource: { on(){} }, event_types: {}, getRequestHeaders: () => ({}), saveGroupChat(){}, selected_group: null,
};
globalThis.fetch = async () => ({ json: async () => ({}) });

const { BASE, USER, DERIVED } = await import(REPO + '/core/manager.js');
const { V2 } = await import(REPO + '/core/v2keys.js');
const { parseTableEditTag, branchMergeEngine } = await import(REPO + '/index.js');
const { prepareMergedChat, shiftDatesByDays, shiftFloorText, MERGE_KEY } = await import(REPO + '/core/branchMergePrepare.js');
const { replayMerge, restoreOriginals, finishMerge } = await import(REPO + '/core/branchMerge.js');
const { Cell } = await import(REPO + '/core/table/cell.js');
Object.assign(USER.tableBaseSetting, { v2_summary_enabled: true });

const clone = (v) => JSON.parse(JSON.stringify(v));
const use = (chat, meta) => { context.chat = chat; context.chatMetadata = meta; DERIVED.any.chatSheetMap = {}; };

// ---------- 小工具
assert.equal(shiftDatesByDays('2025年6月14日 和 2025-06-30、2025/12/31', 3), '2025年6月17日 和 2025-07-03、2026/01/03');
assert.equal(shiftFloorText('3-8', 6, 3), '3-11');
console.log('✓ 日期平移、楼层号平移');

// ---------- 原线
use([], {});
const chat = context.chat;
chat.push({ is_user: false, mes: '开场' });
const mk = (name, headers) => { const s = BASE.createChatSheet(headers.length + 1, 1); s.name = name; s.getCellsByRowIndex(0).forEach((c, i) => { if (i) c.data.value = headers[i - 1]; }); s.enable = true; s.save(chat[0], true); return s; };
mk('角色特征表格', ['角色名', '性格']);
mk('事件历史', ['事件', '日期']);
mk('大总结', ['内容', '层级', '楼层范围', '涉及角色']);
mk('重要物品', ['物品', '持有人']);
const ai = (mes) => { chat.push({ is_user: true, mes: 'u' }); chat.push({ is_user: false, mes }); parseTableEditTag(chat[chat.length - 1]); };
const edit = (...lines) => `正文<tableEdit><!--\n${lines.join('\n')}\n--></tableEdit>`;
const sheetsAt = (i) => BASE.hashSheetsToSheets(BASE.getPieceHash(context.chat[i]));
const dump = (i, name) => { const s = sheetsAt(i).find(x => x.name === name); const out = []; for (let r = 1; r < s.getRowCount(); r++) out.push(s.getCellsByRowIndex(r).slice(1).map(c => c.data.value ?? '')); return out; };

ai(edit('insertRow(0, {0:"林雪", 1:"冷淡"})', 'insertRow(1, {0:"e1", 1:"2025-06-14"})'));   // 2
ai(edit('insertRow(1, {0:"e2", 1:"2025-06-14"})', 'insertRow(3, {0:"p1", 1:"林雪"})'));                                     // 4 ← 分支点
const atBranch = { chat: clone(chat), meta: clone(context.chatMetadata) };
ai(edit('insertRow(0, {0:"苏晴", 1:"开朗"})', 'insertRow(1, {0:"e3", 1:"2025年6月15日"})', 'insertRow(3, {0:"p2", 1:"苏晴"})'));   // 6 ← 接回起点
ai(edit('updateRow(0, 1, {1:"温柔"})', 'insertRow(1, {0:"e4", 1:"2025-06-16"})'));         // 8
// 程序在第 8 层写大总结：删掉 e1，大总结加一行
{
  const sheets = sheetsAt(8);
  const events = sheets.find(s => s.name === '事件历史'); const sum = sheets.find(s => s.name === '大总结');
  events.findCellByPosition(1, 0).newAction(Cell.CellAction.deleteSelfRow, {}, false);
  sum.findCellByPosition(0, 0).newAction(Cell.CellAction.insertDownRow, {}, false);
  sum.getCellsByRowIndex(1).slice(1).forEach((c, i) => { c.data.value = ['林雪出场', '大', '0-8', '林雪'][i]; });
  sheets.forEach(s => s.save(chat[8], true));
}
ai(edit('deleteRow(3, 1)'));                                                              // 10：原线删的是 p2（第 1 行）
context.chatMetadata[V2.summaryState] = { summaryFloors: [8], cache: { x: 1 } };
context.chatMetadata[V2.summaryUndo] = [{ floor: 8 }];
context.chatMetadata[V2.characterCard] = { status: { 苏晴: { floor: 8, fields: { 好感: '50' }, prev: null, prevFloor: 6 } }, history: { 苏晴: { 好感: [{ f: 6, v: 40 }, { f: 8, v: 50 }] } }, appear: { 苏晴: { first: 6, last: 8, count: 2, recent: [6, 8] } }, bookmarks: [{ id: 'b1', label: '第 8 楼', floor: 8, at: 1 }] };
assert.deepEqual(dump(10, '事件历史').map(r => r[0]), ['e2', 'e3', 'e4']);
assert.deepEqual(dump(10, '重要物品').map(r => r[0]), ['p1']);
const original = { chat: clone(chat), meta: clone(context.chatMetadata) };
console.log('✓ 原线建好：', dump(10, '角色特征表格').map(r => r.join('/')).join('，'));

// ---------- 分支（从第 4 层分出去）
use(clone(atBranch.chat), clone(atBranch.meta));
const bchat = context.chat;
const bai = (mes) => { bchat.push({ is_user: true, mes: 'u' }); bchat.push({ is_user: false, mes }); parseTableEditTag(bchat[bchat.length - 1]); };
bai(edit('insertRow(0, {0:"王芳", 1:"安静"})', 'insertRow(1, {0:"b1", 1:"2025-06-15"})', 'insertRow(1, {0:"b2", 1:"2025-06-16"})', 'insertRow(3, {0:"q1", 1:"王芳"})'));   // 6
bai(edit('insertRow(1, {0:"b3", 1:"2025-06-17"})'));                                      // 8 ← 分支末尾
const branch = { chat: clone(bchat), meta: clone(context.chatMetadata) };

// ---------- 拼新文件：分支 0..8 + 原线 6..10，日期 +3 天
const shiftText = (t) => shiftDatesByDays(t, 3);
const messages = [...clone(branch.chat), ...clone(original.chat.slice(6)).map(m => ({ ...m, mes: shiftText(m.mes) }))];
const metadata = clone(branch.meta);
const result = prepareMergedChat({ metadata, messages }, { sourceMetadata: original.meta, branchPoint: 4, sourceStart: 6, mergedStart: 9, count: 5, shiftText, sourceMessages: original.chat });
assert.equal(result.ok, true, result.notes.join('；'));
assert.equal(result.offset, 3);
assert.deepEqual(metadata[V2.summaryState].summaryFloors, [11]);
assert.deepEqual(metadata[V2.summaryState].cache, {});
assert.equal(metadata[V2.summaryUndo], undefined);
assert.equal(metadata[MERGE_KEY].status, 'pending');
const card = metadata[V2.characterCard];
assert.equal(card.status.苏晴.floor, 11); assert.equal(card.status.苏晴.prevFloor, 9);
assert.deepEqual(card.history.苏晴.好感.map(p => p.f), [9, 11]);
assert.deepEqual(card.appear.苏晴.recent, [9, 11]);
assert.equal(card.bookmarks[0].floor, 11); assert.equal(card.bookmarks[0].label, '第 11 楼');
console.log('✓ prepare：', result.notes.join('；'));

// 方案 B 的状态：接回楼层用原线快照，格子都在，日期和楼层范围平移了
use(messages, metadata);
assert.deepEqual(dump(13, '事件历史'), [['e2', '2025-06-14'], ['e3', '2025年6月18日'], ['e4', '2025-06-19']]);
assert.deepEqual(dump(13, '大总结')[0], ['林雪出场', '大', '0-11', '林雪']);
assert.deepEqual(dump(13, '角色特征表格').map(r => r[0]), ['林雪', '苏晴']);
console.log('✓ 原样（B）：接回楼层的原线表格能读出来，日期 +3 天，楼层范围 0-8 → 0-11');

// ---------- 方案 A：重放
const run = replayMerge(branchMergeEngine);
const people = dump(13, '角色特征表格');
assert.deepEqual(people, [['林雪', '冷淡'], ['王芳', '安静'], ['苏晴', '温柔']], '分支的王芳保留，原线对第 1 行（苏晴）的更新落到苏晴身上');
assert.deepEqual(dump(9, '事件历史').map(r => r[0]), ['e1', 'e2', 'b1', 'b2', 'b3', 'e3']);
assert.equal(dump(9, '事件历史')[5][1], '2025年6月18日');
// 第 11 层：程序删 e1、写大总结 → 默认补上
const ev11 = dump(11, '事件历史').map(r => r[0]);
assert.deepEqual(ev11, ['e2', 'b1', 'b2', 'b3', 'e3', 'e4']);
assert.deepEqual(dump(11, '大总结'), [['林雪出场', '大', '0-11', '林雪']]);
// 第 13 层：deleteRow(3, 1) 原线指 p2，现在 p2 在第 2 行（分支加了 q1）
assert.deepEqual(dump(13, '重要物品').map(r => r[0]), ['p1', 'q1']);
assert.deepEqual(dump(13, '事件历史').map(r => r[0]), ['e2', 'b1', 'b2', 'b3', 'e3', 'e4']);
assert.ok(run.stats.remapped >= 1, '应该有改行号的指令');
assert.equal(run.stats.skipped, 0);
const patches = run.items.filter(i => i.kind === 'patch');
assert.ok(patches.some(p => p.sheet === '大总结' && p.on && p.applied));
assert.ok(patches.some(p => p.sheet === '事件历史' && p.text.includes('e1') && p.on && p.applied));
// 分支楼层没动
assert.deepEqual(dump(8, '事件历史').map(r => r[0]), ['e1', 'e2', 'b1', 'b2', 'b3']);
console.log('✓ 重放（A）：', JSON.stringify(run.stats));
run.items.forEach(i => console.log('   ', i.floor, i.kind, i.sheet, i.text, i.on === undefined ? '' : (i.on ? '[✓]' : '[ ]')));

// 用户取消勾选「删 e1」→ 重新算
const sig = patches.find(p => p.text.includes('e1')).sig;
const again = replayMerge(branchMergeEngine, { decisions: new Map([[sig, false]]), originals: run.originals });
assert.deepEqual(dump(13, '事件历史').map(r => r[0]), ['e1', 'e2', 'b1', 'b2', 'b3', 'e3', 'e4']);
assert.equal(again.items.find(i => i.sig === sig).on, false);
console.log('✓ 改勾选后重新计算');

// 取消 → 放回原线快照
restoreOriginals(again.originals);
assert.deepEqual(dump(13, '重要物品').map(r => r[0]), ['p1']);
finishMerge('B');
assert.equal(context.chatMetadata[MERGE_KEY].status, 'done');
// 选 B 时原线表格原样留着，之后还能改选 A，所以基准也留着；按 A 处理完才去掉
assert.ok(context.chatMetadata[MERGE_KEY].basePrev);
finishMerge('A');
assert.equal(context.chatMetadata[MERGE_KEY].basePrev, undefined);
console.log('✓ 取消后回到原线表格；按 A 处理完去掉标记里的临时数据');

// ---------- 先把原线写到第 10 层、再回头从第 4 层开分支：酒馆把原线后面的格子也一起带进了分支文件
{
  const before = clone(original.meta);
  use(clone(original.chat.slice(0, 5)), clone(original.meta));
  const lchat = context.chat;
  const lai = (mes) => { lchat.push({ is_user: true, mes: 'u' }); lchat.push({ is_user: false, mes }); parseTableEditTag(lchat[lchat.length - 1]); };
  lai(edit('insertRow(1, {0:"b1", 1:"2025-06-15"})'));   // 6
  lai(edit('insertRow(1, {0:"b2", 1:"2025-06-17"})'));   // 8 ← 分支末尾
  const late = { chat: clone(lchat), meta: clone(context.chatMetadata) };
  const messages2 = [...clone(late.chat), ...clone(original.chat.slice(6)).map(m => ({ ...m, mes: shiftText(m.mes) }))];
  const metadata2 = clone(late.meta);
  const result2 = prepareMergedChat({ metadata: metadata2, messages: messages2 }, { sourceMetadata: original.meta, branchPoint: 4, sourceStart: 6, mergedStart: 9, count: 5, shiftText, sourceMessages: original.chat });
  assert.equal(result2.ok, true, result2.notes.join('；'));
  assert.equal(metadata2[MERGE_KEY].copiedCells, 0, '格子分支文件里都有，不用复制');
  assert.ok(metadata2[MERGE_KEY].adjustedCells >= 3, '只有接回楼层在用的格子要平移');
  use(messages2, metadata2);
  assert.deepEqual(dump(13, '事件历史'), [['e2', '2025-06-14'], ['e3', '2025年6月18日'], ['e4', '2025-06-19']]);
  assert.deepEqual(dump(13, '大总结')[0], ['林雪出场', '大', '0-11', '林雪']);
  // 分支点以前和分支自己的楼层：一个字都不能变
  assert.deepEqual(dump(4, '事件历史'), [['e1', '2025-06-14'], ['e2', '2025-06-14']]);
  assert.deepEqual(dump(8, '事件历史'), [['e1', '2025-06-14'], ['e2', '2025-06-14'], ['b1', '2025-06-15'], ['b2', '2025-06-17']]);
  assert.deepEqual(original.meta, before, '原线的数据不能被改');
  console.log('✓ 分支文件自带原线后面的格子时，接回楼层的日期和楼层范围也平移：', result2.notes.join('；'));
}

// 参数不对时不改东西
const bad = prepareMergedChat({ metadata: {}, messages: [] }, { sourceMetadata: {}, branchPoint: 5, sourceStart: 3, mergedStart: 9 });
assert.equal(bad.ok, false);
console.log('✓ 楼号不对时返回 ok:false');
console.log('全部通过');
