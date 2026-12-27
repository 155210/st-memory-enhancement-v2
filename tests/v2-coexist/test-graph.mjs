// 用法：node --import ./tests/v2-coexist/register.mjs tests/v2-coexist/test-graph.mjs "$PWD"
// 检查人物关系图的新样子：取数、分圈子、排座位、六种画法、设置里的选项框
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const REPO = process.argv[2];
const chain = () => { const f = function(){}; const p = new Proxy(f, { get: (t, k) => k === 'then' ? undefined : (k === Symbol.toPrimitive ? () => '' : (k === 'length' ? 0 : p)), apply: () => p, construct: () => p }); return p; };
globalThis.$ = globalThis.jQuery = new Proxy(function(){}, { apply: () => chain(), get: () => chain() });
globalThis.document = chain(); globalThis.window = globalThis; globalThis.toastr = { warning(){}, success(){}, error(...a) { console.log('toast error', ...a); }, info(){} };
globalThis.localStorage = { getItem: () => null, setItem(){} };
const power_user = {}; const extension_settings = { disabledExtensions: [] }; const extensionNames = ['third-party/st-memory-enhancement-v2'];
const chat = []; const chatMetadata = {};
const context = { chat, chatMetadata, name1: '江辰', registerMacro(){}, macros: null };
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
await import(REPO + '/index.js');
DERIVED.any.chatSheetMap = {};
const { collectPeople } = await import(REPO + '/core/graphData.js');
const { createLayout } = await import(REPO + '/core/graphLayout.js');
const { brief, cast, circles, halve, roomFor, wide, W } = await import(REPO + '/scripts/renderer/graphStage.js');
const { SCENES } = await import(REPO + '/scripts/renderer/graphScenes.js');
const { STYLES, graphStyle } = await import(REPO + '/scripts/renderer/relationGraphView.js');
const CS = await import(REPO + '/core/characterStatus.js');

const setRow = (s, r, values) => s.getCellsByRowIndex(r).forEach((c, i) => { if (i) c.data.value = values[i - 1] ?? ''; });
const mkChat = (name, headers, rows = []) => {
  const s = BASE.createChatSheet(headers.length + 1, 1); s.name = name; setRow(s, 0, headers); s.enable = true;
  rows.forEach(values => { s.findCellByPosition(s.getRowCount() - 1, 0).newAction('insertDownRow', {}, false); setRow(s, s.getRowCount() - 1, values); });
  return s;
};

// ---- 取数
const sheets = [
  mkChat('角色特征表格', ['角色名', '性格'], [['林悠悠|悠悠', '开朗'], ['陈默', '冷'], ['苏晴', '温柔'], ['路人', '普通']]),
  mkChat('角色与<user>社交表格', ['角色名', '对<user>关系', '对<user>态度', '对<user>好感', '对<user>称呼'], [['悠悠', '青梅竹马', '亲近', '80', '小辰'], ['陈默', '室友', '', '很低', '']]),
  mkChat('大总结', ['内容', '层级', '楼层范围', '涉及角色'], [['a', '大', '1-2', '林悠悠|路人'], ['b', '大', '3-4', '林悠悠|路人'], ['c', '大', '5-6', '苏晴']]),
  mkChat('角色关系表', ['角色A', '角色B', '关系', '#关系变化'], [['悠悠', '陈默', '暗恋', '吵架；和好'], ['苏晴', '陈默', '宿敌', ''], ['<user>', '苏晴', '师徒', '']]),
];
const data = collectPeople(sheets);
const who = n => data.people.findIndex(p => p.name === n);
const linkOf = (a, b) => data.pairs.find(p => [p.a, p.b].sort().join() === [who(a), who(b)].sort().join());
assert.deepEqual(data.people.map(p => p.name).sort(), ['林悠悠', '陈默', '苏晴', '路人'].sort(), '你不算在里面，外号归到主名');
const you = data.people[who('林悠悠')];
assert.deepEqual([you.favour, you.relation, you.mood, you.call], [80, '青梅竹马', '亲近', '小辰']);
assert.equal(data.people[who('陈默')].favour, null, '好感写的不是数字就当没写');
assert.equal(data.people[who('苏晴')].relation, '师徒', '角色关系表里写着你的那行算对你的关系');
assert.equal(linkOf('林悠悠', '陈默').text, '暗恋');
assert.equal(linkOf('林悠悠', '陈默').change, '和好', '只留最近一次变化');
assert.equal(linkOf('林悠悠', '路人').times, 2, '没写关系的人连一根最常同场的线');
assert.equal(collectPeople(sheets, 2).people.length, 2, '人数上限');
assert.equal(collectPeople(sheets, 2).more, 2, '没画的人数');
assert.equal(CS.statusNumber({ fields: { '对<user>好感': '66' } }, '好感'), 66);
assert.equal(CS.statusNumber(undefined, '好感'), undefined);
console.log('✓ 取数：好感、关系、最近变化、同场线、人数上限');

// ---- 字和圈子
assert.equal(brief('青梅竹马'), '青梅竹马');
assert.equal(brief('表面上是同学，其实一直在暗中保护她的人'), '表面上是同学');
assert.ok(wide(brief('一二三四五六七八九十一二三四五六七八九十')) <= 11, '没有标点的长词截断');
assert.deepEqual(halve('照屋杏奈子'), ['照屋杏', '奈子']);
assert.equal(halve('Anna Maria').join('|'), 'Anna|Maria', '断在空格');
const ring = circles(6, [[0, 1], [1, 2], [0, 2], [3, 4], [4, 5], [3, 5], [2, 3]].map(([a, b]) => ({ a, b })));
assert.ok(ring[0] === ring[1] && ring[1] === ring[2] && ring[3] === ring[4] && ring[4] === ring[5] && ring[0] !== ring[3], '两伙人分成两圈');
assert.deepEqual(circles(3, []).sort(), [0, 1, 2], '没有线也不出错');
console.log('✓ 短词、折行、分圈子');

// ---- 六种画法：真的排一遍座位，再拼出整张图
const paper = () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: (t, k) => k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => new Proxy({}, { get: () => () => {}, set: () => true }), set: () => true }), toDataURL: () => 'data:,' });
globalThis.document = { createElement: paper };
const fake = (n, scored = true) => ({
  people: Array.from({ length: n }, (_, i) => ({ name: i === 1 ? '<b>&"\'坏名字' : i === 2 ? 'Anna Maria Lopez' : `角色${i}号`, favour: scored ? (i * 37) % 101 : null, relation: i % 3 ? '同学' : '', mood: '', call: '', avatar: i % 2 ? 'a.png' : '' })),
  pairs: Array.from({ length: n > 1 ? n : 0 }, (_, i) => ({ a: i, b: (i * 5 + 1) % n, text: i % 2 ? '朋友' : '互相看不顺眼的对手', change: '', times: 0 })).filter(p => p.a !== p.b),
  more: 0,
});
const arrange = (scene, G, H, extra = {}) => {
  const plan = scene.plan(G, H), foot = scene.foot(G), size = T => scene.size(T, false);
  const boxes = G.all.map(i => foot(i).map(b => b.map(v => v * G.Z)));
  const layout = createLayout({ ...plan, boxes, links: G.pairs.map(p => ({ a: p.a, b: p.b, room: roomFor(p.word, size) })), you: { who: G.me, room: G.yours.map(w => (w ? roomFor(w, size) : null)) }, limitMs: 300, ...extra });
  for (let k = 0; !layout.run(50); k++) assert.ok(k < 200, '排座位要停得下来');
  return { plan, boxes, P: layout.places() };
};
const clash = (boxes, P) => {
  const hit = [];
  boxes.forEach((A, i) => boxes.forEach((B, j) => {
    if (j > i && A.some(a => B.some(b => Math.min(P[i][0] + a[2], P[j][0] + b[2]) - Math.max(P[i][0] + a[0], P[j][0] + b[0]) > 6 && Math.min(P[i][1] + a[3], P[j][1] + b[3]) - Math.max(P[i][1] + a[1], P[j][1] + b[1]) > 6))) hit.push(`${i}-${j}`);
  }));
  return hit;
};
for (const scene of Object.values(SCENES)) {
  for (const [n, scored] of [[1, true], [12, true], [25, true], [25, false]]) {
    const G = cast(fake(n, scored)), H = 742, where = `${scene.label} ${n} 人${scored ? '' : '（没好感）'}`;
    const { plan, boxes, P } = arrange(scene, G, H);
    assert.equal(P.length, n + 1);
    P.forEach(([x, y], i) => {
      assert.ok(Number.isFinite(x) && Number.isFinite(y), `${where} 位置是数字`);
      for (const b of boxes[i]) assert.ok(x + b[0] >= -1 && x + b[2] <= W + 1 && y + b[1] >= -1 && y + b[3] <= H + 1, `${where} 第 ${i} 个人在画面里`);
    });
    assert.ok(clash(boxes, P).length <= 1, `${where} 人不叠在一起：${clash(boxes, P)}`);
    const o = scene.draw(G, H, P, plan);
    const out = o.back + (o.front || '') + G.all.map(i => o.node(i)).join('');
    assert.ok(!/NaN|undefined|\[object/.test(out), `${where} 没有算坏的数`);
    assert.ok(!out.includes('<b>&'), `${where} 名字里的尖括号要转义`);
    assert.ok(o.title, where);
  }
}
console.log('✓ 六种画法：1 到 25 个人都不出界、不重叠、没有坏数，名字转义');

// ---- 好感分层：四季里喜欢你的人在上面
{
  const G = cast(fake(20)), { P } = arrange(SCENES.season, G, 742);
  const mean = f => { const l = G.people.map((p, i) => [p.favour, P[i][1]]).filter(([v]) => f(v)); return l.reduce((s, [, y]) => s + y, 0) / l.length; };
  assert.ok(mean(v => v >= 75) < mean(v => v >= 50 && v < 75) && mean(v => v >= 25 && v < 50) < mean(v => v < 25), '好感越高越靠上');
  // 加一个人，其他人留在原处附近
  const more = cast(fake(20)), again = arrange(SCENES.season, more, 742, { start: [...P.slice(0, 19), null, P[20]] });
  const moved = P.slice(0, 19).map((p, i) => Math.hypot(p[0] - again.P[i][0], p[1] - again.P[i][1])).sort((a, b) => a - b);
  assert.ok(moved[9] < 30, `加了人以后其他人不乱跑（中位挪了 ${moved[9].toFixed(0)}）`);
  console.log('✓ 好感高低、加人以后位置稳定');
}

// ---- 选项框
const html = readFileSync(REPO + '/assets/templates/index.html', 'utf8');
const options = [...html.match(/id="table_v2_graph_style"[\s\S]*?<\/select>/)[0].matchAll(/<option value="(\w+)">([^<]+)</g)].map(m => [m[1], m[2]]);
assert.deepEqual(options, STYLES, '设置页和关系图窗口的选项一样');
assert.equal(options.length, 7);
USER.tableBaseSetting.v2_graph_style = 'net'; assert.equal(graphStyle(), 'net');
USER.tableBaseSetting.v2_graph_style = '没有这种'; assert.equal(graphStyle(), 'classic', '认不出的设置按原版');
assert.ok(existsSync(REPO + '/assets/fonts/ZCOOLKuaiLe.woff2') && existsSync(REPO + '/assets/fonts/OFL.txt'));
assert.ok(!/^import .*(relationGraphView|graphScenes|graphStage)/m.test(readFileSync(REPO + '/index.js', 'utf8')), '画图的代码点开才加载');
console.log('✓ 选项框：7 种，默认原版，点开才加载');
process.exit(0);
