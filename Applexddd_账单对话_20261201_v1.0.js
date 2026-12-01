(function (root) {
  'use strict';

  const labels = { expense: '支出', income: '收入', transfer: '转账', refund: '退款' };
  const domain = /账单|账本|收支|开销|花销|支出|收入|账期|退款|消费|(?:花|赚|收)(?:了)?多少/;
  const inquiry = /[?？]|(?:吗|么|呢)$|多少|几笔|明细|统计|汇总|看一下|查看|查询|查一下|有哪些|怎么样/;
  const prospective = /预计|预算|报价|标价|原价|定价|待付|应付|打算|准备|想要|想买|计划|如果|可能|也许|要花|要付|要\s*[¥\d]+\s*元|未支付|没(?:有)?(?:付款|付|支付|花|买)|尚未|能不能|要不要|值不值/;
  const approximate = /大概|大约|左右|上下|约\s*[¥\d一二三四五六七八九十]|还是|或者/;
  const nonActual = /^(?:别|不用|不要|先别|不必|没|还没)|(?:有人说|他说|她说|对我说|听说|假设|比如|例如|举例|已取消|已经取消|交易取消|取消了|售价|卖价|卖\s*[¥\d一二三四五六七八九十]|定价|标价)|[「」“”"']/;
  const thirdParty = /^(?:(?:今天|昨天|前天|刚才)\s*)?(?:他们|她们|他|她|朋友|同事|客户|店员|商家)(?!家|人)/;
  const outgoingRefund = /(?:我(?:已|刚|刚刚)?|^)(?:退款|退还|退回|退)\s*(?:款)?给|给.{1,14}(?:退还|退款|退了)/;
  const datePattern = /[12]\d{3}\s*(?:[-/.]\s*\d{1,2}\s*[-/.]\s*\d{1,2}|年\s*\d{1,2}\s*月\s*\d{1,2}[日号]?)|(?:[上下这](?:个)?月|本月)\s*\d{1,2}\s*[日号]|\d{1,2}\s*月\s*\d{1,2}[日号]?|(?:前|去|今|明)年(?:(?:的)?(?:今天|今日))?|大前天|前天|昨天|昨日|昨晚|昨早|今天|今日|刚才|今早|今晚|明天|后天|前几天|(?:\d{1,2}|[一二两三四五六七八九十几多]+)天(?:之|以)?前|前(?:\d{1,2}|[一二两三四五六七八九十]+)天|上个月|上月|(?:[上本这下](?:个)?)?(?:周|星期)[一二三四五六日天]|\d{1,2}\s*(?:日|号)/g;
  const digitChars = '0-9零〇一二两三四五六七八九';
  const numberChars = `${digitChars}十百千万亿拾佰仟兆.点`;
  const numeral = `[+-]?(?:[0-9]{1,3}(?:,[0-9]{3})+(?:\\.[0-9]+)?|[${numberChars}]+(?:[ \\t]+[${numberChars}]+)*)`;
  const yuanUnit = '(?:元|块钱?|圆)';
  const prefix = '(?:¥|人民币)\\s*';
  const minorNumber = `[${digitChars}十百.点]+`;
  const minorUnits = `(?:\\s*${minorNumber}\\s*[角毛分])*(?:\\s*${minorNumber}(?=$|[\\s,;。]))?`;
  const yuanAmount = `${numeral}\\s*${yuanUnit}${minorUnits}`;
  const markedAmount = new RegExp(`(?:${prefix}(?:${yuanAmount}|${numeral})|${yuanAmount})`, 'g');
  const standaloneAmount = new RegExp(`^(?:金额(?:是|为)?\\s*[:：]?\\s*)?((?:${prefix})?(?:${yuanAmount}|${numeral}))$`);
  const moneyAfterVerb = new RegExp(`(?:花了|用了|付了|扣了|支出(?:了)?|消费(?:了)?|收入(?:了)?|入账(?:了)?|转了|收到|到账|金额(?:是|为)?|(?:发了|拿到)工资|工资到账|退款(?:了|到账)?)\\s*[:：]?\\s*((?:${prefix})?(?:${yuanAmount}|${numeral}))(?=\\s*$|\\s*(?![${numberChars}角毛分时年月日号个份件张杯公里])[^\\s,])`);
  const bareTail = new RegExp(`(?:^|[^${numberChars},:])(${numeral})$`);
  const amountParts = new RegExp(`^(?:${prefix})?(${numeral})(?:\\s*${yuanUnit}(.*))?$`);
  const minorPattern = new RegExp(`(${minorNumber})\\s*([毛角分])`, 'g');
  const foreign = /美元|美金|美刀|港币|港元|欧元|日元|英镑|台币|韩元|澳元|加元|新加坡元|(?<![a-z])(?:USD|HKD|EUR|JPY|GBP|AUD|CAD|SGD|TWD|KRW)(?![a-z])|[$€£₩₹₽]/i;
  const currencyPrompt = '这个账本使用人民币。请告诉我实际入账的人民币金额。';
  const sharedPayment = /\bAA\b|人均|各(?:自)?(?:花|付|支出|支付|收入|为|是|\s*[¥\d])|(?:我|本人|个人)(?:只|仅)(?:花|付|支付|承担|出了)|(?:我|本人|个人)(?:的)?份额|(?:一共|总共|合计).{1,20}(?:我(?:付|花)|本人|个人)/i;
  const spending = /餐饮|午饭|午餐|晚饭|晚餐|早餐|早饭|吃饭|饭钱|外卖|咖啡|奶茶|零食|买菜|买了|打车|公交|地铁|停车|高铁|交通|充值|购物|打赏|电影|房租|电费|水费|学费|物业费|医药|药费|门诊|挂号|加油|车费|花费|支出|消费|付款|支付/;
  const completedExpense = /花了|付了|扣了|买了|花掉|实付|已付款|付款成功|支付了|消费了|支出了|扣款成功/;
  const income = /收到|赚了|进账|到账|已收款|入账|发了工资|发了奖金|发薪|实收|收入/;
  const incomeLabel = /工资|奖金|红包|分红|报销到账|收款/;
  const refunds = /退款|退回|退还|退货款/;
  const transfer = /(?:从.+)?转(?:账)?(?:到|入|进|至)|转存|账户间转账|^转账/;
  const accountNames = /现金|微信(?:支付)?|支付宝|余额宝|银行卡|信用卡|借记卡|储蓄卡|花呗|京东白条|数字人民币|云闪付|(?:招商|工商|建设|农业|中国|交通|邮储|浦发|中信|兴业|民生|光大|广发|平安)银行/g;
  const cancel = /^(?:取消(?:记账|记录|保存|撤销)?|算了|不用记了|不记了|不撤销|不要保存)$/;
  const confirm = /^(?:确认|确定|是的|可以|就这样|保存|(?:确认|继续)(?:记账|保存|入账)|再记(?:一|1)笔|这(?:是|算)另一笔|重复记账)$/;
  const confirmUndo = /^(?:确认|确定)撤销$/;
  const categoryHints = {
    餐饮: /午饭|午餐|晚饭|晚餐|早餐|早饭|吃饭|饭钱|外卖|咖啡|奶茶|零食|买菜|聚餐/,
    交通: /打车|公交|地铁|停车|高铁|加油|车费|出租车|火车/,
    购物: /买了|购物|超市|网购|淘宝|京东/, 居住: /房租|电费|水费|网费|物业费/,
    医疗: /医药|药费|门诊|挂号|医院/, 学习: /学费|书费|培训费|买书/, 娱乐: /电影|演出|游戏|打赏/
  };

  function cleanText(text) {
    return String(text || '').normalize('NFKC').trim()
      .replace(/^小\s*p[\s,，:：]*/i, '')
      .replace(/^(?:麻烦(?:你)?|请)\s*/, '').replace(/^(?:可以|能不能|能否|能)?\s*帮我\s*/, '');
  }

  function dayHints(text) {
    return [...text.matchAll(datePattern)].map(item => item[0]);
  }

  function shift(date, amount, month = false) {
    const key = new Date(`${date}T12:00:00Z`);
    if (month) key.setUTCMonth(key.getUTCMonth() + amount);
    else key.setUTCDate(key.getUTCDate() + amount);
    return key.toISOString().slice(0, 10);
  }

  function exactDay(hint, today) {
    if (!hint) return today;
    const yearDay = hint.match(/^([前去今明])年(?:的)?(?:今天|今日)$/);
    if (yearDay) return exactDay(String(Number(today.slice(0, 4)) + ({ 前: -2, 去: -1, 今: 0, 明: 1 }[yearDay[1]])) + today.slice(4), today);
    if (hint === '大前天') return shift(today, -3);
    if (/^前天$/.test(hint)) return shift(today, -2);
    if (/^昨/.test(hint)) return shift(today, -1);
    if (/^(?:今天|今日|今早|今晚|刚才)$/.test(hint)) return today;
    if (/^(?:明|后)天$/.test(hint)) return shift(today, hint === '明天' ? 1 : 2);
    const relative = hint.match(/^([上本这下])(?:个)?月\s*(\d{1,2})\s*[日号]$/);
    if (relative) {
      const base = shift(today.slice(0, 7) + '-01', ({ 上: -1, 下: 1 }[relative[1]] || 0), true);
      return exactDay(base.slice(0, 7) + '-' + relative[2], today);
    }
    const week = hint.match(/^([上本这下])(?:个)?(?:周|星期)([一二三四五六日天])$/);
    if (week) {
      const weekday = new Date(today + 'T12:00:00Z').getUTCDay() || 7;
      const target = '一二三四五六日天'.indexOf(week[2]) + 1;
      return shift(today, Math.min(target, 7) - weekday + ({ 上: -7, 下: 7 }[week[1]] || 0));
    }
    const date = hint.replace(/\s/g, '').match(/^(?:([12]\d{3})[-/.年])?(\d{1,2})[-/.月](\d{1,2})[日号]?$/);
    if (!date) return null;
    const key = `${date[1] || today.slice(0, 4)}-${date[2].padStart(2, '0')}-${date[3].padStart(2, '0')}`;
    const parsed = new Date(`${key}T12:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === key ? key : null;
  }

  function chineseAmount(value) {
    const digits = '零一二三四五六七八九';
    const powers = { 十: 10, 百: 100, 千: 1000 };
    const [whole, fraction] = value.replace(/〇/g, '零').replace(/两/g, '二').split('点');
    if (!/[十百千万亿]/.test(whole)) {
      return [...whole].map(char => digits.indexOf(char)).join('') + (fraction ? '.' + [...fraction].map(char => digits.indexOf(char)).join('') : '');
    }
    if (/[百千万亿][一二三四五六七八九]$/.test(whole)) return '';
    let number = 0;
    let section = 0;
    let total = 0;
    for (const char of whole) {
      if (digits.includes(char)) number = digits.indexOf(char);
      else if (powers[char]) {
        section += (number || 1) * powers[char];
        number = 0;
      } else if (char === '万' || char === '亿') {
        total = char === '万' ? total + (section + number) * 10000 : (total + section + number) * 100000000;
        section = 0;
        number = 0;
      }
    }
    return String(total + section + number) + (fraction ? '.' + [...fraction].map(char => digits.indexOf(char)).join('') : '');
  }

  function amountTokens(text, allowBare = false) {
    const marked = [...text.matchAll(markedAmount)].map(match => match[0].trim());
    if (marked.length) return marked;
    const fallback = text.match(moneyAfterVerb)?.[1] || (allowBare && (standaloneAmount.exec(text)?.[1] || text.match(bareTail)?.[1]));
    return fallback ? [fallback] : [];
  }

  function parseChatAmount(text, ledger) {
    const parts = amountParts.exec(text.trim());
    if (!parts) return null;
    const toDecimal = value => /^[零〇一二两三四五六七八九十百千万亿]+(?:点[零〇一二两三四五六七八九]+)?$/.test(value) ? chineseAmount(value) : value;
    const whole = parts[1];
    const cents = ledger.parseAmount(toDecimal(whole));
    let tail = parts[2]?.trim() || '';
    if (!tail) return cents;
    if (cents === null || whole.startsWith('-') || /[.点]/.test(whole)) return null;
    if (new RegExp(`^[${digitChars}]$`).test(tail)) tail += '角';
    const fractions = [...tail.matchAll(minorPattern)];
    if (!fractions.length || tail.replace(minorPattern, '').trim()) return null;
    const values = new Map();
    for (const [, digits, unit] of fractions) {
      const normalized = unit === '毛' ? '角' : unit;
      const decimal = toDecimal(digits);
      if (values.has(normalized) || !/^\d{1,2}$/.test(decimal)) return null;
      values.set(normalized, Number(decimal));
    }
    const jiao = values.get('角') || 0;
    const fen = values.get('分') || 0;
    if (jiao > 9 || (values.has('角') && fen > 9) || (fractions.length === 2 && fractions[0][2] === '分')) return null;
    return Number.isSafeInteger(cents + jiao * 10 + fen) ? cents + jiao * 10 + fen : null;
  }

  function textType(text) {
    if (refunds.test(text)) return 'refund';
    if (income.test(text) && (!transfer.test(text) || /收到.+转账/.test(text))) return 'income';
    if (transfer.test(text)) return 'transfer';
    if (completedExpense.test(text) || spending.test(text)) return 'expense';
    return incomeLabel.test(text) ? 'income' : '';
  }

  function explicitRequest(text) {
    return /^(?:记(?:个|一笔|两笔|一下|下|录)?账|(?:记|录入|添加|新增)(?:下|一下|一笔|两笔|一条)?\s*(?:账单|支出|收入|转账|退款|消费|开销)|(?:把|将).{1,40}(?:记账|记入账本|记到账本|入账)(?:吧|一下)?$|(?:把|将)?(?:这[张份个]|上面这[张份个])?(?:小票|票据|收据|付款截图|支付截图|账单).{0,10}(?:记下来|记账|入账)(?:吧|一下)?$)/.test(text);
  }

  function removePrefix(text) {
    return text.replace(/^(?:记(?:个|一笔|两笔|一下|下|录)?账|(?:记|录入|添加|新增)(?:一下|一笔|两笔|一条|下)?\s*账单|记(?:一下|一笔|两笔|下))\s*(?:一笔|两笔)?\s*[,:：，]?\s*/, '')
      .replace(/^[,:：，]+\s*/, '').replace(/^(支出|收入|退款|消费|开销)\s*[,;]\s*/, '$1 ');
  }

  function parse(text, { attachments = [], pending } = {}) {
    const raw = cleanText(text);
    const input = raw.replace(/[。.!！?？\s]+$/, '');
    const explicit = explicitRequest(input);
    if (attachments.length && explicit) {
      if (prospective.test(input) || nonActual.test(input)) return { kind: 'help', text: '这次没有记账。' };
      if (attachments.some(item => item.kind !== 'image')) return { kind: 'help', text: '请发送票据图片并说明要记账。' };
      return { kind: 'receipt', images: attachments };
    }
    if (!explicit && /^(?:加个|加一(?:个|条)|新增|添加|新建|记(?:下|个|一条)?|安排)(?:\s*一(?:个|条))?\s*(?:待办|日程|行程|生日)/.test(input)) return null;
    if (!attachments.length && pending) {
      if (cancel.test(input)) return { kind: 'cancel' };
      if (pending.undoIds && confirmUndo.test(input)) return { kind: 'confirm' };
      if (pending.undoIds && confirm.test(input)) return { kind: 'help', text: '要撤销，请回复「确认撤销」。' };
      if (!pending.undoIds && confirm.test(input)) return { kind: 'confirm' };
      if (!pending.undoIds && confirmUndo.test(input)) return { kind: 'help', text: '当前有一笔待处理的记账。回复「取消」可以放弃这次记账。' };
    }
    if (!attachments.length && /^(?:小P)?(?:账单)?(?:撤销|取消|删除)(?:刚才|上一次|刚刚|最后|上一批|上一笔|最后一笔|这笔)*\s*(?:一笔)?\s*(?:账单|记账|入账|支出|收入)?$/.test(input) && /上一|最后|刚才|刚刚|账单|记账|支出|收入/.test(input)) {
      return { kind: 'undo', acrossChats: /账单|记账/.test(input) };
    }
    if (domain.test(input) && (inquiry.test(raw) || /^我的(?:账单|账本)|^(?:查|看)(?:账单|账本)|(?:日|周|月|期)(?:账单|收支|开销|花销|收入|支出)$/.test(input)) && !explicit) {
      if (/^什么是|^如何|^为什么|^如何把|^怎么做|要不要|准备|预算|预计|报价|未来/.test(input)) return null;
      return { kind: 'query', text: input };
    }
    if (attachments.length) return null;

    const content = removePrefix(input);
    const type = textType(content);
    const alts = content.replace(datePattern, ' ');
    const marked = amountTokens(alts, /^(?:我(?:的)?\s*)?(?:午饭|午餐|晚饭|晚餐|早饭|早餐|打车|交通|外卖|买菜)/.test(alts.trim()));
    const foreignCurrency = foreign.test(content);
    const hasEvidence = Boolean(type && (marked.length || foreignCurrency && (/\d/.test(alts) || completedExpense.test(content))));
    const implicit = hasEvidence || (/^记(?:一笔|两笔|下|一下)/.test(input) && spending.test(input));
    if (explicit || implicit) {
      const isInstruction = /^(?:记|添加|新增|录入|把|将)/.test(input);
      if (nonActual.test(content) || nonActual.test(input) || prospective.test(content) ||
          (thirdParty.test(content) && !/(?:给我|转给我|退给我)/.test(content)) ||
          (inquiry.test(raw) && !(explicit && /^记账(?:[,\s]|$)/.test(input)))) return { kind: 'help', text: '这次没有记账。请在交易完成后告诉我金额和用途。' };
      if (foreignCurrency) return { kind: 'help', text: currencyPrompt };
      if (sharedPayment.test(content)) {
        return { kind: 'help', text: '请写清要入账的金额和用途。如果只记个人份额，可以写「今天咖啡花了30元」。' };
      }
      return { kind: 'add', text: content, explicit: explicit || isInstruction };
    }
    if (pending?.ask) {
      const field = pending.ask.field;
      if (field === 'amount' && foreignCurrency && /\d/.test(input)) return { kind: 'help', text: currencyPrompt };
      if ((field === 'amount' && standaloneAmount.test(input)) ||
          (field === 'date' && dayHints(input).length && /^(?:日期(?:是|为)?|交易日期|发生在|在|[12]\d{3}|\d{1,2}月|今|昨|前天|上|本|这|周|星期)/.test(input)) ||
          (field === 'type' && /^(?:是|算)?(?:支出|收入|转账|退款)$/.test(input)) ||
          ((field === 'account' || field === 'to') && input.length <= 40 && /^[\p{L}\p{N} #·()_-]+$/u.test(input) && !inquiry.test(raw) &&
            (pending.ask.names?.includes(input) || input.match(accountNames) || /^(?:使用|用|从|转到|转入|付的|账户是)|[卡行]$/.test(input)))) {
        return { kind: 'detail', text: input };
      }
    }
    if (/^(?:别|不用|不要|先别).{0,4}(?:记账|入账)|^账单$|^查账$/.test(input)) {
      return { kind: 'help', text: '可以告诉我已完成的交易，或查询本月账单。' };
    }
    return null;
  }

  function splitDrafts(text, explicit) {
    const lines = text.split(/,(?!\d{3}(?:\D|$))|[，;；。\n]+|、(?=.{1,28}(?:\d|元|块))|(?<=[元圆块])\s*(?:和|以及|另外)(?=.{1,28}(?:\d|元|块))/).map(item => item.trim())
      .filter(item => item && !/^(?:谢谢|谢谢你|辛苦了|麻烦了|记一下吧|记下来吧)$/.test(item));
    const drafts = [];
    let sharedDate = '';
    for (const line of lines) {
      const dates = dayHints(line);
      if (dates.length === 1) sharedDate = dates[0];
      const info = line.replace(datePattern, ' ').trim();
      if (!info && dates.length) continue;
      drafts.push({ type: outgoingRefund.test(info) ? '' : textType(info), raw: info, dates: dates.length ? dates : sharedDate ? [sharedDate] : [],
        amounts: amountTokens(info, explicit || spending.test(info) || incomeLabel.test(info)),
        uncertainAmount: approximate.test(info) });
    }
    return drafts.length ? drafts : [{ type: '', raw: '', dates: sharedDate ? [sharedDate] : [], amounts: [] }];
  }

  function receiptDrafts(images) {
    return images.map(item => {
      const text = item.text.normalize('NFKC');
      const rows = text.split(/\r?\n/).map(line => line.replace(/(\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu, '$1').trim());
      const priority = rows.filter(line => /^(?:实付款?|实际支付|实际付款|退款金额|支付金额|付款金额|已付金额)[额金]*\s*[:：]?(?:\s|¥|\d)/.test(line));
      const labeled = priority.length ? priority : rows.filter(line => /^(?:合计(?:金额)?|总计|订单金额|应付金额|应付)\s*[:：]?(?:\s|¥|\d)/.test(line));
      const amounts = labeled.flatMap(line => amountTokens(line.replace(/^[^¥\d]+/, ''), true));
      const dates = [...new Set(dayHints(rows.filter(line => /^(?:交易|支付|消费|付款|退款|开票)?(?:时间|日期)\s*[:：]?|^[12]\d{3}[-/.年]/.test(line)).join('\n')))];
      const type = priority.some(line => /^退款金额/.test(line)) ? 'refund' : 'expense';
      return { type, raw: '', dates, amounts: [...new Set(amounts)], receipt: true };
    });
  }

  function accountsFor(text, accounts) {
    const normalized = accounts.map(account => ({ account, name: account.name.normalize('NFKC') }));
    return normalized.filter(({ name }) => text.includes(name))
      .filter(({ name }) => !normalized.some(other => other.name.length > name.length && text.includes(other.name) && other.name.includes(name)))
      .map(({ account }) => account);
  }

  function namedAccount(text, accounts) {
    const matches = accountsFor(text, accounts);
    const named = text.match(accountNames) || [];
    const specified = /(?:账户|由|通过|用|付的)\s*[:：]?\s*([\p{L}]{2,10})(?:\s*(?:支付|付款|付|扣款|入账)|$)/u.test(text);
    return { value: matches.length === 1 && matches[0], ambiguous: matches.length > 1 || (!matches.length && (named.length > 0 || specified)) };
  }

  function categoryFor(type, text, categories) {
    const side = type === 'income' ? 'income' : 'expense';
    return type === 'transfer' ? undefined : categories.find(category => category.type === side && text.includes(category.name)) ||
      categories.find(category => category.type === side && categoryHints[category.name]?.test(text));
  }

  function resolveDraft(draft, state, book, ledger) {
    if (!draft.type) return { field: 'type', prompt: '这笔是支出、收入、转账还是退款？' };
    const today = ledger.today();
    const dates = [...new Set(draft.dates)];
    const date = dates.length <= 1 && (!draft.receipt || dates.length) ? exactDay(dates[0], draft.referenceDay) : null;
    if (!date || date > today) return { field: 'date', prompt: '这笔实际发生在哪天？请给出公历日期，例如「2026-12-01」。' };
    const value = draft.amounts.length === 1 && !draft.uncertainAmount ? draft.amounts[0] : '';
    const amountCents = value && parseChatAmount(value, ledger);
    if (!(amountCents > 0)) return { field: 'amount', prompt: '这笔实际金额是多少？请回复一个金额，例如「32.50 元」。' };

    const accounts = state.accounts.filter(account => account.bookId === book.id && !account.archived);
    const [before, after] = draft.type === 'transfer' ? draft.raw.split(/转(?:账)?(?:到|入|进|至)|转存/) : [draft.raw];
    const account = namedAccount(draft.account || before, accounts);
    const destination = draft.type === 'transfer' ? namedAccount(draft.to || after || '', accounts) : {};
    const from = account.value || (!draft.account && !account.ambiguous && draft.type !== 'transfer' && accounts.length === 1 ? accounts[0] : null);
    const names = accounts.map(item => item.name.normalize('NFKC'));
    const list = accounts.length ? `可用账户有 ${accounts.map(item => item.name).join('、')}。` : '请先在账单工具添加一个账户。';
    if (!from) return { field: 'account', names, prompt: `${draft.type === 'transfer' ? '从哪个账户转出？' : '这笔用的是哪个账户？'}${list}` };
    if (draft.type === 'transfer' && (!destination.value || destination.value.id === from.id)) {
      return { field: 'to', names, prompt: `转入的是哪个账户？${list}` };
    }
    const category = categoryFor(draft.type, draft.raw, state.categories);
    const note = draft.receipt ? '票据' : draft.raw.trim().replace(/\s{2,}/g, ' ').slice(0, 140) || labels[draft.type];
    return { entry: { bookId: book.id, type: draft.type, date, amountCents, accountId: from.id, toAccountId: destination.value?.id || '',
      categoryId: category?.id || '', note, tags: [], source: draft.receipt ? 'receipt' : 'chat' } };
  }

  function applyDetail(pending, detail, today) {
    const { index, field } = pending.ask;
    const draft = pending.drafts[index];
    const next = { ...draft };
    if (field === 'amount') {
      next.amounts = [standaloneAmount.exec(detail)?.[1]].filter(Boolean);
      next.uncertainAmount = false;
    } else if (field === 'date') {
      next.dates = dayHints(detail);
      next.referenceDay = today;
    }
    else if (field === 'type') next.type = Object.keys(labels).find(type => detail.endsWith(labels[type])) || '';
    else next[field] = detail;
    return { ...pending, drafts: pending.drafts.map((item, i) => i === index ? next : item), ask: null };
  }

  function periodFor(text, today, startDay, ledger) {
    const monthStart = today.slice(0, 7) + '-01';
    const day = dayHints(text)[0];
    if (/本账期|这账期|本期|当期|账期/.test(text)) {
      const active = Number(today.slice(-2)) < startDay ? shift(monthStart, -1, true) : monthStart;
      const base = /上一?期|上(?:个)?账期/.test(text) ? shift(active, -1, true) : active;
      return ledger.periodRange(base.slice(0, 7), startDay);
    }
    if (/(?:本周|这周|上周|这个星期|上星期)(?![一二三四五六日天])/.test(text)) {
      const weekday = new Date(today + 'T12:00:00Z').getUTCDay() || 7;
      const from = shift(today, 1 - weekday - (/上/.test(text) ? 7 : 0));
      return { from, to: shift(from, 6) };
    }
    if (/最近(?:一周|七天|7天)/.test(text)) return { from: shift(today, -6), to: today };
    if (day && !/^(?:上月|上个月)$/.test(day)) {
      const dates = dayHints(text).map(value => exactDay(value, today));
      if (dates.length === 2 && dates.every(Boolean) && dates[0] <= dates[1]) return { from: dates[0], to: dates[1] };
      return dates.length === 1 && dates[0] ? { from: dates[0], to: dates[0] } : null;
    }
    const specified = text.match(/(?:([12]\d{3})年)?(\d{1,2})月(?:份)?(?![\d日号])/);
    if (specified && (Number(specified[2]) < 1 || Number(specified[2]) > 12)) return null;
    const from = specified ? `${specified[1] || today.slice(0, 4)}-${specified[2].padStart(2, '0')}-01` :
      /上个月|上月/.test(text) ? shift(monthStart, -1, true) : monthStart;
    return { from, to: shift(shift(from, 1, true), -1) };
  }

  function money(value) {
    const magnitude = Math.abs(value);
    return `${value < 0 ? '−' : ''}¥${Math.floor(magnitude / 100)}.${String(magnitude % 100).padStart(2, '0')}`;
  }

  function query(text, state, book, ledger) {
    const period = periodFor(text, ledger.today(), book.startDay, ledger);
    if (!period) return '请写清要查询的日期或月份，例如「本月」或「2026-12-01」。';
    const available = state.accounts.filter(item => item.bookId === book.id);
    const accounts = accountsFor(text, available);
    for (const name of new Set(text.match(accountNames) || [])) {
      if (accounts.some(item => item.name.normalize('NFKC').includes(name))) continue;
      const alias = name === '微信' ? '微信支付' : name === '微信支付' ? '微信' : '';
      const match = alias && available.find(item => item.name.normalize('NFKC') === alias);
      if (!match) return `当前账本没有「${name}」账户。`;
      if (!accounts.includes(match)) accounts.push(match);
    }
    const accountIds = new Set(accounts.map(item => item.id));
    const category = state.categories.filter(item => text.includes(item.name) || categoryHints[item.name]?.test(text));
    const kind = /退款/.test(text) ? 'refund' : /转账/.test(text) ? 'transfer' :
      /收支|收入.{0,5}支出|支出.{0,5}收入/.test(text) ? '' : /支出|开销|花销|花了|消费/.test(text) ? 'expense' : /收入|赚了|收了/.test(text) ? 'income' : '';
    const narrowed = state.entries.filter(item => item.bookId === book.id && item.date >= period.from && item.date <= period.to &&
      (!accountIds.size || accountIds.has(item.accountId) || accountIds.has(item.toAccountId)) &&
      (!category.length || category.some(match => match.id === item.categoryId)) &&
      (!kind || item.type === kind || kind === 'expense' && item.type === 'refund'));
    const heading = `${period.from}${period.from !== period.to ? ' 至 ' + period.to : ''} · ${accounts.map(item => item.name).join('、')}${accounts.length ? ' · ' : ''}${category.map(item => item.name).join('、') || '账单'}`;
    if (!narrowed.length) return `${heading}没有符合条件的记录。`;
    if (state.settings.hideAmounts) return `${heading}共 ${narrowed.length} 笔，金额已隐藏。`;
    if (/明细|列出|记录|有哪些/.test(text)) {
      const rows = narrowed.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
      return `${heading}共 ${narrowed.length} 笔\n\n` + rows.map(item => `- ${item.date} · ${labels[item.type]} ${money(item.amountCents)}`).join('\n');
    }
    if (kind === 'refund' || kind === 'transfer') {
      const total = ledger.summary(narrowed.map(item => ({ ...item, type: 'income' }))).incomeCents;
      return `${heading}共 ${narrowed.length} 笔，${labels[kind]}合计 ${money(total)}。`;
    }
    const sums = ledger.summary(narrowed);
    if (kind === 'expense') return `${heading}共 ${narrowed.length} 笔，净支出 ${money(sums.expenseCents)}。`;
    if (kind === 'income') return `${heading}共 ${narrowed.length} 笔，收入 ${money(sums.incomeCents)}。`;
    return `${heading}共 ${narrowed.length} 笔，收入 ${money(sums.incomeCents)}，净支出 ${money(sums.expenseCents)}，结余 ${money(sums.balanceCents)}。`;
  }

  function describe(entry, hidden) {
    return `${entry.date} · ${labels[entry.type]}${hidden ? '（金额已隐藏）' : ' ' + money(entry.amountCents)}`;
  }

  function response(text, pending) {
    return { text, pending };
  }

  function sameEntry(a, b) {
    return a.type === b.type && a.date === b.date && a.amountCents === b.amountCents && a.bookId === b.bookId &&
      a.accountId === b.accountId && a.toAccountId === b.toAccountId &&
      a.note.normalize('NFKC').replace(/\s+/g, '') === b.note.normalize('NFKC').replace(/\s+/g, '');
  }

  function groupOf(entry) {
    return /^(?:chat|receipt)$/.test(entry.source) && entry.sourceId?.startsWith('p/') ? entry.sourceId.slice(0, entry.sourceId.lastIndexOf('/')) : '';
  }

  function undo(command, pending, scope, state, book, ledger) {
    if (command.kind === 'undo') {
      const eligible = state.entries.filter(entry => entry.bookId === book.id && groupOf(entry));
      const latest = eligible.findLast(item => groupOf(item).startsWith(`p/${scope}/`)) || (command.acrossChats && eligible.at(-1));
      if (!latest) return response('这段对话里没有可撤销的小P记账。');
      const group = groupOf(latest);
      const ids = eligible.filter(item => groupOf(item) === group).map(item => item.id);
      return response(`要撤销最近一次记账的 ${ids.length} 笔吗？回复「确认撤销」或「取消」。`, { undoIds: ids, bookId: book.id });
    }
    let count = 0;
    ledger.update(draft => {
      if (draft.settings.activeBookId !== pending.bookId) return;
      for (const id of pending.undoIds) {
        if (ledger.remove(draft, 'entries', id)) count++;
      }
    });
    return response(count ? `已撤销 ${count} 笔账单。` : '这些账单已经更改，请在账单工具中核对。');
  }

  function respond(command, { ledger = root.Ledger, scope, actionId, pending, locked = false } = {}) {
    if (!command) return null;
    if (locked) return response('请先打开「工具 → 账单」解锁，再继续记账或查询。');
    if (command.kind === 'cancel') return response('已取消这次账单操作。');
    if (command.kind === 'help') return response(command.text, pending);
    let retryDraft;
    try {
      const state = ledger.read();
      const book = state.books.find(item => item.id === state.settings.activeBookId);
      if (!book) return response('请先在账单工具选择一个账本。');
      if (command.kind === 'query') return response(query(command.text, state, book, ledger), pending);
      if ((command.kind === 'confirm' || command.kind === 'detail') && pending?.bookId !== book.id) {
        return response('当前账本已切换，请重新发送这笔交易。');
      }
      if (command.kind === 'undo' || (command.kind === 'confirm' && pending?.undoIds)) {
        retryDraft = pending?.undoIds ? pending : undefined;
        return undo(command, pending, scope, state, book, ledger);
      }
      if (command.kind === 'confirm' && pending?.ask) return response(pending.ask.prompt, pending);
      const newDrafts = command.kind === 'add' ? splitDrafts(command.text, command.explicit) :
        command.kind === 'receipt' ? receiptDrafts(command.images) : null;
      const draft = newDrafts ? {
        bookId: book.id, actionId,
        drafts: newDrafts.map(item => ({ ...item, referenceDay: ledger.today() })),
        checkReceipt: command.kind === 'receipt'
      } : command.kind === 'detail' ? applyDetail(pending, command.text, ledger.today()) : { ...pending, checkReceipt: false };
      retryDraft = draft;
      if (draft.drafts.length > 12) return response('一次最多可记 12 笔，请分开发送。');
      const records = [];
      for (const [index, candidate] of draft.drafts.entries()) {
        const resolved = resolveDraft(candidate, state, book, ledger);
        if (!resolved.entry) return response(resolved.prompt, { ...draft, ask: { ...resolved, index } });
        records.push({ ...resolved.entry, sourceId: `p/${scope}/${draft.actionId}/${index}` });
      }
      if (draft.checkReceipt) {
        return response(`票据识别到 ${records.length} 笔。\n\n${records.map(item => describe(item, state.settings.hideAmounts)).join('\n')}\n\n核对后请回复「确认记账」或「取消」。`, draft);
      }
      let duplicate = false;
      let replay = false;
      const saved = ledger.update(current => {
        if (current.settings.activeBookId !== book.id) throw new Error('账本已切换');
        const fresh = records.filter(item => !current.entries.some(entry => entry.source === item.source && entry.sourceId === item.sourceId));
        replay = !fresh.length;
        const permission = command.kind === 'confirm' && pending?.duplicate;
        duplicate = !permission && fresh.some((item, index) => current.entries.some(entry => groupOf(entry) && sameEntry(entry, item)) ||
          fresh.slice(0, index).some(entry => sameEntry(entry, item)));
        if (!duplicate) fresh.forEach(item => ledger.put(current, 'entries', item));
      });
      if (duplicate) return response('已有相同的记录。若这是另一笔交易，请回复「再记一笔」，或回复「取消」。', { ...draft, duplicate: true });
      if (replay) return response('这次记账已经保存。');
      const hidden = saved.settings.hideAmounts;
      return response(records.length === 1 ? `已记下 ${describe(records[0], hidden)}。` :
        `已记下 ${records.length} 笔。\n\n${records.map(item => `- ${describe(item, hidden)}`).join('\n')}`);
    } catch {
      if (!retryDraft) return response('本机账单暂时无法读取，请打开账单工具检查。', pending);
      return retryDraft.undoIds ? response('未能确认撤销结果。请检查浏览器存储，回复「确认撤销」可以安全重试。', retryDraft) :
        response('未能确认账单已保存。请检查浏览器存储，回复「确认」可以安全重试。', retryDraft);
    }
  }

  const api = { parse, respond };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LedgerChat = api;
})(typeof window === 'object' ? window : globalThis);
