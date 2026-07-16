function L(n, i) {
  var c;
  if (!n) return { ok: !1, err: "no-previz-spec", msg: "找不到段(段号错?)" };
  const e = (c = n.previzSpec) == null ? void 0 : c.spec,
    r = (e == null ? void 0 : e.actors) ?? [];
  if (!r.length)
    return {
      ok: !1,
      err: "no-previz-spec",
      msg: "本段还没有演员数据——先「生成预演」拿到 actors 再生成动作",
    };
  const o = i ? i.trim() : "";
  if (o) {
    const t = r.find((u) => u.id === o);
    return t
      ? { ok: !0, actor: { id: t.id, name: t.name } }
      : {
          ok: !1,
          err: "actor-not-found",
          msg: `actorId「${o}」不在段内(段内演员:${r.map((u) => u.id).join("、")})`,
        };
  }
  return r.length === 1
    ? { ok: !0, actor: { id: r[0].id, name: r[0].name } }
    : {
        ok: !1,
        err: "need-actor-id",
        msg: `段有 ${r.length} 位演员,请指定 actorId(段内演员:${r.map((t) => `${t.id}${t.name ? `(${t.name})` : ""}`).join("、")})`,
      };
}
function Z(n, i, e) {
  const r = (n || "").replace(/[^A-Za-z0-9_-]/g, "_") || "seg",
    o = (i || "").replace(/[^A-Za-z0-9_-]/g, "_") || "A1",
    c = `fanzi_${r}_${o}_${e}`,
    t = `previz/motions/${r}_${o}_${e}.glb`;
  return { outDirName: c, glbRel: t };
}
function v(n, i) {
  const e = n.replace(/[\\/]+$/, ""),
    r = i.replace(/^[\\/]+/, "");
  return `${e}/${r}`;
}
async function O(n) {
  var x, I, N, P, y, M;
  const i = (a) => {
      var s;
      return (s = n.onNote) == null ? void 0 : s.call(n, a);
    },
    {
      segId: e,
      actorId: r,
      promptEn: o,
      projectRoot: c,
      result: t,
      hasVideoSegments: u,
      onPatch: g,
    } = n;
  if (!c)
    return {
      ok: !1,
      stage: "env",
      error: "工程还没有本地目录——先保存/打开工程再试",
    };
  if (!o || !o.trim())
    return {
      ok: !1,
      stage: "env",
      error:
        '动作描述为空(请写一句英文,如 "a woman hesitantly reaches out her hand then pulls it back")',
    };
  const f = (x = window.fanzi) == null ? void 0 : x.motion,
    l = (I = window.fanzi) == null ? void 0 : I.blender;
  if (!f || !l)
    return {
      ok: !1,
      stage: "env",
      error: "桌面端 motion/blender 桥不可用(需桌面版·或旧版打包件不含桥)",
    };
  const d = await f.detect();
  if (!d.ok)
    return {
      ok: !1,
      stage: "env",
      error: `MoMask 未装:${d.error || "装到 D:\\ClaudeConfig\\tools\\momask 或设 FANZI_MOMASK_DIR"}(暂开发者功能·质量为白模预演级)`,
    };
  if (!(await l.detect()).ok)
    return {
      ok: !1,
      stage: "env",
      error:
        "未检测到 Blender(去「设置→3D 预演」一键下载便携版·或设 FANZI_BLENDER_EXE)",
    };
  const w =
      (N = u ? t.videoSegments : t.groups) == null
        ? void 0
        : N.find((a) => a.groupId === e),
    h = L(w, r);
  if (!h.ok) return { ok: !1, stage: "env", error: h.msg };
  const m = h.actor;
  let _ = "";
  try {
    const s = await fetch("fanzi-asset://app/previz-anim/manifest.json");
    if (s.ok) {
      const p = await s.json(),
        A = Array.isArray(p.characters) ? p.characters[0] : null,
        S = A && typeof A.file == "string" ? A.file : "";
      S && (_ = await F(c, S));
    }
  } catch (a) {
    return {
      ok: !1,
      stage: "env",
      error: `拉 previz-anim manifest 失败:${(a == null ? void 0 : a.message) || a}(设置里落位过白模素材吗?)`,
    };
  }
  if (!_)
    return {
      ok: !1,
      stage: "env",
      error:
        "previz-anim/manifest.json 无 characters 或首项 file 缺失——先在设置里落位白模素材",
    };
  const D = Date.now(),
    { outDirName: R, glbRel: C } = Z(e, m.id, D);
  i(`${e}:MoMask 生成动作(热启 10s·冷启 40s)…`);
  const k = await f.generate({ promptEn: o, outDirName: R });
  if (!k.ok) return { ok: !1, stage: "infer", error: `推理失败:${k.error}` };
  const E = k.bvhPath,
    z = v(c, C);
  try {
    await ((M =
      (y = (P = window.fanzi) == null ? void 0 : P.fs) == null
        ? void 0
        : y.mkdir) == null
      ? void 0
      : M.call(y, v(c, "previz/motions")));
  } catch {}
  i(
    `${e}:Blender 无头 retarget 到白模(rest pose 补偿+20→24fps 重采样·约 30s)…`,
  );
  const B = await f.retarget({ bvhPath: E, ualGlbPath: _, outGlbPath: z });
  if (!B.ok)
    return {
      ok: !1,
      stage: "retarget",
      error: `retarget 失败:${B.error}(BVH 已在磁盘·可手动跑:${E})`,
    };
  try {
    const a = (s) => {
      if (s.groupId !== e || !s.previzSpec) return s;
      const p = s.previzSpec.spec ?? {},
        S = (Array.isArray(p.actors) ? p.actors : []).map(($) =>
          $ && typeof $ == "object" && $.id === m.id
            ? { ...$, customAnimGlb: { localPath: z, at: D } }
            : $,
        ),
        G = { ...p, actors: S };
      return { ...s, previzSpec: { ...s.previzSpec, spec: G, at: D } };
    };
    if (u) {
      const s = (t.videoSegments ?? []).map(a);
      g({ videoSegments: s }, { videoSegments: t.videoSegments });
    } else {
      const s = (t.groups ?? []).map(a);
      g({ groups: s }, { groups: t.groups });
    }
  } catch (a) {
    return {
      ok: !1,
      stage: "writeback",
      error: `写回失败:${(a == null ? void 0 : a.message) || a}(GLB 已在:${z})`,
    };
  }
  return {
    ok: !0,
    actorId: m.id,
    glbLocalPath: z,
    bvhPath: E,
    framesN: k.framesN,
    message: `✓ 已给演员 ${m.id}${m.name ? `(${m.name})` : ""} 挂上生成的动作(${k.framesN} 帧·20→24fps)——重出预演时该演员整段播这个 clip`,
  };
}
async function F(n, i) {
  var g;
  const e = (g = window.fanzi) == null ? void 0 : g.fs;
  if (!e) throw new Error("fs 桥不可用");
  const r = v(n, "previz/motions/_ual");
  await e.mkdir(r);
  const o = /\.gltf$/i.test(i),
    c = i,
    t = v(n, `previz/motions/_ual/${c.split("/").pop()}`);
  if (!(await e.exists(t))) {
    const f = `fanzi-asset://app/previz-anim/${c}`,
      l = await fetch(f);
    if (!l.ok) throw new Error(`拉白模素材失败(${l.status}):${f}`);
    const d = await l.arrayBuffer(),
      b = j(d);
    if (!(await e.writeBinary(t, b))) throw new Error(`白模素材写盘失败:${t}`);
  }
  if (o) {
    const f = c.replace(/\.gltf$/i, ".bin"),
      l = v(n, `previz/motions/_ual/${f.split("/").pop()}`);
    if (!(await e.exists(l))) {
      const b = `fanzi-asset://app/previz-anim/${f}`,
        w = await fetch(b);
      if (w.ok) {
        const h = await w.arrayBuffer(),
          m = j(h);
        await e.writeBinary(l, m);
      }
    }
  }
  return t;
}
function j(n) {
  const i = new Uint8Array(n);
  let e = "";
  const r = 8192;
  for (let o = 0; o < i.length; o += r)
    e += String.fromCharCode.apply(null, Array.from(i.subarray(o, o + r)));
  return btoa(e);
}
export {
  Z as buildMotionPaths,
  O as generateMotionForActor,
  L as pickTargetActor,
};
