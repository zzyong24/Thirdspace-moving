function g(n) {
  try {
    return new TextDecoder("utf-8").decode(n);
  } catch {
    return null;
  }
}
function A(n) {
  try {
    if (!n || n.length < 20) return null;
    const t = new DataView(n.buffer, n.byteOffset, n.byteLength);
    if (t.getUint32(0, !0) !== 1179937895) return null;
    const e = Math.min(t.getUint32(8, !0), n.byteLength);
    let r = 12;
    for (; r + 8 <= e;) {
      const l = t.getUint32(r, !0),
        E = t.getUint32(r + 4, !0),
        s = r + 8,
        i = s + l;
      if (i > e) return null;
      if (E === 1313821514) {
        const a = g(n.subarray(s, i));
        if (a == null) return null;
        const c = JSON.parse(a.trim()),
          f = (Array.isArray(c.animations) ? c.animations : []).map(
            (u, _) =>
              (u && typeof u == "object" ? String(u.name ?? "").trim() : "") ||
              `动画${_ + 1}`,
          ),
          h = Array.isArray(c.skins) && c.skins.length > 0;
        return { animationNames: f, hasSkin: h };
      }
      r = i;
    }
    return null;
  } catch {
    return null;
  }
}
function H(n) {
  try {
    if (!n) return null;
    const t = atob(n),
      o = new Uint8Array(t.length);
    for (let e = 0; e < t.length; e++) o[e] = t.charCodeAt(e);
    return A(o);
  } catch {
    return null;
  }
}
export { H as inspectGlbBase64, A as inspectGlbBytes };
