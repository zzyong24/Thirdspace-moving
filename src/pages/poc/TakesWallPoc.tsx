/**
 * T-020 HARD-005 PoC：产物墙（Takes Wall）滚动性能验证。
 *
 * 仅 dev 构建可达（App.tsx 用 import.meta.env.DEV 守卫）。
 * 例外说明：本页直接 import `convertFileSrc`（asset protocol URL 转换），
 * 不经 src/api/index.ts —— 该约定针对 invoke 命令通道；本页是实验代码，不进产品。
 *
 * 数据：500 镜 × 3 take = 1500 条，媒体循环引用 4 个本地 2s 480×864 mp4
 * （poc/takes-wall/media/，由 gen-media.mjs 生成），经 Tauri asset protocol 加载
 * —— 与真实产物墙同一条加载路径。
 *
 * 变体：
 *   A  全部 <video preload="metadata">，overscan 4
 *   B  <img poster> + hover 换 <video>（同屏播放 ≤3），overscan 4
 *   C  同 B，overscan 1（overscan 调优）
 *   D  同 C，且滚动期间强制保持 3 个 <video> 在播（模拟 hover 播放的最坏情形）
 *
 * 测量：rAF 帧率采样（程序化匀速滚动 30s，1200px/s），p50/p95/最长帧，
 * 结果 POST 到 collector（127.0.0.1:4519）并同屏显示。
 * 启动：VITE_POC=takes-wall pnpm tauri dev（自动跑全部变体；URL 加 ?manual 手动）。
 */
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { useVirtualizer } from "@tanstack/react-virtual";

// ---------- 数据 ----------

const SHOT_COUNT = 500;
const TAKES_PER_SHOT = 3;
const MEDIA_NAMES = ["take-a", "take-b", "take-c", "take-d"];
const MEDIA_DIR =
  (import.meta.env.VITE_POC_MEDIA_DIR as string | undefined) ?? "";

interface TakeItem {
  id: string;
  shotIdx: number;
  takeIdx: number;
  videoUrl: string;
  posterUrl: string;
}

function buildTakes(): TakeItem[][] {
  const media = MEDIA_NAMES.map((n) => ({
    video: convertFileSrc(`${MEDIA_DIR}/${n}.mp4`),
    poster: convertFileSrc(`${MEDIA_DIR}/${n}.jpg`),
  }));
  const shots: TakeItem[][] = [];
  for (let s = 0; s < SHOT_COUNT; s++) {
    const row: TakeItem[] = [];
    for (let t = 0; t < TAKES_PER_SHOT; t++) {
      const m = media[(s * TAKES_PER_SHOT + t) % media.length];
      row.push({
        id: `s${s}-t${t}`,
        shotIdx: s,
        takeIdx: t,
        videoUrl: m.video,
        posterUrl: m.poster,
      });
    }
    shots.push(row);
  }
  return shots;
}

// ---------- 变体 ----------

type CellMode = "video" | "img";

interface Variant {
  id: string;
  label: string;
  cellMode: CellMode;
  overscan: number;
  forcePlaying: number; // 滚动期间强制在播的视频数（模拟 hover 播放最坏情形）
}

const VARIANTS: Variant[] = [
  {
    id: "A-video-metadata",
    label: "A：全部 <video preload=metadata>，overscan 4",
    cellMode: "video",
    overscan: 4,
    forcePlaying: 0,
  },
  {
    id: "B-img-poster",
    label: "B：<img 封面> + hover 换 <video>，overscan 4",
    cellMode: "img",
    overscan: 4,
    forcePlaying: 0,
  },
  {
    id: "C-img-overscan1",
    label: "C：B + overscan 调优（overscan 1）",
    cellMode: "img",
    overscan: 1,
    forcePlaying: 0,
  },
  {
    id: "D-img-3playing",
    label: "D：C + 滚动中恒有 3 个视频在播（最坏情形）",
    cellMode: "img",
    overscan: 1,
    forcePlaying: 3,
  },
];

// ---------- 帧率采样 ----------

interface FpsStats {
  frames: number;
  avgFps: number;
  p50Fps: number;
  p95FrameMs: number;
  p95Fps: number;
  worstFrameMs: number;
  jankFramesOver33ms: number;
  jankPct: number;
}

function summarize(deltas: number[]): FpsStats {
  const sorted = [...deltas].sort((a, b) => a - b);
  const q = (p: number) =>
    sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  const mean = deltas.reduce((a, b) => a + b, 0) / deltas.length;
  const jank = deltas.filter((d) => d > 33.4).length;
  return {
    frames: deltas.length,
    avgFps: round(1000 / mean),
    p50Fps: round(1000 / q(0.5)),
    p95FrameMs: round(q(0.95)),
    p95Fps: round(1000 / q(0.95)),
    worstFrameMs: round(sorted[sorted.length - 1]),
    jankFramesOver33ms: jank,
    jankPct: round((jank / deltas.length) * 100),
  };
}

const round = (n: number) => Math.round(n * 10) / 10;

/** 程序化匀速滚动 + rAF 帧间隔采样。返回帧间隔数组（ms）。 */
function runScrollTest(
  el: HTMLElement,
  durationMs: number,
  speedPxPerSec: number,
  onTick?: (elapsedMs: number) => void,
): Promise<number[]> {
  return new Promise((resolve) => {
    const deltas: number[] = [];
    const maxScroll = el.scrollHeight - el.clientHeight;
    let start = -1;
    let last = -1;
    function frame(now: number) {
      if (start < 0) {
        start = now;
        last = now;
        requestAnimationFrame(frame);
        return;
      }
      deltas.push(now - last);
      last = now;
      const elapsed = now - start;
      el.scrollTop = ((elapsed / 1000) * speedPxPerSec) % maxScroll;
      onTick?.(elapsed);
      if (elapsed < durationMs) {
        requestAnimationFrame(frame);
      } else {
        resolve(deltas);
      }
    }
    requestAnimationFrame(frame);
  });
}

/** 空转基线：不滚动，纯 rAF 2s，得到本机 WKWebView 的刷新率上限。 */
function runIdleBaseline(durationMs = 2000): Promise<number[]> {
  return new Promise((resolve) => {
    const deltas: number[] = [];
    let start = -1;
    let last = -1;
    function frame(now: number) {
      if (start < 0) {
        start = now;
        last = now;
        requestAnimationFrame(frame);
        return;
      }
      deltas.push(now - last);
      last = now;
      if (now - start < durationMs) requestAnimationFrame(frame);
      else resolve(deltas);
    }
    requestAnimationFrame(frame);
  });
}

async function postResult(path: string, data: unknown) {
  try {
    await fetch(`http://127.0.0.1:4519${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
  } catch {
    // collector 未起时静默，结果仍在屏上
  }
}

// ---------- 单元格 ----------

const MEDIA_W = 180;
const MEDIA_H = 320; // 480×864 → 9:16

const cellStyle: CSSProperties = {
  width: MEDIA_W,
  height: MEDIA_H,
  objectFit: "cover",
  borderRadius: 8,
  background: "#1a1a1a",
  display: "block",
};

const TakeCell = memo(function TakeCell({
  take,
  mode,
  playing,
  onHoverStart,
  onHoverEnd,
}: {
  take: TakeItem;
  mode: CellMode;
  playing: boolean;
  onHoverStart: (id: string) => void;
  onHoverEnd: (id: string) => void;
}) {
  const showVideo = mode === "video" || playing;
  return (
    <div
      style={{ width: MEDIA_W }}
      onMouseEnter={() => mode === "img" && onHoverStart(take.id)}
      onMouseLeave={() => mode === "img" && onHoverEnd(take.id)}
    >
      {showVideo ? (
        <video
          src={playing ? take.videoUrl : `${take.videoUrl}#t=0.1`}
          poster={take.posterUrl}
          preload={playing ? "auto" : "metadata"}
          autoPlay={playing}
          loop={playing}
          muted
          playsInline
          style={cellStyle}
        />
      ) : (
        <img src={take.posterUrl} alt={take.id} style={cellStyle} />
      )}
      <div style={{ fontSize: 11, color: "#888", padding: "2px 0" }}>
        take {take.takeIdx + 1}
        {playing ? " ▶" : ""}
      </div>
    </div>
  );
});

// ---------- 页面 ----------

const ROW_HEIGHT = 380;
const SCROLL_SPEED = 1200; // px/s
const TEST_DURATION_MS = 30_000;

export default function TakesWallPoc() {
  const shots = useMemo(buildTakes, []);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [variant, setVariant] = useState<Variant>(VARIANTS[0]);
  const [playingIds, setPlayingIds] = useState<Set<string>>(new Set());
  const playingQueue = useRef<string[]>([]);
  const [status, setStatus] = useState("就绪");
  const [results, setResults] = useState<
    { variantId: string; stats: FpsStats }[]
  >([]);
  const running = useRef(false);

  const virtualizer = useVirtualizer({
    count: SHOT_COUNT,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: variant.overscan,
  });

  // hover 播放管理：同屏 ≤3，FIFO 淘汰
  const hoverStart = useCallback((id: string) => {
    setPlayingIds((prev) => {
      const next = new Set(prev);
      playingQueue.current.push(id);
      next.add(id);
      while (next.size > 3) {
        const evict = playingQueue.current.shift();
        if (evict) next.delete(evict);
      }
      return next;
    });
  }, []);
  const hoverEnd = useCallback((id: string) => {
    setPlayingIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      playingQueue.current = playingQueue.current.filter((x) => x !== id);
      return next;
    });
  }, []);

  // 变体 D：滚动期间每 2s 把视口前 3 行的第 1 个 take 置为在播
  const forcePlayTick = useCallback(() => {
    const items = virtualizer.getVirtualItems();
    const ids = items
      .slice(0, variant.forcePlaying)
      .map((it) => `s${it.index}-t0`);
    setPlayingIds(new Set(ids));
  }, [virtualizer, variant.forcePlaying]);

  const runVariant = useCallback(
    async (v: Variant): Promise<FpsStats> => {
      setVariant(v);
      setPlayingIds(new Set());
      playingQueue.current = [];
      const el = scrollRef.current!;
      el.scrollTop = 0;
      // 等渲染/媒体请求安定
      await sleep(2500);
      let lastForceTick = 0;
      const deltas = await runScrollTest(
        el,
        TEST_DURATION_MS,
        SCROLL_SPEED,
        v.forcePlaying > 0
          ? (elapsed) => {
              if (elapsed - lastForceTick > 2000) {
                lastForceTick = elapsed;
                forcePlayTick();
              }
            }
          : undefined,
      );
      return summarize(deltas);
    },
    [forcePlayTick],
  );

  const runAll = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setResults([]);
    setStatus("空转基线采样中…");
    const baseline = summarize(await runIdleBaseline());
    await postResult("/result", {
      variantId: "idle-baseline",
      env: envInfo(),
      stats: baseline,
    });
    const collected: { variantId: string; stats: FpsStats }[] = [
      { variantId: "idle-baseline", stats: baseline },
    ];
    setResults([...collected]);
    for (const v of VARIANTS) {
      setStatus(`测试中：${v.label}（30s 匀速滚动）`);
      const stats = await runVariant(v);
      collected.push({ variantId: v.id, stats });
      setResults([...collected]);
      await postResult("/result", {
        variantId: v.id,
        label: v.label,
        config: {
          overscan: v.overscan,
          cellMode: v.cellMode,
          forcePlaying: v.forcePlaying,
          rowHeight: ROW_HEIGHT,
          scrollSpeedPxS: SCROLL_SPEED,
          durationMs: TEST_DURATION_MS,
          shotCount: SHOT_COUNT,
          takesPerShot: TAKES_PER_SHOT,
        },
        stats,
      });
      setPlayingIds(new Set());
      await sleep(1500);
    }
    setStatus("全部完成 ✅（结果已 POST 到 collector）");
    await postResult("/done", { at: Date.now() });
    running.current = false;
  }, [runVariant]);

  // 诊断探针：定位页面重载/崩溃原因（只挂一次）
  useEffect(() => {
    const nav = performance.getEntriesByType(
      "navigation",
    )[0] as PerformanceNavigationTiming | undefined;
    postResult("/log", {
      event: "mount",
      navType: nav?.type,
      sinceLoadMs: Math.round(performance.now()),
    });
    // 捕获 vite client 的 console 输出（确认 reload 是否来自 HMR 断线重连）
    for (const level of ["log", "info", "warn", "error", "debug"] as const) {
      const orig = console[level].bind(console);
      console[level] = (...args: unknown[]) => {
        try {
          const s = args.map(String).join(" ");
          if (s.includes("[vite]")) {
            postResult("/log", { event: `console.${level}`, msg: s });
          }
        } catch {
          /* ignore */
        }
        orig(...args);
      };
    }
    const onErr = (e: ErrorEvent) =>
      postResult("/log", { event: "window.error", msg: String(e.message) });
    const onRej = (e: PromiseRejectionEvent) =>
      postResult("/log", {
        event: "unhandledrejection",
        msg: String(e.reason),
      });
    const onHide = () => {
      try {
        fetch("http://127.0.0.1:4519/log", {
          method: "POST",
          keepalive: true,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ event: "pagehide" }),
        });
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("error", onErr);
    window.addEventListener("unhandledrejection", onRej);
    window.addEventListener("pagehide", onHide);
    // 心跳：报告可见性与 rAF 是否在跑（诊断窗口遮挡/锁屏导致 rAF 挂起）
    let rafTicks = 0;
    let rafId = 0;
    const tick = () => {
      rafTicks++;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    const hb = setInterval(() => {
      postResult("/log", {
        event: "heartbeat",
        visibility: document.visibilityState,
        hasFocus: document.hasFocus(),
        rafTicksLast5s: rafTicks,
      });
      rafTicks = 0;
    }, 5000);
    return () => {
      clearInterval(hb);
      cancelAnimationFrame(rafId);
      window.removeEventListener("error", onErr);
      window.removeEventListener("unhandledrejection", onRej);
      window.removeEventListener("pagehide", onHide);
    };
  }, []);

  // 自动模式：VITE_POC 启动且 URL 不带 ?manual
  useEffect(() => {
    if (!window.location.search.includes("manual")) {
      const t = setTimeout(runAll, 3000);
      return () => clearTimeout(t);
    }
  }, [runAll]);

  return (
    <div
      style={{
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        background: "#0f0f10",
        color: "#e5e5e5",
        fontFamily: "system-ui",
      }}
    >
      <header style={{ padding: "8px 16px", borderBottom: "1px solid #333" }}>
        <strong>T-020 HARD-005 PoC — 产物墙 500 镜 × 3 take</strong>
        <span style={{ marginLeft: 12, color: "#facc15" }}>{status}</span>
        <span style={{ marginLeft: 12, color: "#888" }}>
          当前变体：{variant.label}
        </span>
        <button
          type="button"
          onClick={runAll}
          style={{ marginLeft: 12, padding: "2px 10px" }}
        >
          重新跑全部
        </button>
        {results.length > 0 && (
          <table style={{ fontSize: 11, marginTop: 6, color: "#aaa" }}>
            <tbody>
              {results.map((r) => (
                <tr key={r.variantId}>
                  <td style={{ paddingRight: 10 }}>{r.variantId}</td>
                  <td style={{ paddingRight: 10 }}>
                    avg {r.stats.avgFps} / p50 {r.stats.p50Fps} / p95{" "}
                    {r.stats.p95Fps} fps
                  </td>
                  <td>
                    worst {r.stats.worstFrameMs}ms, jank{" "}
                    {r.stats.jankFramesOver33ms} ({r.stats.jankPct}%)
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </header>
      <div ref={scrollRef} style={{ flex: 1, overflowY: "auto" }}>
        <div
          style={{
            height: virtualizer.getTotalSize(),
            position: "relative",
          }}
        >
          {virtualizer.getVirtualItems().map((row) => (
            <div
              key={row.key}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${row.start}px)`,
                height: ROW_HEIGHT,
                padding: "8px 16px",
                boxSizing: "border-box",
              }}
            >
              <div style={{ fontSize: 12, color: "#999", marginBottom: 4 }}>
                镜 {String(row.index + 1).padStart(3, "0")}
              </div>
              <div style={{ display: "flex", gap: 12 }}>
                {shots[row.index].map((take) => (
                  <TakeCell
                    key={take.id}
                    take={take}
                    mode={variant.cellMode}
                    playing={playingIds.has(take.id)}
                    onHoverStart={hoverStart}
                    onHoverEnd={hoverEnd}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function envInfo() {
  return {
    ua: navigator.userAgent,
    dpr: window.devicePixelRatio,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    mediaDir: MEDIA_DIR,
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
