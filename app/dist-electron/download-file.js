/**
 * downloadToFile —— 从 main.ts 抽出的独立模块(P0-B3 · 2026-07-05·盲点审查报告)。
 *
 * 拆出的唯一目的:让 vitest 能起真实 http/https 服务器打行为钉——测「入口非 https 拒 /
 * 3xx 重定向到 http 拒 / redirects>3 拒 / 200 正常下载写盘」;不再靠 grep 源码字符串。
 *
 * 修法(与被替换的旧函数逐字对齐,唯一变动=历史注释里说明的两条):
 *   ① 入口 + 每次递归都过 isHttpsUrl(url) —— 非 https 立即 reject('拒绝非 https 下载(含重定向后)');
 *   ② redirects 上限 5 → 3(合法上游 302 链一般 ≤2 跳,3 跳给一档冗余)。
 *
 * 其余行为(超时 180s / 200 写盘 / 3xx 走 location / 非 200/3xx 抛 HTTP 码 / on-progress 回推)与旧版逐字一致。
 */
import https from 'node:https';
import { createWriteStream } from 'node:fs';
import { isHttpsUrl } from './security-guards.js';
export function downloadToFile(url, dest, onProgress, redirects = 0) {
    return new Promise((resolve, reject) => {
        if (redirects > 3) {
            reject(new Error('下载重定向过多(上限 3)'));
            return;
        }
        if (!isHttpsUrl(url)) {
            reject(new Error('拒绝非 https 下载(含重定向后)'));
            return;
        }
        const req = https.get(url, (res) => {
            const sc = res.statusCode ?? 0;
            if (sc >= 300 && sc < 400 && res.headers.location) {
                res.resume();
                const next = new URL(res.headers.location, url).toString();
                downloadToFile(next, dest, onProgress, redirects + 1).then(resolve, reject);
                return;
            }
            if (sc !== 200) {
                res.resume();
                reject(new Error(`下载失败 HTTP ${sc}`));
                return;
            }
            const total = parseInt(String(res.headers['content-length'] ?? '0'), 10);
            let got = 0;
            const out = createWriteStream(dest);
            res.on('data', (c) => { got += c.length; if (total > 0)
                onProgress(Math.min(1, got / total)); });
            res.on('error', reject);
            out.on('error', reject);
            out.on('finish', () => out.close(() => resolve()));
            res.pipe(out);
        });
        req.on('error', reject);
        req.setTimeout(180_000, () => req.destroy(new Error('下载超时')));
    });
}
