(function (root) {
  'use strict';

  const endpoint = 'https://zh.wikipedia.org/w/api.php';
  const unavailable = '中文维基百科暂不可用，请稍后重试。';

  async function search(question, fetcher = root.fetch.bind(root)) {
    const query = question.trim().replace(/^(?:帮我\s*)?(?:联网(?:检索|查找|查一下)?|搜索|查找|查一下)[\s:：,，]*/, '').trim().slice(0, 200);
    if (!query) return [];
    const url = new URL(endpoint);
    url.search = new URLSearchParams({
      action: 'query', generator: 'search', gsrsearch: query, gsrnamespace: '0', gsrlimit: '4',
      prop: 'extracts', exintro: '1', explaintext: '1', exchars: '320', exlimit: '4',
      variant: 'zh-cn', format: 'json', formatversion: '2', origin: '*'
    });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetcher(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!response.ok) throw new Error(unavailable);
      const data = await response.json();
      if (data.error || (!data.query && !data.batchcomplete)) throw new Error(unavailable);
      const pages = data.query?.pages || [];
      return pages.filter(page => Number.isSafeInteger(page.pageid) && page.pageid > 0 && typeof page.title === 'string' && page.title.trim())
        .sort((first, second) => first.index - second.index)
        .slice(0, 4)
        .map(page => ({
          title: page.title.trim().slice(0, 100),
          excerpt: typeof page.extract === 'string' ? page.extract.trim().replace(/\s+/g, ' ').slice(0, 320) : '',
          url: `https://zh.wikipedia.org/?curid=${page.pageid}`
        }));
    } catch {
      throw new Error(controller.signal.aborted ? '联网检索超时，请重试。' : unavailable);
    } finally {
      clearTimeout(timeout);
    }
  }

  function formatSources(sources, includeExcerpts) {
    const escape = value => value.replace(/[\\\[\]<>*_`~]/g, '\\$&');
    if (!sources.length) return '中文维基百科没有找到相关条目。可以换成更具体的人名、地点或主题再试。';
    return '### 联网来源\n\n' + sources.map(({ title, url, excerpt }) => {
      const link = `[${escape(title)}](${url})`;
      return '- ' + link + (includeExcerpts && excerpt ? ' — ' + escape(excerpt) : '');
    }).join('\n') + '\n\n资料来自中文维基百科，按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hans) 使用。';
  }

  const api = { search, formatSources };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatWeb = api;
})(typeof globalThis === 'object' ? globalThis : this);
