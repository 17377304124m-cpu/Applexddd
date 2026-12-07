(function (root) {
  'use strict';

  var labels = Object.freeze({
    system: '跟随系统',
    light: '白色',
    dark: '黑色',
    indigo: '深雾靛蓝',
    parchment: '羊皮纸米',
    cobalt: '骄阳黄',
    signal: '冷感纸白',
    botanical: '草木鲜绿'
  });

  function isValid(value) {
    return typeof value === 'string' && Object.prototype.hasOwnProperty.call(labels, value);
  }

  function apply(value, prefersDark) {
    var theme = isValid(value) ? value : 'system';
    var page = root.document.documentElement;
    page.dataset.theme = theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme;
    root.document.querySelector('meta[name="theme-color"]').content =
      root.getComputedStyle(page).getPropertyValue('--bg').trim();
  }

  var api = { labels: labels, isValid: isValid, apply: apply };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AppTheme = api;
})(typeof window === 'object' ? window : globalThis);
