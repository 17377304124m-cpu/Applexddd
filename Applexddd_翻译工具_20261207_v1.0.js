(function (root) {
  'use strict';

  const form = document.getElementById('translate-form');
  const source = document.getElementById('translate-source');
  const target = document.getElementById('translate-target');
  const service = document.getElementById('translate-service');
  const input = document.getElementById('translate-input');
  const output = document.getElementById('translate-output');
  const submit = document.getElementById('translate-submit');
  const copy = document.getElementById('translate-copy');
  const status = document.getElementById('translate-status');
  const length = document.getElementById('translate-length');
  const external = document.getElementById('translate-web');
  const languages = [
    ['zh-CN', '简体中文'], ['zh-TW', '繁體中文'], ['en', '英语'], ['ja', '日语'], ['ko', '韩语'],
    ['fr', '法语'], ['de', '德语'], ['es', '西班牙语'], ['ru', '俄语'], ['pt', '葡萄牙语'], ['it', '意大利语']
  ];
  const encoder = new TextEncoder();
  let deepSeek;
  let pending;

  for (const select of [source, target]) {
    for (const [code, name] of languages) select.add(new Option(name, code));
  }
  source.value = 'en';
  target.value = 'zh-CN';

  function renderLimit() {
    length.textContent = service.value === 'mymemory'
      ? encoder.encode(input.value.trim()).length + ' / 500 字节'
      : input.value.length + ' / 4000 字符';
  }

  function resetResult() {
    if (pending) pending.abort();
    pending = null;
    output.value = '';
    copy.disabled = true;
    submit.disabled = false;
    external.hidden = true;
    external.removeAttribute('href');
    status.textContent = '';
    renderLimit();
  }

  async function translatePublic(text, from, to, signal) {
    const url = new URL('https://api.mymemory.translated.net/get');
    url.search = new URLSearchParams({ q: text, langpair: from + '|' + to });
    const response = await fetch(url, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal });
    if (response.status === 429) throw new Error('MyMemory 当前达到请求限额，可切换服务后重试。');
    if (!response.ok) throw new Error('MyMemory 暂时无法连接，可切换服务后重试。');
    const data = await response.json();
    if (Number(data.responseStatus) === 429 || data.quotaFinished === true) {
      throw new Error('MyMemory 当前达到请求限额，可切换服务后重试。');
    }
    const textResult = data.responseData?.translatedText;
    if (Number(data.responseStatus) !== 200 || typeof textResult !== 'string' || !textResult.trim()) {
      throw new Error('MyMemory 未返回有效译文，可切换服务后重试。');
    }
    return textResult;
  }

  input.addEventListener('input', resetResult);
  for (const field of [source, target, service]) field.addEventListener('change', resetResult);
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
    const provider = service.value;
    if (!text || from === to) {
      status.textContent = text ? '请选择不同的源语言和目标语言。' : '请先填写要翻译的文字。';
      return;
    }
    if (provider === 'mymemory' && encoder.encode(text).length > 500) {
      status.textContent = 'MyMemory 每次最多翻译 500 字节，请缩短原文或改用 DeepSeek。';
      return;
    }
    const request = new AbortController();
    const timeout = setTimeout(function () { request.abort(); }, 45000);
    pending = request;
    submit.disabled = true;
    status.textContent = '正在翻译…';
    try {
      if (provider === 'deepseek' && !deepSeek) throw new Error('请先在「我的 → 配置」完成 DeepSeek 配置。');
      const translation = provider === 'deepseek'
        ? await deepSeek(text, source.selectedOptions[0].text, target.selectedOptions[0].text, request.signal)
        : await translatePublic(text, from, to, request.signal);
      if (pending !== request) return;
      output.value = translation;
      copy.disabled = false;
      status.textContent = '翻译完成。';
    } catch (error) {
      if (pending !== request) return;
      status.textContent = request.signal.aborted ? '翻译请求超时，请重试。'
        : error instanceof TypeError ? '无法连接翻译服务，请检查网络或切换服务。' : error.message;
      external.href = 'https://translate.google.com/?' + new URLSearchParams({ sl: from, tl: to, text: text, op: 'translate' });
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
      status.textContent = '译文已复制。';
    } catch (error) {
      output.select();
      status.textContent = '请选择并复制译文。';
    }
  });
  root.TranslateTool = { setDeepSeek: function (translate) { deepSeek = translate; } };
  renderLimit();
})(window);
