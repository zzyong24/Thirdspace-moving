#!/bin/bash
# T-020 PoC 内存采样：WKWebView 的 performance.memory 不可用，改从进程侧采样。
# 采样 manju-studio dev 进程 RSS + 本机所有 WebKit WebContent 进程中 RSS 最大者
# （PoC 期间唯一大负载的 WebContent 即本应用的渲染进程；结果含此近似说明）。
# 复跑：bash poc/takes-wall/mem-sampler.sh > poc/takes-wall/mem.log
while true; do
  ts=$(date +%H:%M:%S)
  app=$(pgrep -x manju-studio | head -1)
  app_rss=0
  if [ -n "$app" ]; then
    app_rss=$(ps -o rss= -p "$app" | tr -d ' ')
  fi
  wk_max=$(ps -axo rss,comm | grep -i "WebKit.WebContent" | sort -rn | head -1 | awk '{print $1}')
  echo "$ts app_rss_kb=${app_rss:-0} max_webcontent_rss_kb=${wk_max:-0}"
  sleep 2
done
