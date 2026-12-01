(function (root) {
  'use strict';

  const labels = { expense: '支出', income: '收入', refund: '退款', transfer: '转账' };
  const ledger = typeof module === 'object' && module.exports
    ? require('./Applexddd_账单数据_20261201_v1.0.js') : root.Ledger;
  const columns = {
    date: ['交易时间', '交易创建时间', '交易日期', '记账日期', '日期', '时间', 'date'],
    type: ['收/支', '收支', '收支类型', '类型', 'type'],
    amount: ['金额', '金额(元)', '交易金额', '交易金额(元)', 'amount'],
    currency: ['币种', '货币', '交易币种', 'currency'],
    category: ['分类', '交易分类', '类别', 'category'],
    note: ['备注', '说明', 'note'],
    account: ['账户', '账户名称', '付款账户', '转出账户', 'account'],
    toAccount: ['转入账户', '到账账户', 'toaccount'],
    counterpart: ['交易对方'], product: ['商品说明', '商品名称', '商品'],
    action: ['交易类型'], status: ['交易状态', '当前状态', '账单状态'],
    serial: ['交易订单号', '交易单号', '交易号'], refundSerial: ['退款单号', '退款订单号'],
    tags: ['标签', 'tags'], record: ['账单编号']
  };
  const runtime = root.document && new URL('Applexddd_文档识别运行库_20261130_v1.0/fflate.mjs', document.currentScript.src).href;
  const maxFile = 10 * 1024 * 1024;
  const maxRows = 10000;

  function readDelimited(text) {
    const delimiter = text.split(/\r\n|\n|\r/, 80).some(line => {
      if (!line.includes('\t')) return false;
      const cells = line.split('\t').map(cell => cell.normalize('NFKC').trim().replace(/^"|"$/g, '').toLowerCase());
      return [columns.date, columns.type, columns.amount].every(aliases => aliases.some(alias => cells.includes(alias)));
    }) ? '\t' : ',';
    const rows = [];
    let values = [], value = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (char === '"') {
        if (quoted && text[i + 1] === '"') {
          value += char;
          i++;
        } else if (quoted || !value) quoted = !quoted;
        else value += char;
      } else if (quoted) value += char;
      else if (char === delimiter) {
        values.push(value);
        value = '';
      } else if (char === '\n' || char === '\r') {
        if (char === '\r' && text[i + 1] === '\n') i++;
        values.push(value);
        rows.push(values);
        values = [];
        value = '';
      } else value += char;
    }
    if (quoted) throw new Error('文件里有未闭合的引号，请重新导出账单。');
    if (value || values.length) rows.push(values.concat(value));
    return rows;
  }

  function dateKey(value, uses1904, serialDate) {
    if (serialDate && /^\d{1,6}(?:\.\d+)?$/.test(value)) {
      const base = Date.UTC(uses1904 ? 1904 : 1899, uses1904 ? 0 : 11, uses1904 ? 1 : 30);
      const date = new Date(base + 86400000 * Math.floor(Number(value)));
      return date.toISOString().slice(0, 10);
    }
    const match = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})(?:日)?(?:[\sT]|$)/.exec(value);
    if (!match) return '';
    const [, year, month, day] = match;
    if (year === '0000') return '';
    const key = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    const date = new Date(key + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key ? key : '';
  }

  function fingerprint(values) {
    let hash = 14695981039346656037n;
    for (const character of JSON.stringify(values)) {
      hash = BigInt.asUintN(64, (hash ^ BigInt(character.codePointAt(0))) * 1099511628211n);
    }
    return hash.toString(16);
  }

  function parse(input, options = {}) {
    const table = Array.isArray(input) ? input : readDelimited(input.replace(/^\uFEFF/, ''));
    let indexes;
    let header;
    const first = table.findIndex(row => {
      header = row.map(value => String(value ?? '').normalize('NFKC').trim().toLowerCase());
      indexes = Object.fromEntries(Object.entries(columns).map(([name, aliases]) => [name,
        aliases.map(alias => header.indexOf(alias)).find(index => index >= 0) ?? -1]));
      return indexes.date !== -1 && indexes.type !== -1 && indexes.amount !== -1;
    });
    if (first < 0) throw new Error('没有找到日期、类型和金额列。请选择微信、支付宝账单或使用通用账单表头。');
    if (table.length - first - 1 > maxRows) throw new Error('每次最多导入 10,000 行，请分批导入。');
    const platform = header.includes('交易订单号') || header.includes('交易号') ? 'alipay' : header.includes('交易单号') ? 'wechat' : '';
    const occurrence = new Map();
    const seen = new Set();
    const rows = [];
    let skipped = 0;
    for (let i = first + 1; i < table.length; i++) {
      const source = table[i];
      if (!source.some(value => String(value ?? '').trim())) continue;
      const value = name => String(source[indexes[name]] ?? '').trim();
      const rawDate = value('date');
      const date = dateKey(rawDate, options.uses1904, options.serialDates);
      const amount = ledger.parseAmount(value('amount')) ?? 0;
      const currency = value('currency').normalize('NFKC').toUpperCase();
      const status = value('status');
      const rawType = value('type').toLowerCase();
      const isRefund = /退款/.test(value('action')) || ['退款', 'refund'].includes(rawType) ||
        (['不计收支', '不计入收支', '', '/'].includes(rawType) && /^退款成功$/.test(status));
      const type = isRefund ? 'refund' :
        Object.keys(labels).find(key => labels[key] === rawType || key === rawType);
      const unsupportedCurrency = currency && !['CNY', 'RMB', '人民币', '元', '¥'].includes(currency);
      const inconsistentAmount = amount < 0 && (type === 'income' || type === 'refund');
      if (!date || !amount || !type || unsupportedCurrency || inconsistentAmount ||
          /失败|关闭|待[^，,。]*(?:付款|支付|收款|确认)|未(?:付款|支付|收款|成功)|取消|撤销|撤回|处理中|进行中/.test(status)) {
        skipped++;
        continue;
      }
      const amountCents = Math.abs(amount);
      const refundSerial = value('refundSerial').replace(/^['\t]+/, '');
      const hasRefundSerial = isRefund && refundSerial && refundSerial !== '/';
      const serial = (hasRefundSerial ? refundSerial : value('serial')).replace(/^['\t]+/, '');
      let sourceId;
      if (platform && serial && serial !== '/') {
        sourceId = `${platform}:${serial.slice(0, 180)}${isRefund ? ':refund' : ''}`;
        if (isRefund && !hasRefundSerial) {
          const clock = /(?:T|\s)(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(rawDate);
          const seconds = clock ? 3600 * Number(clock[1]) + 60 * Number(clock[2]) + Number(clock[3] || 0) :
            options.serialDates && /^\d+\.\d+$/.test(rawDate) ? Math.round(Number('0.' + rawDate.split('.')[1]) * 86400) : 0;
          sourceId += ':' + fingerprint([date, seconds, amountCents]);
        }
      } else {
        const key = fingerprint(source.map(cell => String(cell ?? '').replace(/\r\n/g, '\n').trim()));
        const count = (occurrence.get(key) || 0) + 1;
        occurrence.set(key, count);
        sourceId = `file:${key}-${count}`;
      }
      if (seen.has(sourceId)) {
        skipped++;
        continue;
      }
      seen.add(sourceId);
      const note = [...new Set(['counterpart', 'product', 'note'].map(value).filter(text => text && text !== '/'))].join(' · ');
      rows.push({ date, type, amountCents, sourceId, category: value('category'), account: value('account'),
        toAccount: value('toAccount'), record: value('record'), note: note.slice(0, 2000),
        tags: [...new Set(value('tags').split(/[、;；]/).map(tag => tag.trim().slice(0, 40)).filter(Boolean))].slice(0, 20) });
    }
    return { rows, skipped };
  }

  function csv(rows) {
    return '\uFEFF' + rows.map(row => row.map(value => {
      if (typeof value === 'number') return value.toFixed(2);
      if (Number.isSafeInteger(value?.amountCents)) return decimal(value.amountCents);
      const text = String(value);
      const safe = /^[\s\uFEFF]*[=+@-]|^[\r\n\t]/.test(text) ? "'" + text : text;
      return '"' + safe.replace(/"/g, '""') + '"';
    }).join(',')).join('\r\n');
  }

  function decimal(cents) {
    const digits = String(cents).padStart(3, '0');
    return digits.slice(0, -2) + '.' + digits.slice(-2);
  }

  const mainNs = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const relNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pkgNs = 'http://schemas.openxmlformats.org/package/2006/relationships';

  async function openXlsx(bytes) {
    const { unzipSync, strFromU8 } = await import(runtime);
    let expanded = 0;
    const members = unzipSync(bytes, { filter: part => {
      if (!/^xl\/[\w/.-]+\.(?:xml|rels)$/.test(part.name)) return false;
      expanded += part.originalSize;
      if (expanded > 24 * 1024 * 1024) throw new Error('Excel 解压后的工作表过大，请拆成多个文件。');
      return true;
    } });
    const doc = key => {
      if (!members[key]) throw new Error('Excel 文件缺少工作表数据。');
      const xml = strFromU8(members[key]);
      if (/<!\s*(?:DOCTYPE|ENTITY)/i.test(xml)) throw new Error('Excel 文件包含不支持的 XML 声明。');
      const parsed = new DOMParser().parseFromString(xml, 'application/xml');
      if (parsed.querySelector('parsererror')) throw new Error('Excel 文件的工作表数据损坏。');
      return parsed;
    };
    const workbook = doc('xl/workbook.xml');
    const sheetId = workbook.getElementsByTagNameNS(mainNs, 'sheet')[0]?.getAttributeNS(relNs, 'id');
    const relation = [...doc('xl/_rels/workbook.xml.rels').getElementsByTagNameNS(pkgNs, 'Relationship')]
      .find(item => item.getAttribute('Id') === sheetId);
    const target = relation?.getAttribute('Target');
    if (!target || !/^\/?(?:xl\/)?worksheets\/[\w.-]+\.xml$/.test(target)) throw new Error('无法读取 Excel 第一张工作表。');
    const shared = members['xl/sharedStrings.xml']
      ? [...doc('xl/sharedStrings.xml').getElementsByTagNameNS(mainNs, 'si')].map(cell => cell.textContent) : [];
    const sheet = doc(target.startsWith('/') ? target.slice(1) : target.startsWith('xl/') ? target : 'xl/' + target);
    const rows = Array.from(sheet.getElementsByTagNameNS(mainNs, 'row'), row => {
      const cells = [];
      for (const cell of row.getElementsByTagNameNS(mainNs, 'c')) {
        const letters = /^[A-Z]{1,3}/.exec(cell.getAttribute('r') || '')?.[0];
        const index = letters ? [...letters].reduce((acc, letter) => acc * 26 + letter.charCodeAt(0) - 64, 0) - 1 : cells.length;
        if (index >= 256) continue;
        const type = cell.getAttribute('t');
        const value = cell.getElementsByTagNameNS(mainNs, 'v')[0]?.textContent || '';
        cells[index] = type === 's' ? shared[Number(value)] || '' : type === 'inlineStr'
          ? cell.getElementsByTagNameNS(mainNs, 'is')[0]?.textContent || '' : value;
      }
      return Array.from(cells, value => value ?? '');
    });
    const uses1904 = /^(?:1|true)$/.test(workbook.getElementsByTagNameNS(mainNs, 'workbookPr')[0]?.getAttribute('date1904') || '');
    return parse(rows, { serialDates: true, uses1904 });
  }

  async function xlsx(rows) {
    const { zipSync, strToU8 } = await import(runtime);
    const escape = text => String(text).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const sheet = rows.map((row, index) => `<row r="${index + 1}">${row.map((value, col) => {
      const ref = String.fromCharCode(65 + col) + (index + 1);
      if (Number.isSafeInteger(value?.amountCents) && value.amountCents <= 999999999999999) {
        return `<c r="${ref}"><v>${decimal(value.amountCents)}</v></c>`;
      }
      const text = Number.isSafeInteger(value?.amountCents) ? decimal(value.amountCents) : value;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escape(text)}</t></is></c>`;
    }).join('')}</row>`).join('');
    const parts = {
      '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      '_rels/.rels': `<Relationships xmlns="${pkgNs}"><Relationship Id="rId1" Type="${relNs}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      'xl/workbook.xml': `<workbook xmlns="${mainNs}" xmlns:r="${relNs}"><sheets><sheet name="账单" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${pkgNs}"><Relationship Id="rId1" Type="${relNs}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
      'xl/worksheets/sheet1.xml': `<worksheet xmlns="${mainNs}"><sheetData>${sheet}</sheetData></worksheet>`
    };
    return zipSync(Object.fromEntries(Object.entries(parts).map(([key, value]) => [key, strToU8('<?xml version="1.0" encoding="UTF-8"?>' + value)])));
  }

  async function read(file) {
    if (file.size > maxFile) throw new Error('账单文件最大 10 MB，请分批导入。');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (/\.xlsx$/i.test(file.name)) return openXlsx(bytes);
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch (error) { text = new TextDecoder('gb18030', { fatal: true }).decode(bytes); }
    return parse(text);
  }

  function planImport(state, bookId, accountId, rows) {
    const accounts = state.accounts.filter(item => item.bookId === bookId);
    if (!accounts.some(item => item.id === accountId && !item.archived)) throw new Error('请选择一个仍可使用的入账账户。');
    const existing = state.entries.filter(item => item.bookId === bookId);
    const seen = new Set(state.entries.filter(item => item.source === 'import' && item.sourceId).map(item => item.sourceId));
    const ids = new Set(existing.map(item => item.id));
    const entries = [];
    let duplicates = 0;
    let invalid = 0;
    for (const row of rows) {
      if (seen.has(row.sourceId) || ids.has(row.record)) {
        duplicates++;
        continue;
      }
      const named = accounts.find(item => item.name === row.account);
      const from = named?.id || accountId;
      const to = row.type === 'transfer' ? accounts.find(item => !item.archived && item.name === row.toAccount)?.id : '';
      if (named?.archived || (row.type === 'transfer' && (!to || to === from))) {
        invalid++;
        continue;
      }
      const categoryType = row.type === 'refund' ? 'expense' : row.type;
      const categoryId = state.categories.find(item => item.name === row.category && item.type === categoryType)?.id || '';
      entries.push({ bookId, type: row.type, date: row.date, amountCents: row.amountCents, accountId: from,
        toAccountId: to || '', categoryId, note: row.note, tags: row.tags, source: 'import', sourceId: row.sourceId });
      seen.add(row.sourceId);
    }
    return { entries, duplicates, invalid };
  }

  function tableFor(state, bookId, from, to) {
    const accounts = new Map(state.accounts.map(item => [item.id, item.name]));
    const categories = new Map(state.categories.map(item => [item.id, item.name]));
    const headers = ['日期', '类型', '金额', '分类', '账户', '转入账户', '备注', '标签', '账单编号'];
    const rows = state.entries.filter(item => item.bookId === bookId && (!from || item.date >= from) && (!to || item.date <= to))
      .sort((a, b) => a.date.localeCompare(b.date)).map(item => [item.date, labels[item.type], { amountCents: item.amountCents },
        categories.get(item.categoryId) || '', accounts.get(item.accountId) || '', accounts.get(item.toAccountId) || '', item.note, item.tags.join('、'), item.id]);
    return [headers, ...rows];
  }

  function init() {
    const dialog = document.createElement('dialog');
    dialog.className = 'life-dialog ledger-file-dialog';
    dialog.setAttribute('aria-labelledby', 'ledger-file-title');
    dialog.innerHTML = `<form class="life-form life-dialog-body" method="dialog">
      <header class="life-dialog-header"><h2 id="ledger-file-title" class="section-title"></h2></header>
      <div data-file-import class="life-form" hidden>
        <label>选择账单文件<input type="file" accept=".csv,.tsv,.xlsx" aria-describedby="ledger-file-help"></label>
        <p id="ledger-file-help" class="life-hint">支持微信、支付宝及通用账单。通用表需有日期、类型和金额三列。</p>
        <label>默认入账账户<select data-file-account></select></label>
        <ul data-file-preview class="item-list"></ul>
      </div>
      <div data-file-export class="life-form" hidden>
        <label>开始日期<input type="date" name="from"></label>
        <label>结束日期<input type="date" name="to"></label>
        <label>文件格式<select name="format"><option value="xlsx">Excel (.xlsx)</option><option value="csv">CSV (.csv)</option></select></label>
      </div>
      <p class="life-feedback" role="status" aria-live="polite"></p>
      <div class="capture-actions"><button type="button" class="btn" data-file-close>关闭</button><button type="submit" class="btn primary" data-file-submit></button></div>
    </form>`;
    document.body.append(dialog);
    const form = dialog.querySelector('form');
    const title = dialog.querySelector('h2');
    const importPanel = dialog.querySelector('[data-file-import]');
    const exportPanel = dialog.querySelector('[data-file-export]');
    const input = dialog.querySelector('input[type="file"]');
    const account = dialog.querySelector('[data-file-account]');
    const preview = dialog.querySelector('[data-file-preview]');
    const status = dialog.querySelector('[role="status"]');
    const submit = dialog.querySelector('[data-file-submit]');
    let mode, bookId, parsed, serial = 0, opener;
    const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });

    function showPreview() {
      preview.replaceChildren();
      submit.disabled = true;
      if (!parsed) return;
      const state = root.Ledger.read();
      const plan = planImport(state, bookId, account.value, parsed.rows);
      for (const item of plan.entries.slice(0, 12)) {
        const li = document.createElement('li');
        const amount = state.settings.hideAmounts ? '••••' : money.format(item.amountCents / 100);
        li.textContent = `${item.date}　${labels[item.type]}　${amount}${item.note ? '　' + item.note : ''}`;
        preview.append(li);
      }
      submit.disabled = !plan.entries.length;
      status.textContent = `可导入 ${plan.entries.length} 笔${plan.entries.length > 12 ? '（预览前 12 笔）' : ''}，重复 ${plan.duplicates} 笔，跳过 ${parsed.skipped + plan.invalid} 行。` +
        (plan.invalid ? '部分流水的账户已归档，或缺少有效的转账账户。' : '');
    }

    document.addEventListener('click', event => {
      const button = event.target.closest('#ledger-tool [data-ledger-file]');
      if (!button || root.LedgerUI?.isLocked()) return;
      const state = root.Ledger.read();
      opener = button;
      mode = button.dataset.ledgerFile;
      bookId = state.settings.activeBookId;
      form.reset();
      status.textContent = '';
      parsed = null;
      preview.replaceChildren();
      const isImport = mode === 'import';
      importPanel.hidden = !isImport;
      exportPanel.hidden = isImport;
      account.replaceChildren(...state.accounts.filter(item => item.bookId === bookId && !item.archived)
        .map(item => new Option(item.name, item.id)));
      const book = state.books.find(item => item.id === bookId);
      title.textContent = `${isImport ? '导入' : '导出'}账单 · ${book.name}`;
      submit.textContent = isImport ? '确认导入' : '下载';
      submit.disabled = isImport;
      dialog.showModal();
    });

    dialog.querySelector('[data-file-close]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      serial++;
      parsed = null;
      opener?.focus();
    });
    account.addEventListener('change', () => {
      try { showPreview(); }
      catch (error) { status.textContent = error.message; }
    });
    input.addEventListener('change', async () => {
      const ticket = ++serial;
      parsed = null;
      showPreview();
      const file = input.files[0];
      if (!file) return;
      status.textContent = '正在读取账单…';
      try {
        const result = await read(file);
        if (ticket !== serial) return;
        parsed = result;
        showPreview();
      } catch (error) {
        if (ticket === serial) status.textContent = error.message || '无法读取该文件。';
      }
    });

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled || root.LedgerUI?.isLocked()) return;
      submit.disabled = true;
      const ticket = serial;
      try {
        if (mode === 'import') {
          if (!parsed) return;
          let count = 0;
          root.Ledger.update(state => {
            const plan = planImport(state, bookId, account.value, parsed.rows);
            for (const item of plan.entries) root.Ledger.put(state, 'entries', item);
            count = plan.entries.length;
          });
          parsed = null;
          input.value = '';
          preview.replaceChildren();
          status.textContent = count ? `已导入 ${count} 笔账单。` : '这些账单已经存在。';
          return;
        }
        const { from, to, format } = Object.fromEntries(new FormData(form));
        if (from && to && from > to) throw new Error('结束日期需要晚于或等于开始日期。');
        const rows = tableFor(root.Ledger.read(), bookId, from, to);
        if (rows.length < 2) throw new Error('选定日期范围内没有可导出的流水。');
        const data = format === 'xlsx' ? await xlsx(rows) : csv(rows);
        if (ticket !== serial || root.LedgerUI?.isLocked()) return;
        const type = format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv;charset=utf-8';
        const url = URL.createObjectURL(new Blob([data], { type }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `Applexddd_账单_${root.Ledger.today().replace(/-/g, '')}_v1.0.${format}`;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        status.textContent = `已生成 ${rows.length - 1} 笔流水的文件。`;
      } catch (error) {
        if (ticket === serial) status.textContent = error.message || '操作未完成，请重试。';
      } finally {
        if (ticket === serial) submit.disabled = mode === 'import' && !parsed;
      }
    });
  }

  if (typeof module === 'object' && module.exports) module.exports = { parse, csv };
  else init();
})(typeof window === 'object' ? window : globalThis);
