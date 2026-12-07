(function (root) {
  'use strict';

  const source = root.document?.currentScript?.src;
  const maxFileSize = 10 * 1024 * 1024;
  const maxPdfPages = 40;
  const maxExtractLength = 32768;
  const textFormats = new Set(['txt', 'md', 'csv', 'tsv', 'json', 'log']);
  const runtime = 'Applexddd_文档识别运行库_20261130_v1.0/';

  function decodePlainText(bytes) {
    const unicode = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le'
      : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : '';
    const formats = unicode ? [unicode] : ['utf-8', 'gb18030'];
    for (const format of formats) {
      try {
        const decoded = new TextDecoder(format, { fatal: true }).decode(bytes);
        if (!/[\u0000-\u0008\u000B\u000E-\u001F\u007F]/.test(decoded)) return decoded;
      } catch (_) {
        // The file may use the next supported text encoding.
      }
    }
    throw new Error('未读到有效的文字。请使用 UTF-8、带 BOM 的 UTF-16 或 GB18030 编码。');
  }

  function checkAbort(signal) {
    if (signal?.aborted) throw new DOMException('读取已取消。', 'AbortError');
  }

  function checkLength(text) {
    if (text.length > maxExtractLength) throw new Error('提取的文字超过 32768 字，请拆分文件后重试。');
    return text;
  }

  async function readWord(data, signal) {
    const { unzipSync } = await import(new URL(runtime + 'fflate.mjs', source).href);
    checkAbort(signal);
    const entry = 'word/document.xml';
    let files;
    try {
      files = unzipSync(data, {
        filter: file => file.name === entry && file.originalSize <= 3 * 1024 * 1024
      });
    } catch (_) {
      throw new Error('无法打开 DOCX。请确认文件未损坏、未加密。');
    }
    if (!files[entry]) throw new Error('未找到可读取的 DOCX 正文，或正文体积过大。');
    const xml = decodePlainText(files[entry]);
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('DOCX 正文包含不支持的 XML 内容。');
    const document = new DOMParser().parseFromString(xml, 'application/xml');
    const namespace = document.documentElement.namespaceURI;
    if (document.documentElement.localName !== 'document' || !namespace?.includes('/wordprocessingml/')) {
      throw new Error('无法解析 DOCX 正文。');
    }
    const paragraphs = Array.from(document.getElementsByTagNameNS(namespace, 'p'), paragraph => {
      let text = '';
      for (const node of paragraph.getElementsByTagName('*')) {
        if (node.namespaceURI !== namespace) continue;
        if (node.localName === 't') text += node.textContent;
        if (node.localName === 'tab') text += '\t';
        if (node.localName === 'br' || node.localName === 'cr') text += '\n';
      }
      return text;
    });
    return checkLength(paragraphs.join('\n').trim());
  }

  async function readPdf(data, signal) {
    const library = new URL(runtime, source);
    const pdf = await import(new URL('pdf.min.mjs', library).href);
    checkAbort(signal);
    pdf.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', library).href;
    const task = pdf.getDocument({
      data,
      cMapUrl: new URL('cmaps/', library).href,
      cMapPacked: true,
      disableFontFace: true,
      isEvalSupported: false,
      useWasm: false,
      enableXfa: false
    });
    let destroying;
    function stop() {
      destroying ||= task.destroy().catch(() => {});
      return destroying;
    }
    signal?.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(stop, 30000);
    try {
      let document;
      try {
        document = await task.promise;
      } catch (_) {
        checkAbort(signal);
        throw new Error('无法打开 PDF。请确认文件未加密、未损坏后重试。');
      }
      if (document.numPages > maxPdfPages) throw new Error('请将 PDF 拆成 40 页以内的文件后再读取。');
      let text = '';
      for (let number = 1; number <= document.numPages; number++) {
        checkAbort(signal);
        const page = await document.getPage(number);
        const content = await page.getTextContent();
        const pageText = content.items.map(item => typeof item.str === 'string'
          ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('')
          .replace(/[ \t]+\n/g, '\n')
          .replace(/(?<=\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu, '')
          .trim();
        if (pageText) text = checkLength(text ? text + '\n\n' + pageText : pageText);
        page.cleanup();
      }
      if (!text) throw new Error('PDF 没有可提取的文字。扫描页可截图后使用识图。');
      return text;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      await stop();
    }
  }

  async function readDocument(file, signal) {
    checkAbort(signal);
    const extension = file.name.split('.').pop().toLowerCase();
    if (!textFormats.has(extension) && extension !== 'pdf' && extension !== 'docx') {
      throw new Error('请选择 TXT、Markdown、CSV、TSV、JSON、LOG、DOCX 或有文字层的 PDF 格式。');
    }
    if (file.size > maxFileSize) throw new Error('请上传 10MB 以内的文件，较大的文件可先拆分。');
    const bytes = new Uint8Array(await file.arrayBuffer());
    checkAbort(signal);
    if (extension === 'pdf') return readPdf(bytes, signal);
    if (extension === 'docx') return readWord(bytes, signal);
    return checkLength(decodePlainText(bytes).trim());
  }

  async function readThumbnail(file, signal) {
    checkAbort(signal);
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 15 * 1024 * 1024) {
      throw new Error('请选择 15MB 以内的 PNG、JPG 或 WEBP 图片。');
    }
    const url = root.URL.createObjectURL(file);
    const image = new Image();
    const stop = () => { image.removeAttribute('src'); };
    signal.addEventListener('abort', stop, { once: true });
    try {
      image.src = url;
      try {
        await image.decode();
      } catch (_) {
        checkAbort(signal);
        throw new Error('图片无法读取，请换一张图片后重试。');
      }
      checkAbort(signal);
      const scale = Math.min(1, 384 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = root.document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.76, 0.56, 0.36]) {
        const thumbnail = canvas.toDataURL('image/jpeg', quality);
        if (thumbnail.startsWith('data:image/jpeg;base64,') && thumbnail.length <= 90000) return thumbnail;
      }
      throw new Error('无法生成图片预览，请缩小图片后重试。');
    } finally {
      signal.removeEventListener('abort', stop);
      root.URL.revokeObjectURL(url);
    }
  }

  function init({ form, input, status, insertText, addAttachment, reviewAccount, onVoiceMode, onAttachmentBusy }) {
    const host = form.querySelector('[data-chat-input-tools]');
    const voiceModeButton = form.querySelector('#p-voice-mode');
    const hold = form.querySelector('#p-voice-hold');
    if (!host || !voiceModeButton || !hold) return;
    const labels = { image: '照片', file: '文件', account: '识图存账号' };
    const actions = { image: '取消识图', file: '取消读取', account: '取消识图' };
    const icons = {
      image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 17 4-4 3 3 4-4 5 5"/>',
      file: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 11h18"/>',
      account: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="11" r="2"/><path d="M11 11h6m-2 0v2"/>'
    };
    host.insertAdjacentHTML('afterbegin', `${Object.entries(labels).map(([kind, label]) => `
      <button class="p-attachment-tile" type="button" data-media-action="${kind}">
        <span class="p-attachment-tile-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false">${icons[kind]}</svg></span>
        <span class="p-attachment-tile-label">${label}</span>
      </button>`).join('')}
      <input type="file" data-media-picker="image" accept="image/png,image/jpeg,image/webp" aria-label="选择照片" hidden>
      <input type="file" data-media-picker="account" accept="image/png,image/jpeg,image/webp" aria-label="选择账号图片" hidden>
      <input type="file" data-media-picker="file" accept=".txt,.md,.csv,.tsv,.json,.log,.pdf,.docx" aria-label="选择文件" hidden>`);

    const handles = Object.fromEntries(Array.from(host.querySelectorAll('[data-media-action]'), button =>
      [button.dataset.mediaAction, button]));
    let active;
    let pressed;

    function setVoiceMode(enabled) {
      if (input.hidden === enabled) return;
      input.hidden = enabled;
      hold.hidden = !enabled;
      voiceModeButton.setAttribute('aria-pressed', String(enabled));
      voiceModeButton.setAttribute('aria-label', enabled ? '切换到文字输入' : '切换到语音输入');
      onVoiceMode?.(enabled);
    }

    function syncControls() {
      for (const kind of Object.keys(handles)) {
        const selected = active?.kind === kind;
        const button = handles[kind];
        button.querySelector('.p-attachment-tile-label').textContent = selected ? actions[kind] : labels[kind];
        button.disabled = Boolean(active) && (!selected || active.finishing);
      }
      const voice = active?.kind === 'voice' ? active : null;
      hold.disabled = Boolean(active && !voice) || Boolean(voice?.finishing);
      hold.dataset.recording = String(Boolean(voice && !voice.ended && !voice.finishing));
      hold.textContent = !voice ? '按住说话' : voice.finishing ? '正在转写…' :
        voice.clickToStop ? '点击转写' : voice.ended ? '松开填入草稿' : '松开转为文字';
      onAttachmentBusy?.(Boolean(active && !voice));
    }

    function clearActive() {
      const last = active;
      active = null;
      pressed = null;
      last?.abort?.();
      syncControls();
    }

    function reset() {
      clearActive();
      setVoiceMode(false);
    }

    function addToDraft(text, kind) {
      if (!text?.trim()) {
        status('未识别到文字。', true);
      } else if (!insertText(text.trim(), { kind })) {
        status(input.disabled ? '请等当前回复结束后重新识别。' : '当前草稿放不下全部文字，请拆分内容或清空部分草稿后重试。', true);
      } else {
        status('识别的文字已填入草稿，可修改后发送。');
        return true;
      }
      return false;
    }

    function completeVoice(current) {
      active = null;
      pressed = null;
      syncControls();
      if (addToDraft(current.transcript, 'voice')) {
        setVoiceMode(false);
        voiceModeButton.focus({ preventScroll: true });
      }
    }

    function startVoice(clickToStop = false) {
      if (active || input.disabled) return false;
      const Speech = root.SpeechRecognition || root.webkitSpeechRecognition;
      if (!Speech) {
        status('当前浏览器不支持网页语音识别，可使用系统键盘的听写功能。', true);
        return false;
      }
      const recognition = new Speech();
      const current = { kind: 'voice', abort: () => recognition.abort(), stop: () => recognition.stop(), transcript: '', clickToStop };
      active = current;
      syncControls();
      recognition.lang = 'zh-CN';
      recognition.interimResults = false;
      recognition.continuous = true;
      recognition.onstart = () => {
        if (active === current) current.started = true;
      };
      recognition.onresult = event => {
        if (active !== current) return;
        current.transcript = Array.from(event.results).filter(result => result.isFinal)
          .map(result => result[0].transcript).join('');
      };
      recognition.onend = () => {
        if (active !== current) return;
        current.ended = true;
        if (!pressed || current.finishing) completeVoice(current);
        else syncControls();
      };
      recognition.onerror = event => {
        if (active !== current) return;
        active = null;
        pressed = null;
        syncControls();
        const errors = {
          'not-allowed': '未获得麦克风权限，请检查浏览器设置。',
          'service-not-allowed': '当前浏览器的语音识别服务不可用。',
          'no-speech': '没有听到可识别的语音，请再试一次。',
          'audio-capture': '未找到可用麦克风。',
          network: '浏览器语音服务连接失败，可改用系统键盘听写。'
        };
        status(errors[event.error] || '语音识别未完成，请重试。', true);
      };
      try {
        status('正在准备语音输入，浏览器可能会使用联网识别服务。');
        recognition.start();
        return true;
      } catch (_) {
        active = null;
        syncControls();
        status('无法启动语音识别，请检查麦克风权限或使用系统键盘听写。', true);
        return false;
      }
    }

    function releaseVoice() {
      const current = active;
      pressed = null;
      if (current?.kind !== 'voice' || current.finishing) return;
      if (current.ended) {
        completeVoice(current);
        return;
      }
      if (!current.started) {
        clearActive();
        status('麦克风还未就绪。授权后，请再次按住说话。', true);
        return;
      }
      current.finishing = true;
      syncControls();
      status('正在完成语音转写…');
      try {
        current.stop();
      } catch (_) {
        clearActive();
        status('无法完成语音转写，请重试。', true);
      }
    }

    function cancelVoice() {
      if (active?.kind !== 'voice') return;
      clearActive();
      status('语音输入已取消。');
    }

    voiceModeButton.addEventListener('click', () => {
      if (input.disabled) return;
      if (input.hidden) {
        cancelVoice();
        setVoiceMode(false);
        input.focus({ preventScroll: true });
      } else {
        setVoiceMode(true);
        hold.focus({ preventScroll: true });
      }
    });

    hold.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary || pressed) return;
      event.preventDefault();
      pressed = { pointer: event.pointerId };
      if (!startVoice()) {
        pressed = null;
        return;
      }
      if (event.isTrusted) hold.setPointerCapture(event.pointerId);
    });
    hold.addEventListener('pointerup', event => {
      if (pressed?.pointer === event.pointerId) releaseVoice();
    });
    for (const name of ['pointercancel', 'lostpointercapture']) {
      hold.addEventListener(name, event => {
        if (pressed?.pointer === event.pointerId) cancelVoice();
      });
    }
    hold.addEventListener('contextmenu', event => event.preventDefault());
    hold.addEventListener('keydown', event => {
      if (event.key === 'Escape' && active?.kind === 'voice') {
        event.preventDefault();
        cancelVoice();
      }
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      if (event.repeat || pressed) return;
      pressed = { key: event.key };
      if (!startVoice()) pressed = null;
    });
    hold.addEventListener('keyup', event => {
      if (event.key === ' ' || event.key === 'Enter') event.preventDefault();
      if (pressed?.key === event.key) releaseVoice();
    });
    hold.addEventListener('blur', () => {
      if (pressed?.key) cancelVoice();
    });
    hold.addEventListener('click', event => {
      if (event.detail !== 0 || pressed) return;
      if (active?.kind === 'voice') releaseVoice();
      else startVoice(true);
    });
    root.document.addEventListener('visibilitychange', () => {
      if (root.document.hidden) cancelVoice();
    });

    for (const kind of Object.keys(handles)) {
      const picker = host.querySelector(`[data-media-picker="${kind}"]`);
      handles[kind].addEventListener('click', () => {
        if (active?.kind === kind) {
          reset();
          status('已取消文字识别。');
        } else if (!active && !input.disabled) {
          picker.value = '';
          picker.click();
        }
      });
      picker.addEventListener('change', async () => {
        const file = picker.files?.[0];
        picker.value = '';
        if (!file || active || input.disabled) return;
        const isImage = kind !== 'file';
        const controller = new AbortController();
        const current = { kind, abort: () => controller.abort() };
        active = current;
        syncControls();
        status(isImage ? '正在准备本机图片识别…' : '正在本机提取文件文字…');
        try {
          checkAbort(controller.signal);
          const extracted = isImage ? (await root.ImageTextRecognizer.recognize(file, {
            signal: controller.signal,
            onProgress: ({ phase, progress }) => {
              if (active !== current) return;
              if (phase === 'loading') status('正在加载图片识别资源…');
              if (phase === 'recognizing') status(`本机识图 ${Math.round(progress * 100)}%`);
            }
          })).text : await readDocument(file, controller.signal);
          if (active !== current) return;
          const account = isImage ? root.PlannerAssistant.parseAccountImage(extracted || '') : null;
          if (kind === 'account' || (account?.user && account.pass)) {
            if (!reviewAccount(account)) status('请返回对话页后重新选择账号图片。', true);
            return;
          }
          const text = checkLength((extracted || '').trim());
          if (!isImage && !text) {
            status('文件里没有可识别的文字。', true);
            return;
          }
          const thumbnail = isImage ? await readThumbnail(file, controller.signal) : '';
          if (active !== current) return;
          const name = file.name.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, 160) || (isImage ? '照片' : '文件');
          const attachment = isImage ? { kind: 'image', name, text, thumbnail } : { kind: 'file', name, text };
          if (!addAttachment(attachment)) {
            status(input.disabled ? '请等当前回复结束后再添加附件。' : '附件已满，请移除一项后再添加。', true);
          } else {
            status(isImage && !text ? '已添加照片，未识别到文字，可另写说明。' : '已添加附件，可预览后发送。');
          }
        } catch (error) {
          if (active === current) {
            status(kind === 'account' ? '账号图片识别未完成。请选择 15MB 以内的清晰 PNG、JPG 或 WEBP 图片后重试。'
              : error.message || '文字识别未完成，请重试。', true);
          }
        } finally {
          if (active === current) {
            active = null;
            syncControls();
          }
        }
      });
    }

    return { reset, cancelVoice };
  }

  const api = { init, readDocument };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatMediaInput = api;
})(typeof window === 'object' ? window : globalThis);
