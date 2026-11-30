const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readDocument } = require('./Applexddd_小P多媒体输入_20261130_v1.0.js');

test('读取 UTF-8 文本、CSV、Markdown 和 JSON，保留原文', async () => {
  for (const [filename, content] of Object.entries({
    '会议.TXT': '明天开会\n附件待办', 'data.csv': '姓名,课程\n示例,语文',
    'draft.md': '# 介绍\n这是段落。', 'record.json': '{"name":"课表"}'
  })) {
    assert.equal(await readDocument(new File([content], filename)), content);
  }
});

test('读取有 BOM 的 UTF-16 文本及常见 GB18030 文字', async () => {
  assert.equal(await readDocument(new File([Uint8Array.from([255, 254, 45, 78, 135, 101])], 'utf16.txt')), '中文');
  assert.equal(await readDocument(new File([Uint8Array.from([214, 208, 206, 196])], 'gbk.txt')), '中文');
});

test('不把二进制文件伪装成文本、不处理未知格式，并允许提前取消', async () => {
  await assert.rejects(readDocument(new File([Uint8Array.from([0, 1, 2, 0])], 'fake.txt')), /文字/);
  await assert.rejects(readDocument(new File(['ignored'], 'example.exe')), /格式/);
  const signal = AbortSignal.abort();
  await assert.rejects(readDocument(new File(['取消'], 'test.txt'), signal), { name: 'AbortError' });
});
