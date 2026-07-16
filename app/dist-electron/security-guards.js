/**
 * 主进程安全守卫小纯函数集(P0 止血刀 · 2026-07-05)。
 *
 * 拆到独立模块的唯一原因:让 vitest 能对"扩展名黑名单/UNC 判定/私网 hostname 判定/https 强制"
 * 这类决策纯函数直接下手写行为钉,而不必启动 Electron。凡是"参数进→bool/枚举出"的
 * 判定都放这里,不含 IPC / fs / net 副作用。
 *
 * 领地(P0-B1/B3/D2/D4/E1/E2 六刀共用):
 *   ① shellOpenPathDenyReason() ────── P0-E1 shell:openPath 扩展名/UNC/file:// 黑名单
 *   ② isHttpsUrl() ──────────────────── P0-B3 downloadToFile 强制 https(含重定向)
 *   ③ ssrfDenyReason() ───────────────── P0-E2 http:request 私网/环回/链路本地/云元数据拦截
 *   ④ encryptedTokenPrefix ─────────── P0-B1 settings.json 敏感段 base64 前缀标记
 *
 * 铁律:fail-open 纪律——新增守卫对合法现行流量零误伤优先于拦截率(私网黑名单严格枚举,
 *   公网 http/https 一律放,用户自配中转站域名不可预知,不做白名单以免误伤)。
 */
// =====================================================================
// P0-E1: shell:openPath 扩展名/UNC/协议黑名单
// =====================================================================
// 大小写不敏感(Windows shell 行为)。
// 命中即拒的可执行/脚本扩展名:双击=直接执行(shell.openPath 语义等同双击)。
const SHELL_OPEN_DENIED_EXTS = new Set([
    '.exe', '.bat', '.cmd', '.ps1', '.msi', '.hta', '.js', '.vbs', '.scr', '.lnk',
]);
/**
 * 判定一个待 shell.openPath 的路径是否应拒绝。
 * @returns null=放行;否则=人话拒因(准备回传渲染端)。
 *
 * 三档拒因(顺序稳定,便于测试):
 *   ① UNC 路径(\\host\share\...) —— 网络共享目录/文件下的 exe 可被投毒。
 *   ② file:// 或其它伪协议 —— openPath 只接绝对路径,伪协议是渲染端逃逸尝试的强信号。
 *   ③ 扩展名黑名单(大小写不敏感)——.exe/.bat/.cmd/.ps1/.msi/.hta/.js/.vbs/.scr/.lnk。
 *
 * 不做:围栏(confineToAllowedRoots)——那是异步 fs 检查,主进程 handler 里另加。
 */
export function shellOpenPathDenyReason(rawPath) {
    if (typeof rawPath !== 'string' || !rawPath.trim())
        return '路径为空';
    const p = rawPath.trim();
    // ① UNC:Windows 上 \\host\share 或 //host/share(斜杠归一化前)。
    if (p.startsWith('\\\\') || p.startsWith('//'))
        return '拒绝打开网络共享路径(UNC)';
    // ② 伪协议:openPath 只吃绝对文件路径;file:// / http:// / javascript: 一律拒。
    //    例外:Windows 盘符(C:\ / D:/)是"字母 + : + 分隔符",不是协议——不能误拒。
    //    判定:协议前缀=两个或以上字母 + : (drive letter 只能一个字符),或"字母 + : + 非路径分隔符/结束"。
    //    合规姿势:如果冒号前只有一个 [A-Za-z](盘符)且冒号后跟 \ 或 / 或字符串末尾,则不算协议。
    if (/^[a-z][a-z0-9+.-]*:/i.test(p)) {
        const isDriveLetter = /^[a-z]:([\\/]|$)/i.test(p);
        if (!isDriveLetter)
            return '拒绝打开非文件路径(含协议前缀)';
    }
    // ③ 扩展名黑名单(大小写不敏感)。取路径末尾 . 之后到末尾的字符,
    //   避免路径含 ".." 段被误判(SHELL_OPEN_DENIED_EXTS 明确以 . 打头)。
    const dot = p.lastIndexOf('.');
    const slash = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'));
    if (dot > slash && dot < p.length - 1) {
        const ext = p.slice(dot).toLowerCase();
        if (SHELL_OPEN_DENIED_EXTS.has(ext))
            return `拒绝打开可执行/脚本类型:${ext}`;
    }
    return null;
}
// =====================================================================
// P0-B3: downloadToFile https 强制(入口 + 重定向递归两处共用)
// =====================================================================
/**
 * 判定一个 URL 是否是 https(严格)。
 * 用途:downloadToFile 入口 + 3xx 重定向递归两处强制,防"https→http 悄悄降级"。
 * true=放行;false=拒(调用方 throw 或返回 error)。
 */
export function isHttpsUrl(rawUrl) {
    if (typeof rawUrl !== 'string' || !rawUrl.trim())
        return false;
    return /^https:\/\//i.test(rawUrl.trim());
}
// =====================================================================
// P0-E2: http:request SSRF 拒判(谨慎档,零误伤优先)
// =====================================================================
// 只拦"私网/环回/链路本地/云元数据"目标——公网 http/https 一律放(用户自配中转站域名不可预知)。
// 例外:主进程自己拉起的 opencode serve 端口对 127.0.0.1 放行(由主进程调用方传入 opencodePort)。
/**
 * 判定一个 IPv4 字符串是否落在私网/环回/链路本地/0.0.0.0 段。
 * IPv6 单独判 ::1 / [::1]。域名(非 IP)一律返回 false(不解析 DNS——DNS 绕过登记为已知边界,不在本刀修)。
 */
export function isPrivateIpv4(host) {
    const s = host.trim().toLowerCase();
    // 严格 IPv4 四段格式(0-255 各 1-3 位数字)
    const m = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (!m)
        return false;
    const a = Number(m[1]);
    const b = Number(m[2]);
    const c = Number(m[3]);
    const d = Number(m[4]);
    if ([a, b, c, d].some((n) => n < 0 || n > 255))
        return false;
    // 0.0.0.0 及 0/8(RFC 保留)
    if (a === 0)
        return true;
    // 127/8(环回,含 127.0.0.1)
    if (a === 127)
        return true;
    // 10/8
    if (a === 10)
        return true;
    // 172.16/12(172.16.0.0 - 172.31.255.255)
    if (a === 172 && b >= 16 && b <= 31)
        return true;
    // 192.168/16
    if (a === 192 && b === 168)
        return true;
    // 169.254/16(链路本地 + 含云元数据 169.254.169.254)
    if (a === 169 && b === 254)
        return true;
    return false;
}
/**
 * hostname 是否是本地/环回代号(非 IP)。
 * 命中即拒:localhost / localhost.localdomain(某些 Linux 发行版兜底)。
 */
export function isLoopbackHostname(host) {
    const s = host.trim().toLowerCase();
    return s === 'localhost' || s === 'localhost.localdomain';
}
/**
 * IPv6 环回判定 —— WHATWG URL 会把 URL 里的 [::1] 存成 hostname="[::1]" 或 "::1"(实现差异)。
 */
export function isIpv6Loopback(host) {
    const s = host.trim().toLowerCase();
    return s === '::1' || s === '[::1]';
}
/**
 * SSRF 拒判(公开导出以便复用):
 *   private/loopback/link-local/云元数据 = 私网 → 拒(返回人话拒因);
 *   公网域名/公网 IP = 放(返回 null)。
 * 例外:opencodeAllow.host==='127.0.0.1' && opencodeAllow.port===urlPort → 放(主进程自身 opencode serve)。
 *
 * ★P1-1 逃生门(2026-07-05·对抗审批 P1):"啊机外部工具"支持本机端点(用户在本机装 n8n@5678 / ComfyUI@8188
 *  / LAN NAS webhook)——用户配置的 endpoint 是数据驱动 URL,源码里 grep 不到,原围栏一刀切拒 → 现行合法流量误伤。
 *  两档逃生:
 *    ① env FANZI_ALLOW_PRIVATE_HTTP=1 → 整个私网段放行(除 169.254/16 云元数据段永远拒,防云上 IAM 泄露);
 *    ② opts.userAllowedPrivateHosts:用户已配置的外部工具 endpoint / providers baseUrl 的 host:port 集
 *       (格式 "host:port" 或 "host"——host 命中即放,不细究端口时可只写 host)。
 *  169.254/16 永远拒(即使 env 开、即使 host 在白名单里)——云元数据不给逃生门,一夫当关。
 *  fail-open 纪律:逃生门只放"用户明确配置过的"或"用户主动开 env 的",不做通配。
 *
 * @param rawUrl 待打的 URL(渲染端传入)
 * @param opencodeAllow 主进程自身拉起的 opencode serve 例外(可选;不传=无例外)
 * @param opts.envAllowPrivate FANZI_ALLOW_PRIVATE_HTTP 是否开启(除 169.254 外整个私网段放行)
 * @param opts.userAllowedPrivateHosts 用户已配置端点的 host:port 白名单集合(小写,e.g. new Set(['127.0.0.1:5678', 'localhost:8188']))
 * @returns null=放行;否则=拒因(供上层构造 HttpResponse.error)。
 */
export function ssrfDenyReason(rawUrl, opencodeAllow, opts) {
    if (typeof rawUrl !== 'string' || !rawUrl.trim())
        return null; // 空 URL 让 fetch 自己报错,不在 SSRF 层挡
    let u;
    try {
        u = new URL(rawUrl);
    }
    catch {
        return null;
    } // 无法解析 URL 让 fetch 自己报错(格式错误 ≠ SSRF)
    // 只判 http/https(其它协议由 fetch 自身拒);ws:// 主进程不主动打
    const proto = u.protocol.toLowerCase();
    if (proto !== 'http:' && proto !== 'https:')
        return null;
    // hostname 已由 URL 解析归一(百分号编码、大小写、末尾点)。
    const host = u.hostname;
    const isPrivate = isPrivateIpv4(host) || isLoopbackHostname(host) || isIpv6Loopback(host);
    if (!isPrivate)
        return null; // 公网 → 一律放
    // ★P1-1 云元数据一夫当关:169.254/16 永远拒——env 开也不放、user 白名单里有也不放。
    //   命中云元数据段(AWS/Azure/GCP metadata endpoint) → 无条件拒,防云上 IAM 泄露。
    const isCloudMetadata = /^169\.254\./.test(host);
    // 私网命中:先看是否落在 opencode 例外(严格三条件:host + 端口 + 协议 http)。
    if (opencodeAllow && host === opencodeAllow.host) {
        const p = u.port ? Number(u.port) : proto === 'https:' ? 443 : 80;
        if (p === opencodeAllow.port)
            return null;
    }
    // ★P1-1 逃生门①:FANZI_ALLOW_PRIVATE_HTTP env 开 → 整个私网段放(云元数据除外)。
    if (opts?.envAllowPrivate && !isCloudMetadata)
        return null;
    // ★P1-1 逃生门②:user 白名单里的 host:port 或 host → 放(云元数据除外)。
    //   匹配规则:优先 "host:port" 精确匹配;不带端口时按 "host" 匹配任意端口。
    if (!isCloudMetadata && opts?.userAllowedPrivateHosts && opts.userAllowedPrivateHosts.size > 0) {
        const hostLc = host.toLowerCase();
        const port = u.port ? Number(u.port) : proto === 'https:' ? 443 : 80;
        const hostPort = `${hostLc}:${port}`;
        if (opts.userAllowedPrivateHosts.has(hostPort) || opts.userAllowedPrivateHosts.has(hostLc))
            return null;
    }
    return `拒绝访问私网/环回/链路本地地址:${host}(SSRF 防护)`;
}
// =====================================================================
// P0-B1: settings.json 敏感段 safeStorage 加密的前缀标记
// =====================================================================
// 存盘串形态: "enc1:" + base64(safeStorage.encryptString(明文))
// 读回时按前缀判别:命中前缀=解密;否则=明文(向后兼容,下次写盘时转加密)。
/** 加密标记前缀(v1)。不用花括号/JSON 隔离,只用字符串前缀——简单、不误伤空串。 */
export const ENCRYPTED_TOKEN_PREFIX = 'enc1:';
/**
 * 判定一个字段值是否已被 v1 加密。
 * 只对非空字符串生效;非字符串/空串一律 false。
 */
export function isEncryptedToken(v) {
    return typeof v === 'string' && v.startsWith(ENCRYPTED_TOKEN_PREFIX);
}
