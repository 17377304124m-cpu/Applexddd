'use strict';

// 旧订阅仍引用此地址，保留脚本让浏览器更新时注销提醒组件。
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.registration.unregister()));
