'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const invoke = (cmd, args = {}) => window.__TAURI__.core.invoke(cmd, args);
  const android = () => window.AgbAndroid || null;

  let store = { profiles: [], active_id: null, auto_connect: true, alerts_enabled: true };

  function showStatus(msg, kind = '') {
    const el = $('status');
    el.hidden = !msg;
    el.className = 'status' + (kind ? ' ' + kind : '');
    el.textContent = msg || '';
  }

  function render() {
    const list = $('profile-list');
    list.replaceChildren();
    $('empty').hidden = store.profiles.length > 0;
    $('p-auto').checked = !!store.auto_connect;
    $('p-alerts').checked = !!store.alerts_enabled;

    for (const p of store.profiles) {
      const li = document.createElement('li');
      li.className = 'profile' + (p.id === store.active_id ? ' active' : '');

      const top = document.createElement('div');
      top.className = 'profile-top';
      const name = document.createElement('span');
      name.className = 'profile-name';
      name.textContent = p.name;
      top.append(name);

      const url = document.createElement('div');
      url.className = 'profile-url';
      url.textContent = p.url;

      const actions = document.createElement('div');
      actions.className = 'profile-actions';

      const openBtn = document.createElement('button');
      openBtn.className = 'btn primary';
      openBtn.textContent = '연결';
      openBtn.onclick = () => connectTo(p);

      const probeBtn = document.createElement('button');
      probeBtn.className = 'btn';
      probeBtn.textContent = '연결 확인';
      probeBtn.onclick = async () => {
        probeBtn.disabled = true;
        showStatus(`${p.name} 확인 중…`);
        try {
          const r = await invoke('probe_server', { url: p.url });
          if (r.ok) {
            showStatus(`${p.name} 연결됨 · agent-kit ${r.version || '?'} (${r.paired ? '짝지음' : '짝짓기 필요'})`, 'ok');
          } else {
            showStatus(r.error || '연결할 수 없습니다.', 'err');
          }
        } catch (e) {
          showStatus(String(e), 'err');
        } finally {
          probeBtn.disabled = false;
        }
      };

      const delBtn = document.createElement('button');
      delBtn.className = 'btn danger';
      delBtn.textContent = '삭제';
      delBtn.onclick = async () => {
        if (!confirm(`"${p.name}" 서버를 목록에서 삭제할까요?`)) return;
        store = await invoke('delete_profile', { id: p.id });
        render();
      };

      actions.append(openBtn, probeBtn, delBtn);
      li.append(top, url, actions);
      list.append(li);
    }
  }

  async function connectTo(profile, silent = false) {
    if (!silent) showStatus(`${profile.name}에 연결하는 중…`);
    try {
      await invoke('set_active_profile', { id: profile.id });
      const bridge = android();
      if (bridge && typeof bridge.configureServer === 'function') {
        bridge.configureServer(profile.url, !!store.alerts_enabled);
      }
      location.replace(profile.url);
      return true;
    } catch (e) {
      showStatus(String(e), 'err');
      return false;
    }
  }

  $('add-form').onsubmit = async (ev) => {
    ev.preventDefault();
    showStatus('');
    try {
      store = await invoke('save_profile', {
        id: null,
        name: $('f-name').value,
        url: $('f-url').value,
      });
      $('f-name').value = '';
      $('f-url').value = '';
      render();
      showStatus('서버를 저장했습니다.', 'ok');
    } catch (e) {
      showStatus(String(e), 'err');
    }
  };

  async function updatePrefs() {
    store = await invoke('set_preferences', {
      autoConnect: $('p-auto').checked,
      alertsEnabled: $('p-alerts').checked,
    });
    const bridge = android();
    const active = store.profiles.find((p) => p.id === store.active_id);
    if (bridge && typeof bridge.configureServer === 'function') {
      bridge.configureServer(active ? active.url : '', !!store.alerts_enabled);
    }
  }
  $('p-auto').onchange = updatePrefs;
  $('p-alerts').onchange = updatePrefs;
  $('battery-btn').onclick = () => {
    const bridge = android();
    if (bridge && typeof bridge.openBatterySettings === 'function') bridge.openBatterySettings();
  };

  function refreshBatteryNotice() {
    const bridge = android();
    if (!bridge || typeof bridge.isBatteryUnrestricted !== 'function') {
      $('alerts-row').hidden = true;
      $('battery-row').hidden = true;
      $('alert-hint').textContent = "PC 앱에서는 상단 메뉴 'AI공방 → 서버 선택(Ctrl+Shift+L)'으로 언제든 서버를 바꿀 수 있습니다.";
      return;
    }
    $('alerts-row').hidden = false;
    const ok = !!bridge.isBatteryUnrestricted();
    $('battery-row').hidden = ok;
    $('alert-hint').textContent = ok
      ? "배터리 '제한 없음'이 적용되어 잠금 상태에서도 알림을 받을 수 있습니다."
      : "현재 배터리 절전(최적화) 상태입니다. 잠금 화면에서 알림을 놓치지 않으려면 위 버튼으로 '제한 없음'을 허용해 주세요.";
  }

  async function boot() {
    try {
      store = await invoke('list_profiles');
      render();
      refreshBatteryNotice();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') refreshBatteryNotice();
      });
      const bridge = android();
      const skipByBack = !!(bridge && typeof bridge.consumeSkipAutoConnect === 'function' && bridge.consumeSkipAutoConnect());
      const skipAuto = skipByBack || location.hash === '#launcher' || new URLSearchParams(location.search).get('launcher') === '1';
      if (!skipAuto && store.auto_connect && store.active_id) {
        const target = store.profiles.find((p) => p.id === store.active_id);
        if (target) await connectTo(target, false);
      }
    } catch (e) {
      showStatus(String(e), 'err');
    }
  }

  boot();
})();
