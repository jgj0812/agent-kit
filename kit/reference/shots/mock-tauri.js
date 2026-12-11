// webview 캡처용 가짜 Tauri (v2). 프로젝트의 docs/manual/shots-mock.js 로 복사해서 고쳐 쓴다.
// 브라우저에서 프론트엔드만 띄워 찍을 때, 앱이 부르는 Tauri 명령(invoke)에 시연용 값을 돌려준다.
// 키: invoke 명령 이름, 값: 돌려줄 결과 (함수면 args 를 받아 결과를 돌려줌). 없는 명령은 null.
(() => {
  const RESPONSES = {
    // get_settings: { server_url: "http://demo.local", install_dir: "C:\\Games" },
    // list_games: () => [{ id: 1, title: "예시 게임" }],
  };
  const EVENTS = {};
  let cb = 0;
  const call = async (cmd, args) => {
    if (cmd === 'plugin:event|listen') return 0;
    if (cmd === 'plugin:event|unlisten') return null;
    const r = RESPONSES[cmd];
    return typeof r === 'function' ? r(args) : r ?? null;
  };
  window.__TAURI_INTERNALS__ = {
    invoke: (cmd, args) => call(cmd, args),
    transformCallback: (f) => { const id = ++cb; window[`_${id}`] = f; return id; },
    convertFileSrc: (p) => p,
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
    plugins: {},
  };
  window.__TAURI__ = { core: { invoke: (cmd, args) => call(cmd, args) }, event: { listen: async () => () => {} } };
  window.__AGENT_KIT_SHOT__ = true;   // 앱이 캡처 중인지 알고 싶을 때
  void EVENTS;
})();
