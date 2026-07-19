# Windows 文件写入规则（强制）

当前软件运行在 Windows PowerShell。直接执行 `codex.exe --codex-run-as-apply-patch $patch` 会让补丁中的双引号在原生参数转义时丢失，可能把合法 JavaScript、JSON 或提示词写坏。

凡是需要用 `*** Begin Patch` 补丁创建、更新、移动或删除项目内文件时，必须使用下面的安全入口，不得直接调用 `codex.exe --codex-run-as-apply-patch`，也不得为了绕过问题把源码双引号擅自改成单引号：

```powershell
$patch = @'
*** Begin Patch
*** Update File: 相对路径
@@
-旧内容
+新内容
*** End Patch
'@
$encodedPatch = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($patch))
$encodedPatch | & $env:SHOTFUN_NODE_EXE $env:SHOTFUN_PATCH_HELPER --base64-stdin
if ($LASTEXITCODE -ne 0) { throw "安全补丁写入失败" }
```

- 补丁文件路径必须相对当前项目工作目录，不能写绝对路径或越过项目目录。
- 保持原本应有的单双引号、中文、反引号、模板字符串和多行格式，不得因为命令行转义而改写内容。
- 大段文件同样走这个入口；补丁正文通过标准输入传递，不受 Windows 原生命令行长度限制。
- 修改后再运行对应校验命令。若补丁报上下文不匹配，应重新读取目标文件后生成精确补丁，不得改用不安全入口。
