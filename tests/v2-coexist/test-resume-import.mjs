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
const { autoReplayMerge, pendingMerge } = await import(REPO + '/core/branchMerge.js');

const clone = (v) => JSON.parse(JSON.stringify(v));
const use = (chat, meta) => { context.chat = chat; context.chatMetadata = meta; DERIVED.any.chatSheetMap = {}; };
const edit = (...lines) => `正文<tableEdit><!--\n${lines.join('\n')}\n--></tableEdit>`;
const sheetsAt = (i) => BASE.hashSheetsToSheets(BASE.getPieceHash(context.chat[i]));
const dump = (i, name) => { const s = sheetsAt(i).find(x => x.name === name); const out = []; for (let r = 1; r < s.getRowCount(); r++) out.push(s.getCellsByRowIndex(r).slice(1).map(c => c.data.value ?? '')); return out; };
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
console.log('全部通过');
