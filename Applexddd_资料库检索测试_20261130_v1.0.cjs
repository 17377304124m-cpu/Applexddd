'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
const source = readFileSync(require.resolve('./Applexddd_资料库_20261120_v1.0.js'), 'utf8');
const window = { TodayCulture: require('./Applexddd_今日文化_20261130_v1.0.js') };
runInNewContext(source, { window, document: { getElementById: () => null } });

function makeStorage(records = []) {
  const stored = new Map([['library', JSON.stringify(records)]]);
  return {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
    removeItem: key => stored.delete(key)
  };
}

test('首次初始化追加日常资料，保留原内容并按标题去重', () => {
  const original = { id: 'custom', title: '购物采购清单', note: '我自己的清单', url: '' };
  const storage = makeStorage([original]);
  const { initialize } = window.LibraryKnowledge;
  initialize(storage);
  const saved = JSON.parse(storage.getItem('library'));
  assert.deepEqual(saved[0], original);
  assert.equal(saved.filter(item => item.title === original.title).length, 1);
  assert.ok(saved.some(item => item.title === '快递寄件与退货' && item.note.length > 20));
  initialize(storage);
  assert.deepEqual(JSON.parse(storage.getItem('library')), saved);
});

test('已初始化的资料库补充 27 条诗词和地域资料，删改后不回填', () => {
  const original = { id: 'my-poem', title: '江雪', note: '我自己的笔记', url: '' };
  const storage = makeStorage([original]);
  storage.setItem('mingjunLibraryStarterV1', '1');
  const { initialize, referencesFor } = window.LibraryKnowledge;
  initialize(storage);
  const saved = JSON.parse(storage.getItem('library'));
  assert.equal(saved.length, 27);
  assert.deepEqual(saved[0], original);
  assert.equal(saved.filter(record => record.title === '江雪').length, 1);
  const place = referencesFor(storage, '介绍桂林漓江的地域特色')[0];
  assert.match(place.title, /桂林/);
  assert.ok(place.hasLink);
  assert.ok(referencesFor(storage, '介绍山居秋暝')[0].excerpt.includes('王维'));
  assert.ok(!saved.some(record => record.title === '平凡之路'));
  const edited = saved.filter(record => record.title !== '山居秋暝').map(record =>
    record.title.includes('桂林') ? { ...record, note: '编辑后的地域笔记' } : record);
  storage.setItem('library', JSON.stringify(edited));
  initialize(storage);
  assert.deepEqual(JSON.parse(storage.getItem('library')), edited);
});

test('保留编辑和删除，备份恢复为旧的空列表也不会再次填充', () => {
  const storage = makeStorage();
  const { initialize } = window.LibraryKnowledge;
  initialize(storage);
  const initial = JSON.parse(storage.getItem('library'));
  const edited = initial.slice(1).map((item, index) => index === 0 ? { ...item, note: '我的新版内容' } : item);
  storage.setItem('library', JSON.stringify(edited));
  initialize(storage);
  assert.deepEqual(JSON.parse(storage.getItem('library')), edited);
  storage.setItem('library', '[]');
  initialize(storage);
  assert.equal(storage.getItem('library'), '[]');
});

test('首次写入失败后保留原资料并允许重试', () => {
  const original = [{ id: 'custom', title: '我保存的内容', note: '必须保留', url: '' }];
  const storage = makeStorage(original);
  const { initialize } = window.LibraryKnowledge;
  const setItem = storage.setItem;
  storage.setItem = (key, value) => {
    if (key === 'library') throw new Error('储存空间不足');
    setItem(key, value);
  };
  assert.throws(() => initialize(storage), /储存空间不足/);
  assert.deepEqual(JSON.parse(storage.getItem('library')), original);
  storage.setItem = setItem;
  initialize(storage);
  const saved = JSON.parse(storage.getItem('library'));
  assert.deepEqual(saved[0], original[0]);
  assert.ok(saved.length > 1);
});

test('只提取当前问题匹配的新鲜资料，网址和其他存储键留在本机', () => {
  const entry = { id: 'custom', title: '毕业论文格式清单', note: '需附中英文摘要', url: 'https://example.com/docs?token=private' };
  const storage = makeStorage([
    entry,
    { id: 'private', title: '私密档案', note: '无关条目内容', url: '' }
  ]);
  const getItem = storage.getItem;
  storage.getItem = key => {
    assert.equal(key, 'library');
    return getItem(key);
  };
  const { referencesFor } = window.LibraryKnowledge;
  assert.equal(JSON.stringify(referencesFor(storage, '你好，有空吗？')), '[]');
  const references = referencesFor(storage, '论文格式有什么要求？');
  assert.equal(references.length, 1);
  assert.equal(references[0].title, entry.title);
  assert.equal(references[0].excerpt, entry.note);
  assert.equal(references[0].hasLink, true);
  assert.doesNotMatch(JSON.stringify(references), /private|无关/);
  storage.setItem('library', JSON.stringify([{ ...entry, note: '改为双语摘要和关键词' }]));
  assert.equal(referencesFor(storage, '论文格式要点')[0].excerpt, '改为双语摘要和关键词');
});

test('内置常用说法能检索，短摘录及资料数量有上限', () => {
  const storage = makeStorage();
  const { initialize, referencesFor } = window.LibraryKnowledge;
  initialize(storage);
  assert.equal(referencesFor(storage, '网购的鞋要退货，怎么处理？')[0].title, '快递寄件与退货');
  storage.setItem('library', JSON.stringify(Array.from({ length: 6 }, (_, index) => ({
    id: String(index), title: '论文格式' + index, note: '内容'.repeat(2000), url: ''
  }))));
  const matches = referencesFor(storage, '论文格式要求');
  assert.equal(matches.length, 3);
  assert.ok(matches.every(item => item.excerpt.length < 700));
});

test('资料库损坏时跳过检索并保留原始数据', () => {
  const storage = makeStorage();
  const { initialize, referencesFor } = window.LibraryKnowledge;
  storage.setItem('library', '{错误的原始数据');
  assert.throws(() => initialize(storage), { name: 'SyntaxError' });
  assert.equal(JSON.stringify(referencesFor(storage, '购物清单')), '[]');
  assert.equal(storage.getItem('library'), '{错误的原始数据');
});
