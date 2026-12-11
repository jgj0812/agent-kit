// webview 캡처용 가짜 Electron preload API. 프로젝트의 docs/manual/shots-mock.js 로 복사해서 고쳐 쓴다.
// 앱이 contextBridge 로 노출한 이름(예: window.api)에 시연용 값을 돌려준다.
(() => {
  const RESPONSES = {
    // getSettings: { theme: "dark" },
    // listItems: () => [{ id: 1, name: "예시" }],
  };
  const api = new Proxy({}, { get: (_, name) => async (...args) => {
    const r = RESPONSES[name]; return typeof r === 'function' ? r(...args) : r ?? null; } });
  window.api = api;            // 앱이 쓰는 이름으로 바꾼다 (window.electronAPI 등)
  window.electronAPI = api;
  window.__AGENT_KIT_SHOT__ = true;
})();
