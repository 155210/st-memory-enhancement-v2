// 问题清单（v2.45）里修掉的问题的回归测试：H1、H2、H3、M1、L7、L9、L14、M14
import assert from 'node:assert/strict';
import { setup } from './audit-stub.mjs';
const REPO = process.argv[2];
const { chat, chatMetadata } = setup();
const { BASE, USER, DERIVED, EDITOR } = await import(REPO + '/core/manager.js');
const { V2 } = await import(REPO + '/core/v2keys.js');
const idx = await import(REPO + '/index.js');
const rows = await import(REPO + '/core/rowIdentity.js');
const { planBackfill } = await import(REPO + '/core/backfill.js');
const { isSystemNotice } = await import(REPO + '/core/chatText.js');
const log = globalThis.__say;

const dump = (s) => { const out = []; for (let r = 1; r < s.getRowCount(); r++) out.push(s.getCellsByRowIndex(r).slice(1).map(c => c.data.value ?? '').join(' | ')); return out; };
const tables = () => Object.fromEntries(BASE.getLastestSheets().map(s => [s.name, dump(s)]));
const reset = () => { chat.length = 0; Object.keys(chatMetadata).forEach(k => delete chatMetadata[k]); DERIVED.any.chatSheetMap = {}; chat.push({ is_user: false, mes: '开场白' }); };
const mk = (name, headers) => { const s = BASE.createChatSheet(headers.length + 1, 1); s.name = name; s.enable = true; s.getCellsByRowIndex(0).forEach((c, i) => { if (i) c.data.value = headers[i - 1]; }); s.save(chat[0], true); return s; };
const reply = (edit) => { chat.push({ is_user: true, mes: 'u' }); chat.push({ is_user: false, mes: `正文 <tableEdit><!--\n${edit}\n--></tableEdit>` }); return chat[chat.length - 1]; };

// H1：换楼层读表后位置缓存要作废，重新生成时不能写到别的行
reset();
mk('杂项表', ['内容', '备注']);
idx.handleEditStrInMessage(reply([0, 1, 2, 3, 4].map(i => `insertRow(0, {0:"事件${i}", 1:"原始${i}"})`).join('\n')));
idx.handleEditStrInMessage(reply('deleteRow(0, 1)'));
void BASE.getLastestSheets()[0].findCellByPosition(1, 1).position;   // 在表格页点一下格子
chat[4].mes = '正文 <tableEdit><!--\nupdateRow(0, 3, {1:"改了事件3"})\n--></tableEdit>';
idx.handleEditStrInMessage(chat[4]);
assert.deepEqual(tables()['杂项表'], ['事件0 | 原始0', '事件1 | 原始1', '事件2 | 原始2', '事件3 | 改了事件3', '事件4 | 原始4']);
log('✓ H1 重新生成时按行号写到正确的行');

// H2：在没有快照的楼层手动改一张表，别的表不能被当成空表存下去
reset();
mk('物品表', ['物品', '说明']); mk('杂项表', ['内容', '备注']);
idx.handleEditStrInMessage(reply('insertRow(0, {0:"钥匙", 1:"家门"})\ninsertRow(1, {0:"约定", 1:"周末见"})\ninsertRow(1, {0:"欠债", 1:"五百"})'));
chat.push({ is_user: true, mes: 'u' }); chat.push({ is_user: false, mes: '这条回复没有被处理' });
BASE.getLastestSheets().find(s => s.name === '物品表').findCellByPosition(1, 2).editCellData({ value: '家门（手动改）' });
assert.equal(Object.keys(chat[4][V2.pieceHash]).length, 2, '第一次在这层存表时要带上别的表');
idx.handleEditStrInMessage(reply('insertRow(1, {0:"新事", 1:"刚发生"})'));
assert.deepEqual(tables(), { '物品表': ['钥匙 | 家门（手动改）'], '杂项表': ['约定 | 周末见', '欠债 | 五百', '新事 | 刚发生'] });
log('✓ H2 残缺快照会从更早的楼层补全');

// H3：AI 把截短的内容抄回来时原文不动，只把新写的接上
const full = '外表冷淡寡言，其实非常在意身边的人；小时候被寄养在外婆家，怕打雷，喜欢在雨天弹钢琴，讨厌别人提起她的父亲';
const sent = full.slice(0, 30) + '…';
assert.equal(rows.resolveCellWrite('性格', full, sent, false, true), undefined);
assert.equal(rows.resolveCellWrite('性格', full, sent + '最近开始学做饭', false, true), `${full}；最近开始学做饭`);
const hist = '入学第一天在图书馆认识；运动会上被救了一次；一起去看了烟花';
assert.equal(rows.resolveCellWrite('#往事', hist, '…一起去看了烟花', false, true), undefined);
assert.equal(rows.resolveCellWrite('#往事', hist, '…一起去看了烟花；周末一起做了饭', false, true), `${hist}；周末一起做了饭`);
log('✓ H3 截短的内容抄回来不覆盖原文');

// M1：分步填表入口和普通模式一样，不执行 AI 对大总结的增删和对事件历史的删除
reset();
Object.assign(USER.tableBaseSetting, { v2_summary_enabled: true, v2_summary_event_threshold: 100 });
mk('事件历史', ['事件', '日期']); mk('大总结', ['内容', '层级', '楼层范围', '涉及角色']);
idx.handleEditStrInMessage(reply('insertRow(0, {"0":"事件A","1":"6月1日"})\ninsertRow(0, {"0":"事件B","1":"6月2日"})'));
chat.push({ is_user: true, mes: 'u' }); chat.push({ is_user: false, mes: '正文（分步模式，没有指令）' });
idx.executeTableEditActions(['<!--\ndeleteRow(0, 0)\ninsertRow(1, {"0":"AI 自己写的总结","1":"大"})\n-->'], chat[4]);
assert.deepEqual(tables(), { '事件历史': ['事件A | 6月1日', '事件B | 6月2日'], '大总结': [] });
log('✓ M1 分步填表不执行被程序接管的指令');

// L7：刷新页面后按内容重建表格，旧格子要能复用
reset();
mk('杂项表', ['内容', '备注']);
idx.handleEditStrInMessage(reply('insertRow(0, {0:"a", 1:"b"})\ninsertRow(0, {0:"c", 1:"d"})'));
let sheet = BASE.getLastestSheets()[0];
const values = (s) => s.hashSheet.map(row => row.map(uid => s.cells.get(uid)?.data?.value ?? ''));
sheet.rebuildHashSheetByValueSheet(values(sheet)); sheet.save(chat[2], true);
DERIVED.any.chatSheetMap = {};
sheet = BASE.getLastestSheets()[0];
const before = sheet.cellHistory.length;
sheet.rebuildHashSheetByValueSheet(values(sheet));
assert.equal(sheet.cellHistory.length, before);
log('✓ L7 重新读入后重建表格不再给每个格子新建一份');

// L9：结束楼层没填时按最后一层算
assert.ok(planBackfill({ from: 0, to: undefined, batch: 5 }).end === chat.length - 1);
assert.ok(planBackfill({ from: 0, to: NaN, batch: 5 }).end === chat.length - 1);
log('✓ L9 回填的结束楼层留空时按最后一层');

// L14：不用后行断言的拆分结果和原来一样
assert.deepEqual(rows.splitSlashItems('6/1 见面/送了礼物／2025/06/01 去海边'), ['6/1 见面', '送了礼物', '2025/06/01 去海边']);
assert.deepEqual(rows.splitSlashItems('a/1'), ['a', '1']);
log('✓ L14 斜杠拆分不拆日期');

// M14：隐藏的楼层不是系统消息
assert.equal(isSystemNotice({ is_system: true }), false);
assert.equal(isSystemNotice({ is_system: true, extra: { type: 'narrator' } }), true);
log('✓ M14 隐藏楼层照常参与回填、融合和数轮次');

// M7：自动大总结连续失败 3 次要弹窗让用户选，不能只闪一条提示
reset();
const sm = await import(REPO + '/core/summaryManager.js');
Object.assign(USER.tableBaseSetting, { v2_summary_enabled: true, v2_summary_event_threshold: 3, v2_summary_event_keep: 1 });
mk('事件历史', ['事件', '日期']); mk('大总结', ['内容', '层级', '楼层范围', '涉及角色']);
idx.handleEditStrInMessage(reply([1, 2, 3, 4].map(i => `insertRow(0, {"0":"事件${i}","1":"6月${i}日"})`).join('\n')));
let popups = 0;
const realPopup = EDITOR.callGenericPopup;
EDITOR.callGenericPopup = async (html) => { popups++; assert.match(String(html), /连续失败 3 次/); return 2; };
const realAsk = sm.summaryHooks.ask;
sm.summaryHooks.ask = async () => { throw new Error('接口报错'); };
for (let i = 0; i < 3; i++) await sm.runSummaryAfterFill(chat[2]);
await new Promise(resolve => setTimeout(resolve, 20));
assert.equal(popups, 1);
assert.equal(USER.tableBaseSetting.v2_summary_enabled, false, '选「关掉自动大总结」后开关要关上');
assert.deepEqual(tables()['事件历史'].length, 4, '失败时事件一条都不能少');
sm.summaryHooks.ask = realAsk; EDITOR.callGenericPopup = realPopup;
log('✓ M7 大总结连续失败 3 次会弹窗，按用户的选择处理');
