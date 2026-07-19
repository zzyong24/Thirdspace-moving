// 文档抽文本:docx(Word)→ 纯文本落盘,给 codex 读剧本/文稿用(对齐 ShotFun 的 docx 剧本导入)。
// docx 本质是 zip:用 Windows 自带 bsdtar(tar.exe)解出 word/document.xml,剥 XML 标签还原段落。
// 零依赖、零付费、纯本地。pdf 暂不支持(无内置解析器,如实报错引导用户转存)。
//
// 用法: node extract-doc.mjs --in "<输入.docx>" --out "<输出.txt>"
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, extname } from "node:path";
import { spawnSync } from "node:child_process";

function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : d; }
const inFile = arg("in");
const outFile = arg("out");
if (!inFile || !outFile) { console.error("用法: node extract-doc.mjs --in <输入.docx> --out <输出.txt>"); process.exit(2); }
if (!existsSync(inFile)) { console.error(`✗ 输入文件不存在: ${inFile}`); process.exit(1); }

const ext = extname(inFile).toLowerCase();
if (ext === ".pdf") { console.error("✗ 暂不支持 pdf 解析:请在 Word/WPS 里另存为 .docx 或 .txt 再导入"); process.exit(1); }
if (ext !== ".docx") { console.error(`✗ 只支持 .docx(收到 ${ext || "无后缀"});纯文本文件直接读即可,无需本工具`); process.exit(1); }

const tmp = mkdtempSync(join(tmpdir(), "docx-"));
try {
  // Windows 10+ 自带 tar = bsdtar,可直接解 zip 容器。★两个坑:
  // ①必须用 System32 的 bsdtar(PATH 里可能是 Git 的 GNU tar,不认 zip);
  // ②先拷成临时无冒号路径再相对解(bsdtar 把 "C:" 当远程主机)。
  const tarExe = process.platform === "win32" ? join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar";
  copyFileSync(inFile, join(tmp, "in.docx"));
  const r = spawnSync(tarExe, ["-xf", "in.docx", "word/document.xml"], { encoding: "utf8", cwd: tmp });
  const docXml = join(tmp, "word", "document.xml");
  if (r.status !== 0 || !existsSync(docXml)) {
    console.error("✗ 解包失败(文件可能不是有效 docx,或被加密):" + (r.stderr || "").slice(0, 200));
    process.exit(1);
  }
  const xml = readFileSync(docXml, "utf8");
  // 段落级还原:</w:p> → 换行;<w:tab/> → 制表;<w:br/> → 换行;其余标签剥掉;XML 实体还原
  const text = xml
    .replace(/<w:tab[^>]*\/>/g, "\t")
    .replace(/<w:br[^>]*\/>/g, "\n")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!text) { console.error("✗ 解析结果为空(文档可能只有图片/表格,或格式异常)"); process.exit(1); }
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, text, "utf8");
  console.log(`✅ 已抽取 ${text.length} 字 → ${outFile}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
