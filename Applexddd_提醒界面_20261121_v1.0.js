(function () {
  'use strict';

  const storageKey = 'Applexddd.reminderConnection';
  const scope = new URL('./', document.baseURI).href;
  const worker = new URL('./Applexddd_推送后台_20261121_v1.0.js', scope);
  const unsupported = '当前浏览器不支持通知。iPhone 或 iPad 请在系统升级至 16.4 或更新版本后，从 Safari 添加到主屏幕，再从主屏幕打开。';
  const permissionDenied = '通知权限未开启。请在浏览器或系统设置中允许通知，再重试。';
  class ReminderError extends Error {}

  let getData, serviceInput, tokenInput, enableButton, disableButton, status;
  let settings = null;
  let supported = false;
  let busy = false;
  let pendingSync = false;

  function serviceBase(value) {
    let url;
    try { url = new URL(value); } catch {}
    const loopback = url && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (!url || (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) ||
        url.username || url.password || url.search || url.hash) {
      throw new ReminderError('请输入有效的 HTTPS 推送服务地址。');
    }
    return url.href.replace(/\/+$/, '');
  }

  function readSettings() {
    const value = localStorage.getItem(storageKey);
    if (!value) return null;
    try { return JSON.parse(value); } catch { return null; }
  }

  function saveSettings(next) {
    try {
      if (next) localStorage.setItem(storageKey, JSON.stringify(next));
      else localStorage.removeItem(storageKey);
    } catch {
      throw new ReminderError('浏览器无法保存通知设置。请允许网站存储后重试。');
    }
    settings = next;
  }

  function updateControls() {
    const stopping = settings?.state === 'disabling';
    serviceInput.disabled = busy || Boolean(settings) || !supported;
    tokenInput.disabled = busy || (!supported && !settings);
    enableButton.disabled = busy || !supported || stopping;
    disableButton.disabled = busy || !settings;
    enableButton.textContent = settings?.state === 'active' ? '同步通知' :
      settings?.state === 'enabling' ? '重试启用' : '启用通知';
    disableButton.textContent = stopping ? '重试关闭' : '关闭通知';
    if (settings) serviceInput.value = settings.base;
  }

  async function request(connection, method, resource, body) {
    const headers = { Authorization: 'Bearer ' + connection.token };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    if (body) headers['Content-Type'] = 'application/json';
    try {
      const response = await fetch(connection.base + '/v1/reminders/' + resource, {
        method, headers, body: body && JSON.stringify(body), signal: controller.signal,
        credentials: 'omit', redirect: 'error', cache: 'no-store'
      });
      if (response.status === 401 || response.status === 403) {
        throw new ReminderError('服务拒绝了连接。请检查连接码后重试。');
      }
      if (!response.ok) throw new ReminderError('推送服务未接受请求。请检查服务设置后重试。');
      if (method === 'GET') return await response.json();
    } catch (error) {
      if (error instanceof ReminderError) throw error;
      throw new ReminderError('暂时无法连接推送服务。请检查服务地址和网络后重试。');
    } finally {
      clearTimeout(timeout);
    }
  }

  async function pushManager() {
    await navigator.serviceWorker.register(worker.href);
    const registration = await navigator.serviceWorker.ready;
    if (registration.scope !== scope) {
      throw new ReminderError('通知组件未就绪。请刷新页面后重试。');
    }
    return registration.pushManager;
  }

  function applicationKey(encoded) {
    if (typeof encoded === 'string' && /^[A-Za-z0-9_-]{87}$/.test(encoded)) {
      const bytes = Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/') + '='), c => c.charCodeAt(0));
      if (bytes.length === 65 && bytes[0] === 4) return bytes;
    }
    throw new ReminderError('推送服务的公钥无效。请检查服务设置后重试。');
  }

  function upload(connection, subscription) {
    const { birthdays, courses } = getData();
    return request(connection, 'PUT', 'device', {
      subscription: subscription.toJSON(),
      birthdays: birthdays.map(({ id, name, month, day, leap }) => ({ id, name, month, day, leap })),
      courses: courses.map(({ name, day, periods, weeks }) => ({ name, day, periods, weeks }))
    });
  }

  async function connect(connection, manager, subscription) {
    const { publicKey } = (await request(connection, 'GET', 'key')) || {};
    const key = applicationKey(publicKey);
    const oldKey = subscription?.options?.applicationServerKey;
    if (oldKey) {
      const bytes = new Uint8Array(oldKey);
      if (bytes.length !== key.length || !key.every((value, index) => value === bytes[index])) {
        if (settings) throw new ReminderError('推送公钥已更换。请关闭通知后重新启用。');
        await subscription.unsubscribe();
        subscription = null;
      }
    }

    if (settings?.endpoint && settings.endpoint !== subscription?.endpoint) {
      await request(connection, 'DELETE', 'device', { endpoint: settings.endpoint });
    }
    if (Notification.permission !== 'granted') throw new ReminderError(permissionDenied);
    const created = !subscription;
    try {
      subscription ||= await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    } catch {
      throw new ReminderError('浏览器未能恢复订阅。请在通知提醒页面点击启用或同步后重试。');
    }

    const next = { ...connection, endpoint: subscription.endpoint, state: 'active' };
    if (!settings || settings.endpoint !== next.endpoint) {
      try {
        saveSettings({ ...next, state: settings?.state === 'active' ? 'active' : 'enabling' });
      } catch (error) {
        if (created) await subscription.unsubscribe();
        throw error;
      }
    }
    await upload(connection, subscription);
    saveSettings(next);
  }

  async function run(work, message, fallback) {
    busy = true;
    status.textContent = message;
    updateControls();
    try {
      const locked = async () => {
        settings = readSettings();
        await work();
      };
      if (navigator.locks) await navigator.locks.request(storageKey, locked);
      else await locked();
    } catch (error) {
      status.textContent = error instanceof ReminderError ? error.message : fallback;
    } finally {
      busy = false;
      updateControls();
      if (pendingSync) {
        pendingSync = false;
        sync();
      }
    }
  }

  async function enable(event) {
    event.preventDefault();
    if (busy || !supported || settings?.state === 'disabling') return;

    let base, permission;
    const enteredToken = tokenInput.value.trim();
    try {
      base = serviceBase(serviceInput.value.trim());
      if (!/^[\x21-\x7e]+$/.test(enteredToken || settings?.token || '')) {
        throw new ReminderError('请输入推送服务的连接码。');
      }
      if (Notification.permission === 'denied') throw new ReminderError(permissionDenied);
      // Safari needs the permission request during the submit gesture.
      permission = Notification.permission === 'default' ? Notification.requestPermission() : Notification.permission;
      if (await permission !== 'granted') throw new ReminderError(permissionDenied);
    } catch (error) {
      status.textContent = error instanceof ReminderError ? error.message : permissionDenied;
      return;
    }
    if (busy) return;

    return run(async () => {
      if (settings && (settings.base !== base || settings.state === 'disabling')) {
        throw new ReminderError('通知正在其他页面设置。请刷新后重试。');
      }
      const token = enteredToken || settings?.token;
      if (!token) throw new ReminderError('请输入推送服务的连接码。');
      const manager = await pushManager();
      await connect({ base, token }, manager, await manager.getSubscription());
      tokenInput.value = '';
      status.textContent = '本设备通知已启用，生日和课表已同步。';
    }, '正在连接推送服务…', '启用失败。请检查通知权限后重试。');
  }

  function sync() {
    if (!supported) return;
    if (busy) {
      pendingSync = true;
      return;
    }
    if (settings?.state !== 'active') return;

    return run(async () => {
      if (settings?.state !== 'active') {
        status.textContent = settings ? '请重试关闭通知。' : '本设备通知已关闭。';
        return;
      }
      if (Notification.permission !== 'granted') throw new ReminderError(permissionDenied);
      const manager = await pushManager();
      const subscription = await manager.getSubscription();
      if (!subscription || subscription.endpoint !== settings.endpoint) {
        await connect(settings, manager, subscription);
      } else {
        await upload(settings, subscription);
      }
      status.textContent = '本设备通知已启用，生日和课表已同步。';
    }, '正在同步生日和课表…', '同步失败。请点击「同步通知」重试。');
  }

  function disable() {
    if (busy || !settings) return;
    const token = tokenInput.value.trim();
    return run(async () => {
      if (!settings) {
        status.textContent = '本设备通知已关闭。';
        return;
      }
      if (token && !/^[\x21-\x7e]+$/.test(token)) {
        throw new ReminderError('请输入推送服务的连接码。');
      }
      saveSettings({ ...settings, state: 'disabling' });
      const connection = { ...settings, token: token || settings.token };
      const results = await Promise.allSettled([
        (async () => {
          const registration = await navigator.serviceWorker?.getRegistration(scope);
          if (registration?.scope !== scope) return;
          const subscription = await registration.pushManager?.getSubscription();
          if (subscription && !await subscription.unsubscribe() && await registration.pushManager.getSubscription()) {
            throw new ReminderError('浏览器订阅还未关闭。请点击「重试关闭」。');
          }
        })(),
        request(connection, 'DELETE', 'device', { endpoint: connection.endpoint })
      ]);
      if (results[0].status === 'rejected') {
        throw new ReminderError('浏览器订阅还未关闭。请点击「重试关闭」。');
      }
      if (results[1].status === 'rejected') {
        throw new ReminderError('本设备已停止接收通知。服务端记录尚未清除，请检查连接后点击「重试关闭」。');
      }
      saveSettings(null);
      tokenInput.value = '';
      status.textContent = '本设备通知已关闭。';
    }, '正在关闭本设备通知…', '关闭失败。请点击「重试关闭」。');
  }

  function init(options) {
    const form = document.getElementById('reminder-form');
    if (!form) return;
    getData = options.getData;
    serviceInput = document.getElementById('reminder-service');
    tokenInput = document.getElementById('reminder-token');
    enableButton = document.getElementById('reminder-enable');
    disableButton = document.getElementById('reminder-disable');
    status = document.getElementById('reminder-status');
    supported = window.isSecureContext && Boolean(navigator.serviceWorker && window.Notification && window.PushManager);
    try {
      settings = readSettings();
    } catch {
      supported = false;
      status.textContent = '浏览器无法读取通知设置。请允许网站存储后刷新。';
      updateControls();
      return;
    }
    updateControls();
    if (!supported) {
      status.textContent = window.isSecureContext ? unsupported : '请通过 HTTPS 打开此页面以启用通知。';
    } else if (settings?.state === 'disabling') {
      status.textContent = '上次关闭尚未完成。请点击「重试关闭」。';
    } else if (settings?.state === 'enabling') {
      status.textContent = '上次启用尚未完成。请点击「重试启用」。';
    } else if (!settings) {
      status.textContent = '本设备通知未启用。';
    }

    form.addEventListener('submit', enable);
    disableButton.addEventListener('click', disable);
    window.addEventListener('online', sync);
    window.addEventListener('storage', event => {
      if (event.key !== storageKey || busy) return;
      settings = readSettings();
      updateControls();
      status.textContent = settings ? '通知设置已在其他页面更新。' : '本设备通知已关闭。';
    });
    sync();
  }

  window.ReminderUI = { init, sync };
})();
