(function (root) {
  'use strict';

  const node = typeof module === 'object' && module.exports;
  const calendar = node ? require('./Applexddd_日历_20261108_v1.0.js') : root.LifeCalendar;
  const capture = node ? require('./Applexddd_日程识别_20261108_v1.0.js') : root.EventCaptureParser;
  const dateBeginning = /^(?:我(?:要|会)?\s*)?(?:今天|明天|后天|(?:本|这|下)?(?:周|星期|礼拜)[一二三四五六日天]|\d{1,2}月\d{1,2}[日号]?|\d{4}[-/年]\d{1,2}[-/月]\d{1,2})/;
  const question = /[?？]|(?:吗|么|呢)$|有没有|有(?:哪些|什么)|哪[一天]|怎么|能否|是否|会不会|要不要|需不需要/;
  const uncertainEvent = /或者|还是|到时候|待定|暂定|不确定|可能|也许|不参加|不去|不开会|不见/;
  const birthdayDateEnd = /(?:农历|阴历|旧历|公历|阳历|新历)?\s*(?:(?:\d{4}年\s*)?闰?[正冬腊一二三四五六七八九十\d]+\s*月\s*[初廿卅零〇一二三四五六七八九十\d]+(?:日|号)?|\d{4}[-/.]\d{1,2}[-/.]\d{1,2})$/;

  function dateKey(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  }

  function shiftDay(key, days) {
    const date = new Date(key + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  function dateRange(text, today, defaultDays) {
    const span = text.match(/(?:未来|接下来)\s*(\d{1,2})\s*天/);
    if (span && Number(span[1]) > 0) return [today, shiftDay(today, Number(span[1]) - 1)];
    const week = text.match(/(?:本|这|下)(?:周|个星期)(?![一二三四五六日天])/);
    if (week) {
      const day = new Date(today + 'T12:00:00Z').getUTCDay() || 7;
      const first = shiftDay(today, 1 - day + (week[0][0] === '下' ? 7 : 0));
      return [first, shiftDay(first, 6)];
    }
    const specified = capture.parse(text, today)[0];
    if (specified?.date) return [specified.date, specified.date];
    if (/(?:^|\n)日期待核对/.test(specified?.note || '')) return null;
    return [today, shiftDay(today, defaultDays - 1)];
  }

  function parseAccount(message, pending) {
    const text = message.trim().replace(/^小\s*p[\s,，:：]*/i, '')
      .replace(/^(?:你)?(?:可以|能不能|能否|能)\s*(?=帮我)/, '')
      .replace(/^(?:(?:麻烦|请)?帮我\s*|请\s*)/, '');
    if (/^取消(?:录入|添加|保存)账号[。！!]*$/.test(text)) return { type: 'accountHelp', cancel: true };
    const request = text.match(/^(?:(?:我想|我要|我需要)\s*)?(?:新增|添加|新建|加个|加一个|记录|记一下|记下|登记|录入|保存)\s*(?:一(?:个|条))?\s*/);
    const subject = request ? text.slice(request[0].length) : text;
    const accountSubject = /^(?:把\s*)?(?:[^。！？!?，,；;:\r\n]{1,30}的)?(?:账号|帐号|用户名|登录名|密码|口令|password|passwd)/i;
    const credentialFields = /(?:账号|帐号|用户名|登录名|密码|口令|password|passwd)\s*(?:[:：=]|是|为|设为|改成|改为)|^(?:我的(?:登录)?密码|(?:登录)?(?:账号|帐号|用户名|密码|口令)|password|passwd)\s+\S/i;
    if (!pending && !credentialFields.test(text) && !accountSubject.test(subject) &&
        !/^(?:不要|先别|别|查看|查找|查询|给我看看).*(?:账号|帐号|密码|口令)/.test(text)) return null;
    if (!request) return { type: 'accountHelp' };

    const body = subject.replace(/^(?:把\s*)?(?:账号|帐号)(?:信息|记录)?[\s:：,，;；]+/, '');
    const fields = body.match(/^(?:把\s*)?(.*?)(?:[\s,，;；:：]+|的)(?:登录账号|账号|帐号|用户名|登录名)\s*(?:[:：=]|是|为|\s+)\s*(.+?)[\s,，;；]+(?:登录密码|密码|口令)\s*(?:[:：=]|是|为|\s+)\s*(.+)$/s);
    if (!fields) return { type: 'accountHelp' };

    const site = fields[1].replace(/^(?:网站名称|平台名称|站点名称|名称|网站|平台|站点)\s*(?:[:：=]|是|为|\s+)\s*/, '').trim();
    const user = fields[2].trim();
    const rawPassword = fields[3].trim();
    const quoted = rawPassword.match(/^(?:“(.*)”|「(.*)」|"(.*)"|『(.*)』)$/);
    const pass = quoted ? quoted.slice(1).find(value => value !== undefined) : rawPassword;
    if (!site || site.length > 30 || !user || user.length > 60 || !pass || pass.length > 60 ||
        /[\u0000-\u001f\u007f]/.test(site + user + pass)) return { type: 'accountHelp' };
    return { type: 'addAccount', account: { site, user, pass } };
  }

  function parseAccountImage(text) {
    const groups = [
      ['site', 30, /^(?:网站名称|平台名称|站点名称|名称|网站|平台|站点|服务|website|site|service)$/i],
      ['user', 60, /^(?:登录账号|登录名|账号|帐号|账户|用户名|邮箱|username|account|email|login)$/i],
      ['pass', 60, /^(?:登录密码|密码|口令|password|passwd)$/i]
    ];
    const fields = Array.from(text.matchAll(/(?:^|[\r\n\t;；]| {2,})[ \t]*([a-z\u4e00-\u9fff]+(?:[ \t][a-z\u4e00-\u9fff]+)*)[ \t]*[:：=][ \t]*/gi))
      .map(label => ({
        label,
        group: groups.find(([, , pattern]) => pattern.test(label[1].replace(/[ \t]/g, '')))
      }))
      .filter(({ group }) => group);
    const result = { site: '', user: '', pass: '' };
    const ambiguous = new Set();
    for (const [index, { label, group }] of fields.entries()) {
      const [field, limit] = group;
      const from = label.index + label[0].length;
      const value = text.slice(from, fields[index + 1]?.label.index).split(/\r?\n/, 1)[0].trim();
      if (!value || value.length > limit || /[\u0000-\u001f\u007f]/.test(value) ||
          /^[*＊•●]{2,}$/.test(value.replace(/\s/g, ''))) continue;
      if (result[field] && result[field] !== value) ambiguous.add(field);
      result[field] = value;
    }
    for (const field of ambiguous) result[field] = '';
    return result;
  }

  function parse(message, pendingBirthday, pendingAccount) {
    const input = message.trim().replace(/^小\s*p[\s,，:：]*/i, '').replace(/^(?:请|帮我|麻烦帮我)\s*/, '');
    if (/^(?:识图(?:存|保存|录入)账号|(?:从|把|识别|读取|提取)[^。！？?]{0,20}(?:截图|图片|图中|图里|照片)[^。！？?]{0,16}(?:账号|帐号|用户名|密码))/.test(input)) {
      return { type: 'accountImage' };
    }
    const account = parseAccount(message, pendingAccount);
    if (account) return account;
    const raw = message.trim().normalize('NFKC').replace(/^小\s*p[\s,，:：]*/i, '');
    const politeRequest = /^(?:你)?(?:可以|能不能|能否|能)\s*帮我\s*/;
    const value = (politeRequest.test(raw) ? raw.replace(politeRequest, '').replace(/[吗么][?？!！。]*$/, '') : raw)
      .replace(/^(?:(?:麻烦|请)?帮我\s*|请\s*)/, '')
      .replace(/^查一下\s*/, '查询');
    const text = value.replace(/[。.!！?？、\s]+$/, '');
    if (!text) return null;
    const isQuestion = question.test(value);
    const domain = /待办|日程|行程|生日/;
    if (/^(?:不要|别|先别|暂不|不用)/.test(text) && domain.test(text)) {
      return { type: 'help', reply: '没有执行添加或修改。' };
    }
    if (pendingBirthday && /^(?:算了|不用了|不用记了|取消(?:添加|记录)?(?:生日)?)$/.test(text)) {
      return { type: 'help', reply: '没有执行添加或修改。' };
    }

    let match = text.match(/^(?:加个|加一个|加一条|新增|添加|新建|记个|记一条|记下)\s*(?:一(?:个|条))?\s*待办\s*[:：,，]?\s*(.*)$/);
    if (match && !isQuestion) return { type: 'addTodo', text: match[1] };

    match = text.match(/^把\s*(?:待办\s*[:：]?\s*)?(.+?)\s*(?:标记?为|设为|改为|标成)\s*(?:已)?完成$/) ||
      text.match(/^(?:完成待办|标记待办完成)\s*[:：,，]?\s*(.*)$/);
    if (match && !isQuestion) return { type: 'completeTodo', text: match[1].replace(/^[“"「]|[”"」]$/g, '').trim() };

    const birthday = !isQuestion && parseBirthday(text, pendingBirthday);
    if (birthday) return birthday;

    match = text.match(/^(?:添加|新增|新建|加个|加一个|记录|记一下|记下|安排)\s*(?:一(?:个|条))?\s*(?:日程|行程|事件)\s*[:：,，]?\s*(.*)$/);
    if (match && !isQuestion) return { type: 'addEvent', text: match[1] };

    if (/待办/.test(text) && (isQuestion || /^(?:查|查看|查询|列出|显示|我的|还有)|已完成|未完成|没完成/.test(text))) {
      return { type: 'listTodos', text };
    }
    if (/生日/.test(text)) {
      if (/^(?:记|记录|添加|新增|录入|登记)/.test(text)) {
        return { type: 'help', reply: '生日按农历保存。请写清姓名、农历月和日，例如「记一下小明的生日是农历八月十五」。' };
      }
      if (isQuestion || /好友|朋友|最近|近期|^(?:查|查看|查询|列出|显示)/.test(text)) {
        const name = text.match(/^(?:查看|查询|查)?\s*([^\s,，:：]{1,40}?)(?:的)?生日(?:是|在)?(?:哪天|哪一天|什么时候|几号)?$/)?.[1];
        const groupQuery = /^(?:好友|朋友|我的好友|我的朋友|我|他们)$/.test(name) || /(?:谁|最近|近期|今天|明天|后天|本周|下周|哪些)/.test(name);
        return { type: 'listBirthdays', name: groupQuery ? null : name, text };
      }
    }
    if (/(?:日程|行程|安排)/.test(text) && (isQuestion || /查|查看|查询|列出|显示|我的/.test(text))) {
      return { type: 'listEvents', text };
    }
    if (dateBeginning.test(text) && !isQuestion &&
        !uncertainEvent.test(text) && !/取消|推迟|改期|不用|不要|不再|考虑/.test(text) &&
        /开会|会议|有(?:个|一场)会|见面|会见|聚餐|面试|就诊|复诊|出差|预约|上课|办事|旅行|参加|看医生|吃饭|接机|出发|培训/.test(text)) {
      return { type: 'addEvent', text: text.replace(/^我(?:要|会)?\s*/, '') };
    }
    if (domain.test(text) && /^(?:添加|新增|新建|设为|标记|删除|取消|同步|查询|查看|列出)|我的(?:好友|日程|待办|行程)/.test(text)) {
      return { type: 'help', reply: '请写清要查询的记录，或直接说「加个待办：交材料」「把交材料标为完成」「明天有什么日程」或「最近谁过生日」。' };
    }
    return null;
  }

  function lunarNumber(text) {
    if (/^\d+$/.test(text)) return Number(text);
    if (text === '正') return 1;
    if (text === '冬') return 11;
    if (text === '腊') return 12;
    text = text.replace(/^初/, '').replace(/^廿/, '二十').replace(/^卅/, '三十');
    const digits = '零一二三四五六七八九';
    if (text.length === 1 && text !== '十') return digits.indexOf(text);
    const tens = text.match(/^([一二三]?)十([一二三四五六七八九]?)$/);
    return tens ? (tens[1] ? digits.indexOf(tens[1]) : 1) * 10 + (tens[2] ? digits.indexOf(tens[2]) : 0) : NaN;
  }

  function parseBirthdayDate(input) {
    const value = input.replace(/\s+/g, '');
    const solar = value.match(/^(?:公历|阳历|新历)?(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    const written = value.match(/^(农历|阴历|旧历|公历|阳历|新历)?(?:(\d{4})年)?(闰)?([正冬腊一二三四五六七八九十\d]+)月([初廿卅零〇一二三四五六七八九十\d]+)[日号]?$/);
    if (solar || /^(公历|阳历|新历)$/.test(written?.[1] || '')) {
      const year = Number(solar?.[1] || written[2]);
      if (!year) return { hint: '请补充公历出生年份，例如「公历 2000 年 8 月 15 日」。' };
      const month = lunarNumber(solar?.[2] || written[4]);
      const day = lunarNumber(solar?.[3] || written[5]);
      const date = new Date(Date.UTC(year, month - 1, day));
      const invalid = { hint: '请填写有效的公历日期，例如「公历 2000 年 8 月 15 日」。' };
      if (written?.[3] || year !== date.getUTCFullYear() || month !== date.getUTCMonth() + 1 || day !== date.getUTCDate()) {
        return invalid;
      }
      try {
        const lunar = calendar.getDayInfo(year, month, day);
        return { date: { month: lunar.lunarMonth, day: lunar.lunarDay, leap: lunar.leap, converted: true } };
      } catch {
        return invalid;
      }
    }
    if (!written || (!written[1] && !written[3] && !/[正冬腊初廿卅]/.test(written[4] + written[5]))) {
      return { hint: '请注明农历或公历，例如「农历八月十五」或「公历 2000 年 8 月 15 日」。' };
    }
    const month = lunarNumber(written[4]);
    const day = lunarNumber(written[5]);
    if (!(month >= 1 && month <= 12 && day >= 1 && day <= 30)) {
      return { hint: '请填写有效的农历月和日，例如「农历八月十五」。' };
    }
    return { date: { month, day, leap: Boolean(written[3]) } };
  }

  function parseBirthday(text, pending) {
    const intoCalendar = /\s*(?:添加|加|写|录|记|登记|录入)(?:到|进|入)\s*(?:我的)?日历(?:里|中)?$/;
    const labelAtEnd = /(?:的)?生日$/;
    const leadingDate = text.replace(intoCalendar, '').trim();
    if (labelAtEnd.test(leadingDate)) {
      const dateBeforeLabel = leadingDate.replace(labelAtEnd, '').trim().match(birthdayDateEnd);
      if (dateBeforeLabel) {
        const name = leadingDate.slice(0, dateBeforeLabel.index).trim();
        text = name + '生日是' + dateBeforeLabel[0];
      }
    }
    const match = text.match(birthdayDateEnd);
    const beforeDate = match ? text.slice(0, match.index) : text;
    const input = beforeDate.replace(/[:,，：、\s]+$/, '');
    const request = /^(?:我想|我要|我需要)?\s*(?:添加|新增|新建|加个|加一个|加一条|加|记一下|记下|记录|记|登记|录入)\s*(?:一(?:个|条))?\s*/;
    const isRequest = /生日/.test(input) && (request.test(input) || intoCalendar.test(input));
    let subject = input;
    if (isRequest || match) subject = subject.replace(request, '').replace(intoCalendar, '').replace(/^(?:给|把|将|为)\s*/, '').trim();
    const nameAfterCategory = subject.match(/^(?:(?:好友|朋友)(?:的)?)?生日(?:记录|提醒)?\s*[:,，：、]?\s*(.*)$/);
    const nameBeforeBirthday = subject.match(/^(.+?)(?:的)?生日(?:是|在|为|[:：])?$/);
    const pendingName = pending && input.match(/^(?:姓名|名字|好友叫|朋友叫)\s*(?:是|为|叫|[:：])?\s*(.+)$/);
    const pendingDate = pending && match && /^(?:(?:出生|生日)?日期)?(?:是|在|为)?$/.test(input);
    const confirmConversion = pending?.date?.converted && /^(?:按农历换算|换算成农历|转成农历|按农历保存)$/.test(text);
    if (!isRequest && !(match && nameBeforeBirthday) && !pendingDate && !pendingName && !confirmConversion) return null;
    if (/(?:不确定|应该|可能|或许|也许|或者|是不是)/.test(text)) return null;

    const candidate = (nameAfterCategory?.[1] || nameBeforeBirthday?.[1] || pendingName?.[1] || '')
      .trim().replace(/^[「“"]|[」”"]$/g, '');
    const name = /^[\p{L}\p{N}·.\- ']{1,40}$/u.test(candidate) && !/^(?:好友|朋友|某人|我|谁|不知道)$|^(?:我知道|我记得|我听说|听说|没听说|不知道|查一下|查询|问一下)/.test(candidate)
      ? candidate : (pendingDate || confirmConversion ? pending.name : '');
    if (!name && candidate && !isRequest && !pending) return null;
    const parsed = match ? parseBirthdayDate(match[0]) : { date: pendingName || confirmConversion ? pending.date : null };
    const date = confirmConversion ? { ...parsed.date, confirmed: true } : parsed.date;
    const needsConversion = date?.converted && !date.confirmed;
    if (name && date && !needsConversion) return { type: 'addBirthday', name, ...date };

    let hint = parsed.hint;
    if (!hint) {
      if (!name && date) hint = '这是谁的生日？请回复「姓名是小明」。';
      else if (needsConversion) hint = '好友生日按农历每年重复。要用公历出生日期换算，请回复「按农历换算」。';
      else if (name) hint = '请告诉我「' + name + '」的生日日期，例如「农历八月十五」。';
      else hint = '请告诉我好友的姓名和生日日期，例如「小明的生日是农历八月十五」。';
    }
    return { type: 'help', reply: hint, pendingBirthday: { name, date: date || null } };
  }

  function formatList(heading, rows, empty) {
    if (!rows.length) return empty;
    const limit = 15;
    const list = rows.slice(0, limit).map(item => '- ' + item.replace(/\s*\n\s*/g, ' '));
    if (rows.length > limit) list.push(`另有 ${rows.length - limit} 条。`);
    return [heading + '（' + rows.length + '）', '', ...list].join('\n');
  }

  function respond(command, data, today) {
    if (!command) return null;
    const { type, text } = command;
    const failed = '本机保存失败，请检查浏览器存储后重试。';

    if (type === 'help') return command.reply;
    if (type === 'accountHelp') {
      return command.cancel ? '已退出账号录入。' :
        '请一次填写名称、账号和密码，例如「新增账号：名称：平台；账号：用户名；密码：“示例”」。也可到「工具 → 账号」填写，或发送「取消录入账号」。';
    }
    if (type === 'addAccount') {
      const { site, user } = command.account;
      if (data.accounts.some(account => account.site === site && account.user === user)) {
        return '已存在同名同账号的记录。请到「工具 → 账号」查看或修改。';
      }
      return data.addAccount(command.account) ? '已添加账号。可到「工具 → 账号」查看。' : failed;
    }

    if (type === 'addTodo') {
      if (!text || text.length > 80) return '请填写 1–80 字的待办内容。';
      if (data.todos.some(todo => !todo.done && todo.text === text)) return `已经有未完成待办「${text}」。`;
      return data.addTodo(text) ? `已添加待办「${text}」。` : failed;
    }
    if (type === 'completeTodo') {
      const matches = data.todos.map((todo, index) => todo.text === text ? index : -1).filter(index => index >= 0);
      if (!matches.length) return `没有找到标题为「${text}」的待办，请用清单中的完整名称。`;
      if (matches.length > 1) return `有 ${matches.length} 条同名待办「${text}」，请在「工具 → 待办」选定要完成的那条。`;
      if (data.todos[matches[0]].done) return `「${text}」已经完成。`;
      return data.completeTodo(matches[0]) ? `已标记完成「${text}」。` : failed;
    }
    if (type === 'listTodos') {
      const unfinished = /未完成|没完成|还没|剩下|待完成/.test(text);
      const completed = !unfinished && /已完成|已经完成|做完|完成的|完成了/.test(text);
      const dateFilter = completed && /今天|本周|这周|最近|过去/.test(text);
      let range = [today, today];
      if (dateFilter) range = /最近|过去/.test(text) ? [shiftDay(today, -6), today] : dateRange(text, today, 1);
      if (!range) return '请输入有效的公历日期后再查询待办。';
      const [start, end] = range;
      const rows = data.todos.filter(todo => {
        if (unfinished) return !todo.done;
        if (!completed) return true;
        if (!todo.done || !dateFilter) return todo.done;
        const when = new Date(todo.completedAt);
        return !isNaN(when.getTime()) && dateKey(when) >= start && dateKey(when) <= end;
      }).sort((a, b) => Number(a.done) - Number(b.done));
      const title = completed ? '已完成待办' : unfinished ? '未完成待办' : '待办';
      return formatList(title, rows.map(todo => `${todo.done ? '已完成' : '未完成'} · ${todo.text}`), `没有找到${title}。`);
    }
    if (type === 'addEvent') {
      const draft = capture.parse(text, today);
      if (draft.length !== 1 || !draft[0]?.date || !draft[0]?.title) {
        return '请写清一条日程的名称和有效日期，例如「添加日程：明天下午三点去开会」。';
      }
      if ((draft[0].date < today && draft[0].note.startsWith('年份按参考日期')) || uncertainEvent.test(text)) {
        return '日期或事项还不确定，请写清一条日程的公历日期和名称。';
      }
      const { events, errors } = capture.validateRows(draft);
      if (errors.length) return errors.join('。') + '。';
      const event = events[0];
      if (data.events.some(item => item.date === event.date && item.title === event.title && item.note === event.note)) {
        return `「${event.title}」在 ${event.date} 已记录。`;
      }
      if (!data.addEvent(event)) return failed;
      return `已添加日程「${event.title}」到 ${event.date}。\n\n原句中的时间保留在事件备注里。`;
    }
    if (type === 'listEvents') {
      const range = dateRange(text, today, /最近|近期|接下来/.test(text) ? 7 : 1);
      if (!range) return '请输入有效的公历日期后再查询日程。';
      const [start, end] = range;
      const rows = data.events.filter(event => event.date >= start && event.date <= end).sort((a, b) => a.date.localeCompare(b.date));
      return formatList(start === end ? `${start} 的日程` : `${start} 至 ${end} 的日程`, rows.map(event =>
        `${event.date} · ${event.title}${event.note ? ' — ' + event.note : ''}`), '这个日期范围内没有保存的日程。');
    }
    if (type === 'addBirthday') {
      const record = { name: command.name, month: command.month, day: command.day, leap: command.leap, note: '' };
      const existing = data.birthdays.filter(item => item.name === record.name);
      if (existing.some(item => item.month === record.month && item.day === record.day && item.leap === record.leap)) {
        return `「${record.name}」的${calendar.birthdayLabel(record)}生日已记录。`;
      }
      if (existing.length) return `已有名为「${record.name}」的好友生日，请核对姓名与日期再添加。`;
      const label = calendar.birthdayLabel(record);
      return data.addBirthday(record)
        ? '已添加「' + record.name + '」的生日（' + (command.converted ? '公历出生日期换算为' : '') + label + '）。'
        : failed;
    }
    if (type === 'listBirthdays') {
      const range = dateRange(text, today, 30);
      if (!range) return '请输入有效的公历日期后再查询好友生日。';
      const [start, end] = range;
      const rows = data.birthdays.filter(record => !command.name || record.name === command.name)
        .map(record => ({ record, next: calendar.nextBirthday(record, command.name ? today : start) }))
        .filter(item => command.name || item.next.key <= end)
        .sort((a, b) => a.next.key.localeCompare(b.next.key));
      return formatList(command.name ? `${command.name}的生日` : '好友生日', rows.map(({ record, next }) =>
        `${record.name} · ${next.key}（${calendar.birthdayLabel(record)}${next.adjustment ? '，' + next.adjustment : ''}）`),
      command.name ? `没有找到「${command.name}」的生日。` : '这个日期范围内没有好友生日。');
    }
    return null;
  }

  const api = { parse, parseAccountImage, respond, dateKey };
  if (node) module.exports = api;
  else root.PlannerAssistant = api;
})(typeof window === 'object' ? window : globalThis);
