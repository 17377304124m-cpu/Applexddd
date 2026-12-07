(function (root) {
  'use strict';

  var starterKey = 'mingjunLibraryStarterV1';
  var cultureKey = 'mingjunLibraryCultureV1';
  var starters = [
    {
      id: 'daily-schedule',
      title: '日程安排与待办整理',
      terms: ['日程', '待办', '时间安排', '日程冲突'],
      note: '先在日历标记固定时间的事项，再安排可以移动的待办。给每件待办写一个能直接开始的动作，同时记下日期、地点、材料和截止时间。出门或跨地点切换时留出路程和缓冲时间。'
    },
    {
      id: 'daily-shopping',
      title: '购物采购清单',
      terms: ['购物', '采购', '买菜', '补货'],
      note: '出门前检查家中库存，按生鲜、主食、调味、日用品分组。需要比较价格时用每千克、每升或每件的单价比较。清单写明数量和规格，容易变质的食品按实际用量买。'
    },
    {
      id: 'daily-delivery',
      title: '快递寄件与退货',
      terms: ['寄件', '快递', '退货', '退换货', '运单'],
      note: '寄件前核对收件信息、物品限制和包装。电商退货先在订单页确认办理期限、寄回地址和运费承担方式，再打包并留存运单号。跟踪签收后，在原订单里查看退款进度。'
    },
    {
      id: 'daily-travel',
      title: '出行前检查清单',
      terms: ['出行', '旅行', '出差', '旅游', '出门前'],
      note: '确认出发时间、车站或航站楼、换乘路线和所需证件。把车票或登机信息提前保存到手机，备好充电线及常用物品。订票或约车后核对地址，并给安检和换乘留出时间。'
    },
    {
      id: 'daily-renewal',
      title: '账单与订阅续费',
      terms: ['账单', '订阅', '续费', '自动扣款'],
      note: '记录服务名称、应付金额、扣款日期、续费周期和管理入口。按月对照账单，核对重复扣款和试用到期时间。处理取消或退款时保存确认页面和订单号。'
    },
    {
      id: 'daily-class',
      title: '课表与作业整理',
      terms: ['课表', '上课', '作业', '教室'],
      note: '每周核对课程的教学周、星期、节次和教室。给作业记录提交方式、截止日和完成状态。当天上课前检查临时调课通知，把教材、讲义或需提交文件放在一起。'
    },
    {
      id: 'daily-household',
      title: '家庭常备物品盘点',
      terms: ['常备物品', '家庭物品', '库存盘点', '家庭库存'],
      note: '按清洁、厨房、洗护和应急用品分类，记下存放位置、已开封数量及临期日期。定期检查电池、手电筒和常用耗材。采购前先消耗临期或已开封的存货。'
    },
    {
      id: 'daily-file-backup',
      title: '手机照片与文件备份',
      terms: ['文件备份', '手机备份', '照片备份', '换手机', '恢复文件'],
      note: '先确认照片、通讯录和重点文档的保存位置，选择设备备份或独立复制。保留至少一份独立副本，抽查文件能打开，再清理旧设备。用日期和设备名给备份命名，方便以后找回。'
    }
  ];
  var genericWords = new Set([
    '清单', '整理', '资料', '文档', '须知', '要点', '说明', '检查', '常见', '常备', '物品', '日常',
    '方案', '内容', '帮助', '信息', '当日', '怎么', '我的', '今天', '自己', '什么', '如何', '参考', '步骤', '流程', '安排'
  ]);
  var segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-CN', { granularity: 'word' }) : null;

  function normalize(value) {
    return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  function readLibrary(storage) {
    var raw = storage.getItem('library');
    var records = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(records)) throw new Error('资料库格式不正确。');
    return records;
  }

  function seedEntries(storage, marker, records, entries) {
    if (storage.getItem(marker) === '1') return records;
    var ids = new Set(records.map(function (entry) { return entry.id; }));
    var titles = new Set(records.map(function (entry) { return normalize(entry.title); }));
    var additions = entries.filter(function (entry) {
      return !ids.has(entry.id) && !titles.has(normalize(entry.title));
    }).map(function (entry) {
      return { id: entry.id, title: entry.title, note: entry.note, url: entry.url || '' };
    });
    var updated = records.concat(additions);
    if (additions.length) storage.setItem('library', JSON.stringify(updated));
    storage.setItem(marker, '1');
    return updated;
  }

  function initialize(storage) {
    var records = seedEntries(storage, starterKey, readLibrary(storage), starters);
    if (storage.getItem(cultureKey) === '1' || !root.TodayCulture) return records;
    return seedEntries(storage, cultureKey, records, root.TodayCulture.libraryEntries());
  }

  function referencesFor(storage, question) {
    var query = normalize(question);
    if (!query) return [];
    var records;
    try {
      records = readLibrary(storage);
    } catch (error) {
      return [];
    }
    var queryWords = new Set(query.split(' '));
    function hasTerm(term) {
      return /\p{Script=Han}/u.test(term) || term.includes(' ') ? query.includes(term) : queryWords.has(term);
    }
    return records.reduce(function (matches, entry) {
      if (typeof entry?.title !== 'string' || typeof entry.note !== 'string') return matches;
      var title = normalize(entry.title.slice(0, 160));
      if (!title) return matches;
      var starter = starters.find(function (item) { return item.id === entry.id && item.title === entry.title; });
      var score = title.length >= 2 && hasTerm(title) && !genericWords.has(title) ? 12 : 0;
      if (starter) {
        starter.terms.forEach(function (term) { if (hasTerm(term)) score += 5; });
      }
      var words = segmenter ? Array.from(segmenter.segment(title), function (part) {
        return part.isWordLike ? part.segment : '';
      }) : title.split(' ');
      new Set(words).forEach(function (word) {
        if (word.length >= 2 && !genericWords.has(word) && hasTerm(word)) score += word.length;
      });
      if (score > 0) matches.push({ entry: entry, score: score });
      return matches;
    }, []).sort(function (first, second) {
      return second.score - first.score;
    }).slice(0, 3).map(function (match) {
      return {
        title: match.entry.title.trim().slice(0, 80),
        excerpt: match.entry.note.trim().slice(0, 640),
        hasLink: /^https?:\/\//i.test(match.entry.url)
      };
    });
  }

  root.LibraryKnowledge = { initialize: initialize, referencesFor: referencesFor };

  var library = document.getElementById('mingjun-library');
  if (!library) return;

  library.innerHTML = `
    <p class="life-hint">小P 优先参考命中的资料。资料标题和笔记摘录会随提问发送给 DeepSeek，网址保存在本机。</p>
    <button id="library-add" class="btn primary" type="button">添加资料</button>
    <p id="library-feedback" class="life-feedback" role="status" hidden></p>
    <ul id="library-list" class="item-list"></ul>
    <dialog id="library-dialog" class="life-dialog" aria-labelledby="library-dialog-title">
      <div class="life-dialog-body">
        <div class="life-dialog-header">
          <h2 id="library-dialog-title">添加资料</h2>
        </div>
        <form id="library-form" class="life-form">
          <label>标题<input id="library-title" type="text" required></label>
          <label>笔记（选填）<textarea id="library-note" rows="5"></textarea></label>
          <label>网址（选填）<input id="library-url" type="url" placeholder="https://"></label>
          <p id="library-form-feedback" class="life-feedback" role="status" hidden></p>
          <div class="backup-actions">
            <button id="library-cancel" class="btn" type="button">取消</button>
            <button class="btn primary" type="submit">保存资料</button>
          </div>
        </form>
      </div>
    </dialog>`;

  var addButton = document.getElementById('library-add');
  var list = document.getElementById('library-list');
  var dialog = document.getElementById('library-dialog');
  var heading = document.getElementById('library-dialog-title');
  var form = document.getElementById('library-form');
  var title = document.getElementById('library-title');
  var note = document.getElementById('library-note');
  var url = document.getElementById('library-url');
  var feedback = document.getElementById('library-feedback');
  var formFeedback = document.getElementById('library-form-feedback');
  var editingId = null;

  function report(target, message) {
    target.textContent = message;
    target.hidden = !message;
  }

  function renderLibrary(records) {
    list.replaceChildren();
    if (!records.length) {
      var empty = document.createElement('li');
      empty.className = 'list-empty';
      empty.textContent = '暂无资料';
      list.appendChild(empty);
    }
    records.forEach(function (record) {
      var item = document.createElement('li');
      item.className = 'item';
      var summary = document.createElement('div');
      summary.className = 'item-text';
      var hasLink = root.DataBackup.isLibraryUrl(record.url);
      var name = document.createElement(hasLink ? 'a' : 'strong');
      if (hasLink) {
        name.href = record.url;
        name.target = '_blank';
        name.rel = 'noopener noreferrer';
      }
      name.textContent = record.title;
      summary.appendChild(name);
      if (record.note) {
        var excerpt = document.createElement('p');
        excerpt.className = 'item-meta';
        excerpt.style.whiteSpace = 'pre-wrap';
        excerpt.textContent = record.note;
        summary.appendChild(excerpt);
      }

      var actions = document.createElement('div');
      actions.className = 'inline-form';
      var edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'btn';
      edit.textContent = '编辑';
      edit.setAttribute('aria-label', '编辑 ' + record.title);
      edit.addEventListener('click', function () { openEditor(record); });
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn';
      remove.textContent = '删除';
      remove.setAttribute('aria-label', '删除 ' + record.title);
      remove.addEventListener('click', async function () {
        if (!await root.AppDialogs.confirmDelete('删除资料「' + record.title + '」？')) return;
        var remaining;
        try {
          remaining = readLibrary(root.localStorage).filter(function (entry) { return entry.id !== record.id; });
          root.localStorage.setItem('library', JSON.stringify(remaining));
        } catch (error) {
          report(feedback, '删除失败，请检查浏览器的本地存储权限。');
          return;
        }
        renderLibrary(remaining);
        report(feedback, '资料已删除。');
        addButton.focus();
      });
      actions.append(edit, remove);
      item.append(summary, actions);
      list.appendChild(item);
    });
  }

  function openEditor(record) {
    form.reset();
    report(formFeedback, '');
    editingId = record ? record.id : null;
    heading.textContent = record ? '编辑资料' : '添加资料';
    if (record) {
      title.value = record.title;
      note.value = record.note;
      url.value = record.url;
    }
    root.AppDialogs.openForm(dialog, !record);
    if (record) title.focus();
  }

  addButton.addEventListener('click', function () { openEditor(null); });
  document.getElementById('library-cancel').addEventListener('click', function () { dialog.close(); });
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var entryTitle = title.value.trim();
    var entryUrl = url.value.trim();
    if (!entryTitle) {
      report(formFeedback, '请填写标题。');
      title.focus();
      return;
    }
    if (entryUrl && !root.DataBackup.isLibraryUrl(entryUrl)) {
      report(formFeedback, '请输入以 http:// 或 https:// 开头的有效网址。');
      url.focus();
      return;
    }

    var records;
    try {
      records = readLibrary(root.localStorage);
      var entry = { id: editingId || root.crypto.randomUUID(), title: entryTitle, note: note.value, url: entryUrl };
      if (editingId) {
        var index = records.findIndex(function (record) { return record.id === editingId; });
        if (index < 0) {
          report(formFeedback, '这条资料已被删除。');
          return;
        }
        records[index] = entry;
      } else {
        records.unshift(entry);
      }
      root.localStorage.setItem('library', JSON.stringify(records));
    } catch (error) {
      report(formFeedback, '保存失败，请检查浏览器的本地存储空间和权限。');
      return;
    }
    dialog.close();
    renderLibrary(records);
    report(feedback, editingId ? '资料已更新。' : '资料已添加。');
    addButton.focus();
  });

  try {
    renderLibrary(initialize(root.localStorage));
  } catch (error) {
    report(feedback, '读取资料库失败，请检查本地数据和存储权限。');
  }
  root.addEventListener('storage', function (event) {
    if (event.key !== 'library' && event.key !== null) return;
    try {
      renderLibrary(readLibrary(root.localStorage));
      report(feedback, '');
    } catch (error) {
      report(feedback, '读取资料库失败，请检查本地数据和存储权限。');
    }
  });
})(window);
