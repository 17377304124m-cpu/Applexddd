(function () {
  'use strict';

  const form = document.getElementById('translate-form');
  const source = document.getElementById('translate-source');
  const target = document.getElementById('translate-target');
  const input = document.getElementById('translate-input');
  const output = document.getElementById('translate-output');
  const submit = document.getElementById('translate-submit');
  const copy = document.getElementById('translate-copy');
  const status = document.getElementById('translate-status');
  const statusText = document.getElementById('translate-status-text');
  const length = document.getElementById('translate-length');
  const external = document.getElementById('translate-web');
  const languages = [
    ['zh-CN', '简体中文'], ['zh-TW', '繁體中文'], ['en', '英语'], ['ja', '日语'], ['ko', '韩语'],
    ['fr', '法语'], ['de', '德语'], ['es', '西班牙语'], ['ru', '俄语'], ['pt', '葡萄牙语'], ['it', '意大利语']
  ];
  const encoder = new TextEncoder();
  let pending;

  for (const select of [source, target]) {
    for (const [code, name] of languages) select.add(new Option(name, code));
  }
  source.value = 'en';
  target.value = 'zh-CN';

  function renderLimit() {
    length.textContent = encoder.encode(input.value.trim()).length + ' / 500 字节';
  }

  function showStatus(message = '', state = 'notice') {
    if (message) status.dataset.state = state;
    else delete status.dataset.state;
    statusText.textContent = message;
  }

  function resetResult() {
    if (pending) pending.abort();
    pending = null;
    output.value = '';
    copy.disabled = true;
    submit.disabled = false;
    external.hidden = true;
    showStatus();
    renderLimit();
  }

  async function translatePublic(text, from, to, signal) {
    const url = new URL('https://api.mymemory.translated.net/get');
    url.search = new URLSearchParams({ q: text, langpair: from + '|' + to });
    const response = await fetch(url, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal });
    if (response.status === 429) throw new Error('MyMemory 当前达到请求限额，请稍后重试。');
    if (!response.ok) throw new Error('MyMemory 暂时无法连接，请稍后重试。');
    const data = await response.json();
    if (Number(data.responseStatus) === 429 || data.quotaFinished === true) {
      throw new Error('MyMemory 当前达到请求限额，请稍后重试。');
    }
    const textResult = data.responseData?.translatedText;
    if (Number(data.responseStatus) !== 200 || typeof textResult !== 'string' || !textResult.trim()) {
      throw new Error('MyMemory 未返回有效译文，请稍后重试。');
    }
    return textResult;
  }

  input.addEventListener('input', resetResult);
  for (const field of [source, target]) field.addEventListener('change', resetResult);
  document.getElementById('translate-swap').addEventListener('click', function () {
    [source.value, target.value] = [target.value, source.value];
    resetResult();
  });
  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (pending) return;
    resetResult();
    const text = input.value.trim();
    const from = source.value;
    const to = target.value;
    if (!text || from === to) {
      showStatus(text ? '请选择不同的源语言和目标语言。' : '请先填写要翻译的文字。', 'error');
      return;
    }
    if (encoder.encode(text).length > 500) {
      showStatus('每次最多翻译 500 字节，请缩短原文。', 'error');
      return;
    }
    const request = new AbortController();
    const timeout = setTimeout(function () { request.abort(); }, 45000);
    pending = request;
    submit.disabled = true;
    showStatus('正在翻译…', 'loading');
    try {
      const translation = await translatePublic(text, from, to, request.signal);
      if (pending !== request) return;
      output.value = translation;
      copy.disabled = false;
      showStatus('翻译完成。', 'success');
    } catch (error) {
      if (pending !== request) return;
      showStatus(request.signal.aborted ? '翻译请求超时，请重试。'
        : error instanceof TypeError ? '无法连接翻译服务，请检查网络后重试。' : error.message, 'error');
      external.href = 'https://translate.google.com/?' + new URLSearchParams({ sl: from, tl: to, text, op: 'translate' });
      external.hidden = false;
    } finally {
      clearTimeout(timeout);
      if (pending === request) {
        pending = null;
        submit.disabled = false;
      }
    }
  });

  copy.addEventListener('click', async function () {
    try {
      await navigator.clipboard.writeText(output.value);
      showStatus('译文已复制。', 'success');
    } catch (error) {
      output.select();
      showStatus('请选择并复制译文。');
    }
  });
  renderLimit();
})();
