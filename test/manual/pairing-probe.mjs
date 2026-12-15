import http from 'node:http';
import { createPocketProxy } from '../../lib/proxy.mjs';

const up = http.createServer((req, res) => { res.writeHead(200); res.end('HOST-OK ' + req.method + ' ' + req.url); });
await new Promise(r => up.listen(0, '127.0.0.1', r));

const proxy = await createPocketProxy({
  port: 0, host: '0.0.0.0',
  upstream: { host: '127.0.0.1', port: up.address().port },
  auth: {
    getToken: () => 'PIN123456',
    isProtected: (host) => !(host === '127.0.0.1' || host === 'localhost' || host.startsWith('127.')),
    sessionKey: 'k',
  },
  injectHtml: '',
});

// 用原始 http 请求，把 Host 头改成「局域网 IP」，模拟手机经局域网连代理
function rawProbe(method, path, hostHeader, headers = {}) {
  return new Promise((resolve) => {
    const req = http.request({
      host: '127.0.0.1', port: proxy.port, path, method,
      headers: { host: hostHeader, ...headers },
    }, (res) => { res.resume(); res.on('end', () => resolve(`${method} ${path} [Host=${hostHeader}] → ${res.statusCode}`)); });
    req.on('error', (e) => resolve(`${method} ${path} [Host=${hostHeader}] → ERR ${e.message}`));
    req.end();
  });
}

const LAN = '192.168.1.50';
console.log('— 手机经局域网 IP 连代理、无 PIN cookie —');
console.log(await rawProbe('GET', '/pairing/client.js', LAN));
console.log(await rawProbe('POST', '/pairing/request', LAN, { 'content-type': 'application/json' }));
console.log(await rawProbe('GET', '/', LAN, { accept: 'text/html' }));

console.log('— 手机带 PIN cookie 的对照 —');
const loginRes = await new Promise((resolve) => {
  const r = http.request({ host: '127.0.0.1', port: proxy.port, path: '/pocket-login', method: 'POST', headers: { host: LAN, 'content-type': 'application/x-www-form-urlencoded' } }, (res) => { res.resume(); res.on('end', () => resolve({ status: res.statusCode, setCookie: res.headers['set-cookie'] })); });
  r.end(new URLSearchParams({ token: 'PIN123456' }).toString());
});
const sc = loginRes.setCookie?.[0];
console.log('login →', loginRes.status, sc ? 'cookie:' + sc.slice(0, 40) : '(no cookie)');
const cookie = sc ? sc.split(';')[0] : '';
if (cookie) console.log(await rawProbe('POST', '/pairing/request', LAN, { 'content-type': 'application/json', cookie }));

await proxy.close();
await new Promise(r => up.close(r));
