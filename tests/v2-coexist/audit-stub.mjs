// 问题清单（v2.45）回归测试用的测试桩，写法照 test-rows.mjs
export function setup() {
  const chain = () => { const f = function(){}; const p = new Proxy(f, { get: (t, k) => k === 'then' ? undefined : (k === Symbol.toPrimitive ? () => '' : (k === 'length' ? 0 : p)), apply: () => p, construct: () => p }); return p; };
  const readyFns = [];
  globalThis.$ = globalThis.jQuery = new Proxy(function(){}, { apply: (t, self, [a]) => { if (typeof a === 'function') { readyFns.push(a); return chain(); } return chain(); }, get: () => chain() });
  globalThis.document = chain(); globalThis.window = globalThis;
  const toasts = [];
  globalThis.toastr = { warning: (...a) => toasts.push(['warning', ...a]), success(){}, error: (...a) => toasts.push(['error', ...a]), info(){} };
  globalThis.localStorage = { getItem: () => null, setItem(){} };
  const power_user = {}; const extension_settings = { disabledExtensions: [] }; const extensionNames = ['third-party/st-memory-enhancement-v2'];
  const chat = []; const chatMetadata = {};
  const context = { chat, chatMetadata, registerMacro(){}, macros: null, name1: '江辰' };
  const state = { popupAnswer: true, saves: 0 };
  globalThis.__ST = {
    DOMPurify: { sanitize: x => x }, Bowser: {}, slideToggle(){}, LoadLocal(){}, SaveLocal(){}, LoadLocalBool(){},
    POPUP_TYPE: { CONFIRM: 1, TEXT: 2, INPUT: 3 }, Popup: class {}, callGenericPopup: async () => state.popupAnswer,
    extensionNames, extension_settings, getContext: () => context, renderExtensionTemplateAsync: async () => '',
    getCurrentLocale: () => 'zh-cn', power_user, applyPowerUserSettings(){}, getContextSettings(){}, loadPowerUserSettings(){},
    reloadCurrentChat(){}, saveSettingsDebounced(){}, saveSettings(){}, getSlideToggleOptions(){}, generateRaw(){}, saveChat: async () => { state.saves++; },
    eventSource: { on(){} }, event_types: {}, getRequestHeaders: () => ({}), saveGroupChat(){}, selected_group: null,
  };
  globalThis.fetch = async () => ({ json: async () => ({}) });
  // 静音插件自己的 console.log
  const origLog = console.log; const origWarn = console.warn; const origErr = console.error;
  globalThis.__say = (...a) => origLog(...a);
  console.log = () => {}; console.warn = () => {}; console.error = () => {};
  return { chat, chatMetadata, context, toasts, state, power_user };
}
