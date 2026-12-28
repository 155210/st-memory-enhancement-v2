// 用法：node --import ./tests/v2-coexist/register.mjs tests/v2-coexist/test-resume-import.mjs "$PWD"
// 小说导入改写「接续导入」：新版小说层 + 旧聊天里玩出来的层。新文件沿用旧聊天的表格（同一套 uid），
// 先逐层重建小说层，再 autoReplayMerge 按默认确认重放玩出来的层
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

const { BASE, DERIVED } = await import(REPO + '/core/manager.js');
const { V2 } = await import(REPO + '/core/v2keys.js');
const { parseTableEditTag, branchMergeEngine } = await import(REPO + '/index.js');
const { prepareMergedChat, MERGE_KEY } = await import(REPO + '/core/branchMergePrepare.js');
const { Cell } = await import(REPO + '/core/table/cell.js');
const { autoReplayMerge, pendingMerge } = await import(REPO + '/core/branchMerge.js');

const clone = (v) => JSON.parse(JSON.stringify(v));
const use = (chat, meta) => { context.chat = chat; context.chatMetadata = meta; DERIVED.any.chatSheetMap = {}; };
const edit = (...lines) => `正文<tableEdit><!--\n${lines.join('\n')}\n--></tableEdit>`;
const sheetsAt = (i) => BASE.hashSheetsToSheets(BASE.getPieceHash(context.chat[i]));
const dump = (i, name) => { const s = sheetsAt(i).find(x => x.name === name); const out = []; for (let r = 1; r < s.getRowCount(); r++) out.push(s.getCellsByRowIndex(r).slice(1).map(c => c.data.value ?? '')); return out; };
const dumpOf = (saved, i, name) => { use(clone(saved.chat), clone(saved.meta)); return dump(i, name); };
const novel = (mes) => ({ is_user: false, mes, extra: { novel_importer: { layer: 0 } } });

// ---------- 旧聊天：3 层小说 + 玩出来的 2 轮
use([], {});
const chat = context.chat;
chat.push(novel(edit('insertRow(0, {0:"林雪", 1:"冷淡"})', 'insertRow(1, {0:"e1"})')));
const mk = (name, headers) => { const s = BASE.createChatSheet(headers.length + 1, 1); s.name = name; s.getCellsByRowIndex(0).forEach((c, i) => { if (i) c.data.value = headers[i - 1]; }); s.enable = true; s.save(chat[0], true); return s; };
mk('角色', ['角色名', '性格']);
mk('事件', ['事件']);
parseTableEditTag(chat[0]);
const push = (m) => { chat.push(m); if (!m.is_user) parseTableEditTag(m); };
push(novel(edit('insertRow(0, {0:"苏晴", 1:"开朗"})', 'insertRow(1, {0:"e2"})')));          // 1
push(novel(edit('insertRow(0, {0:"王芳", 1:"安静"})', 'insertRow(1, {0:"e3"})')));          // 2 ← 小说最后一层
push({ is_user: true, mes: '我去找王芳' });                                                    // 3 ← 玩出来的起点
push({ is_user: false, mes: edit('updateRow(0, 2, {1:"害羞"})', 'insertRow(1, {0:"p1"})') });  // 4：第 2 行是王芳
push({ is_user: true, mes: '再找苏晴' });                                                      // 5
push({ is_user: false, mes: edit('updateRow(0, 1, {1:"温柔"})') });                           // 6：第 1 行是苏晴
assert.deepEqual(dump(6, '角色'), [['林雪', '冷淡'], ['苏晴', '温柔'], ['王芳', '害羞']]);
const old = { chat: clone(chat), meta: clone(context.chatMetadata) };

// ---------- 新版小说：删掉了林雪那层的设定，多了一层；表格行数变了
const newNovel = [
  novel(edit('insertRow(0, {0:"苏晴", 1:"开朗"})', 'insertRow(1, {0:"e2"})')),
  novel(edit('insertRow(1, {0:"新事件"})')),
  novel(edit('insertRow(0, {0:"王芳", 1:"安静"})', 'insertRow(1, {0:"e3"})')),
  novel(edit('insertRow(0, {0:"赵敏", 1:"泼辣"})')),
];
const played = clone(old.chat.slice(3));
const messages = [...clone(newNovel), ...played];
const metadata = clone(old.meta);   // 沿用旧聊天的表格定义（同一套 uid）
const prep = prepareMergedChat({ metadata, messages }, { sourceMetadata: old.meta, sourceMessages: old.chat, branchPoint: 2, sourceStart: 3, mergedStart: 4, count: played.length });
assert.equal(prep.ok, true, prep.notes.join('；'));
metadata[MERGE_KEY].driver = 'novel-importer';
use(messages, metadata);
assert.ok(pendingMerge() && pendingMerge().driver, '标了 driver：打开聊天时不弹窗');

// 先只重建小说层
for (let i = 0; i < 4; i++) parseTableEditTag(context.chat[i], i, true);
assert.deepEqual(dump(3, '角色'), [['苏晴', '开朗'], ['王芳', '安静'], ['赵敏', '泼辣']]);
// 玩出来的层这时还是旧表格
assert.deepEqual(dump(7, '角色').map(r => r[0]), ['林雪', '苏晴', '王芳']);

const res = autoReplayMerge(branchMergeEngine);
assert.equal(context.chatMetadata[MERGE_KEY].status, 'done');
assert.equal(context.chatMetadata[MERGE_KEY].mode, 'A');
assert.deepEqual(dump(5, '角色'), [['苏晴', '开朗'], ['王芳', '害羞'], ['赵敏', '泼辣']], 'updateRow(0,2) 原来指王芳，现在王芳在第 1 行');
assert.deepEqual(dump(7, '角色'), [['苏晴', '温柔'], ['王芳', '害羞'], ['赵敏', '泼辣']], 'updateRow(0,1) 原来指苏晴，现在苏晴在第 0 行');
assert.deepEqual(dump(7, '事件').map(r => r[0]), ['e2', '新事件', 'e3', 'p1']);
assert.ok(res.stats.remapped >= 2);
assert.equal(res.stats.skipped, 0);
console.log('✓ 接续导入：新小说层的表格 + 玩出来的层逐层重放，行号按内容对上', JSON.stringify(res.stats));
assert.throws(() => autoReplayMerge(branchMergeEngine), /已经按方案/);
// 存盘失败时 undo：放回旧表格、标记回到待处理，可以再来一次
res.undo();
assert.equal(context.chatMetadata[MERGE_KEY].status, 'pending');
assert.ok(context.chatMetadata[MERGE_KEY].basePrev);
assert.deepEqual(dump(7, '角色').map(r => r[0]), ['林雪', '苏晴', '王芳']);
const again = autoReplayMerge(branchMergeEngine);
assert.deepEqual(dump(7, '角色'), [['苏晴', '温柔'], ['王芳', '害羞'], ['赵敏', '泼辣']]);
assert.equal(again.stats.skipped, 0);
console.log('✓ undo 后能再接一次');
console.log('✓ 处理过的不再重放');
// ---------- 小说没改过、关系表 / 物品表第一列有重复：不该报找不到行，也不能改到别的行上
{
  const row = (o) => `{${o.map((v, i) => `${i}:"${v}"`).join(', ')}}`;
  const make = (firstFloor, playedFloors) => {
    use([], {});
    const c = context.chat;
    c.push(novel(firstFloor));
    const mk = (name, headers) => { const s = BASE.createChatSheet(headers.length + 1, 1); s.name = name; s.getCellsByRowIndex(0).forEach((x, i) => { if (i) x.data.value = headers[i - 1]; }); s.enable = true; s.save(c[0], true); };
    mk('角色关系表', ['角色A', '角色B', '关系', '#关系变化']);
    mk('重要物品表格', ['拥有人', '物品描述', '物品名', '重要原因']);
    parseTableEditTag(c[0]);
    for (const f of playedFloors) {
      c.push({ is_user: true, mes: 'u' });
      const m = { is_user: false, mes: typeof f === 'string' ? f : '两步填表，正文里没有指令' };
      c.push(m);
      if (typeof f === 'string') parseTableEditTag(m);
      else { const all = sheetsAt(c.length - 3); f(all); all.forEach(s => s.save(m, true)); }
    }
    return { chat: clone(c), meta: clone(context.chatMetadata) };
  };
  const resume = (old, firstFloor) => {
    const messages = [novel(firstFloor), ...clone(old.chat.slice(1))];
    const metadata = clone(old.meta);
    const p = prepareMergedChat({ metadata, messages }, { sourceMetadata: old.meta, sourceMessages: old.chat, branchPoint: 0, sourceStart: 1, mergedStart: 1, count: old.chat.length - 1 });
    assert.equal(p.ok, true, p.notes.join('；'));
    use(messages, metadata);
    parseTableEditTag(context.chat[0], 0, true);
    return autoReplayMerge(branchMergeEngine);
  };
  const set = (sheet, r, col, value) => sheet.findCellByPosition(r + 1, col + 1).newAction(Cell.CellAction.editCell, { value }, false);
  const add = (sheet, values) => { sheet.findCellByPosition(sheet.getRowCount() - 1, 0).newAction(Cell.CellAction.insertDownRow, {}, false); sheet.getCellsByRowIndex(sheet.getRowCount() - 1).slice(1).forEach((x, i) => { x.data.value = values[i]; }); };
  const base = [
    `insertRow(0, ${row(['悠悠', '陈默', '同学', '认识'])})`, `insertRow(0, ${row(['悠悠', '苏晴', '闺蜜', ''])})`, `insertRow(0, ${row(['陈默', '苏晴', '宿敌', ''])})`,
    `insertRow(1, ${row(['悠悠', '红色长柄', '伞', '陈默送的'])})`, `insertRow(1, ${row(['悠悠', '铜的', '钥匙', '开老宅'])})`];
  const novelFloor = edit(...base);

  // 1. AI 指令改的
  const byAi = make(novelFloor, [edit(`updateRow(0, 0, ${row(['悠悠', '陈默', '暗恋', '吵架'])})`, 'updateRow(1, 1, {1:"生锈的"})', `insertRow(0, ${row(['悠悠', '王芳', '同事', ''])})`)]);
  let want = [dumpOf(byAi, 2, '角色关系表'), dumpOf(byAi, 2, '重要物品表格')];
  let r = resume(byAi, novelFloor);
  assert.deepEqual([r.skipped, r.lost], [[], []], '小说没改过，一条都不该报');
  assert.deepEqual([dump(2, '角色关系表'), dump(2, '重要物品表格')], want);

  // 2. 两步填表（正文里没有指令），同一行改两格、加一行同一个人的
  const byStep = make(novelFloor, [(all) => {
    set(all[0], 1, 2, '绝交'); set(all[0], 1, 3, '大吵一架');
    add(all[0], ['悠悠', '王芳', '同事', '新认识']);
    add(all[1], ['悠悠', '蓝色', '发夹', '苏晴送的']);
  }]);
  want = [dumpOf(byStep, 2, '角色关系表'), dumpOf(byStep, 2, '重要物品表格')];
  r = resume(byStep, novelFloor);
  assert.deepEqual([r.skipped, r.lost], [[], []]);
  assert.deepEqual([dump(2, '角色关系表'), dump(2, '重要物品表格')], want, '补改动时不能盖掉同一个人的另一行');

  // 3. 新版小说里没有钥匙了：后面删钥匙的指令要跳过，不能删掉同一个人的伞
  const del = make(novelFloor, [edit('deleteRow(1, 1)')]);
  r = resume(del, edit(...base.slice(0, 4)));
  assert.equal(r.skipped.length, 1);
  assert.deepEqual(dump(2, '重要物品表格').map(x => x[2]), ['伞']);

  // 4. 同一个人的两行很像（只差一格）：改、加、删都不能串行
  const twins = [`insertRow(1, ${row(['悠悠', '红色', '伞', '陈默送的'])})`, `insertRow(1, ${row(['悠悠', '红色', '围巾', '陈默送的'])})`];
  const same = (played) => {
    const o = make(edit(...twins), played);
    const last = o.chat.length - 1;
    const expected = dumpOf(o, last, '重要物品表格');
    const got = resume(o, edit(...twins));
    assert.deepEqual([got.skipped, got.lost], [[], []]);
    assert.deepEqual(dump(last, '重要物品表格'), expected);
  };
  same([edit('updateRow(1, 0, {2:"帽子"})', 'updateRow(1, 1, {3:"苏晴送的"})')]);
  same([(all) => add(all[1], ['悠悠', '红色', '手套', '陈默送的'])]);
  same([(all) => add(all[1], ['悠悠', '红色', '伞', '陈默送的'])]);   // 一模一样的第二把
  same([edit('deleteRow(1, 0)'), edit('updateRow(1, 0, {1:"蓝色"})')]);
  // 新版小说里没有围巾了：删围巾、改围巾都不能落到伞上
  for (const cmd of ['deleteRow(1, 1)', 'updateRow(1, 1, {1:"破了"})']) {
    r = resume(make(edit(...twins), [edit(cmd)]), edit(twins[0]));
    assert.equal(r.skipped.length, 1, cmd);
    assert.deepEqual(dump(2, '重要物品表格'), [['悠悠', '红色', '伞', '陈默送的']], cmd);
  }
  console.log('✓ 第一列重复的表：不误报、不改错行、不删错行');
}

// ---------- 连着重建很多层：表格页最后要停在最新一层
{
  const { refreshContextView } = await import(REPO + '/scripts/editor/chatSheetsDataView.js');
  use([], {});
  const c = context.chat;
  c.push({ is_user: false, mes: '0' });
  const s = BASE.createChatSheet(3, 1); s.name = '事件'; s.enable = true; s.save(c[0], true);
  for (const total of [33, 34, 35, 36]) {
    c.length = 1;
    const edited = async (i) => { if (i) { c.push({ is_user: false, mes: String(i) }); s.save(c[i], true); } refreshContextView(); };
    for (let i = 0; i < total; i++) await (async () => { await edited(i); })();
    await new Promise(done => setTimeout(done, 5));
    assert.equal(DERIVED.any.renderDeep, total - 1, `${total} 层时最后一层没画`);
    assert.equal(BASE.contextViewRefreshing, false);
  }
  console.log('✓ 连续重建后表格页停在最新一层');
}
console.log('全部通过');
