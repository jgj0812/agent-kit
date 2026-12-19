'use strict';
// 집 PC(agb serve 실행 호스트) 데스크톱 알림: 사람 필요(blocked) · 작업 완료(working → done).
// Windows PowerShell 5.1 WinRT Toast API 사용 (외부 패키지 불필요, windowsHide: true).
const { spawn } = require('child_process');

const WIN_TOAST_PS = [
  '$t = [Security.SecurityElement]::Escape($env:AK_NOTIFY_TITLE)',
  '$b = [Security.SecurityElement]::Escape($env:AK_NOTIFY_BODY)',
  '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null',
  '[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] > $null',
  '$xml = New-Object Windows.Data.Xml.Dom.XmlDocument',
  '$xml.LoadXml("<toast><visual><binding template=\'ToastGeneric\'><text>$t</text><text>$b</text></binding></visual></toast>")',
  '$toast = New-Object Windows.UI.Notifications.ToastNotification $xml',
  '[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier(\'{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe\').Show($toast)',
].join('; ');

function sendOsNotification(title, body, { platform = process.platform, log = () => {} } = {}) {
  const safeTitle = String(title || 'AI공방').replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 120);
  const safeBody = String(body || '').replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 200);
  try {
    let child = null;
    if (platform === 'win32') {
      child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', WIN_TOAST_PS], {
        env: { ...process.env, AK_NOTIFY_TITLE: safeTitle, AK_NOTIFY_BODY: safeBody },
        stdio: 'ignore',
        windowsHide: true,
      });
    } else if (platform === 'darwin') {
      const script = 'on run argv\ndisplay notification (item 2 of argv) with title (item 1 of argv)\nend run';
      child = spawn('osascript', ['-e', script, safeTitle, safeBody], { stdio: 'ignore', windowsHide: true });
    } else if (platform === 'linux') {
      child = spawn('notify-send', ['--', safeTitle, safeBody], { stdio: 'ignore', windowsHide: true });
    }
    if (child) {
      child.on('error', (e) => log(`데스크톱 알림 실행 실패: ${e.message}`));
      child.unref();
    }
  } catch (e) {
    log(`데스크톱 알림 오류: ${e.message}`);
  }
}

function createDesktopNotify({ enabled = true, send = null, log = () => {} } = {}) {
  const dispatch = send || ((title, body) => sendOsNotification(title, body, { log }));
  let prevStates = new Map();
  return {
    update(sessions, ready = true, suppressFor = null) {
      const previous = prevStates;
      const next = new Map();
      const events = [];
      for (const s of sessions || []) {
        if (s.status !== 'running') continue;
        const st = s.agent?.state || '';
        const prev = previous.get(s.id) || '';
        next.set(s.id, st);
        if (!enabled || !ready || s.id === suppressFor) continue;
        if (st === 'blocked' && prev !== 'blocked') {
          events.push({ s, title: 'AI공방 — 사람 필요', kind: 'blocked' });
        } else if (st === 'done' && prev === 'working') {
          events.push({ s, title: 'AI공방 — 작업 완료', kind: 'done' });
        }
      }
      prevStates = next;
      if (!enabled || !ready) return;
      for (const { s, title, kind } of events) {
        const wsName = String(s.wsName || '작업 공간').slice(0, 120);
        const appName = s.agent?.app || s.engine || '';
        const body = `${wsName}${appName ? ` · ${appName}` : ''}`;
        dispatch(title, body, { id: s.id, kind });
      }
    },
  };
}

module.exports = { createDesktopNotify, sendOsNotification };
