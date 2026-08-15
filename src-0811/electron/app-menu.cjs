function buildApplicationMenuTemplate({ platform = process.platform, appName = "媒措Moving" } = {}) {
  if (platform !== "darwin") return null;

  return [
    {
      label: appName,
      submenu: [
        { role: "about", label: `关于 ${appName}` },
        { type: "separator" },
        { role: "services", label: "服务" },
        { type: "separator" },
        { role: "hide", label: `隐藏 ${appName}` },
        { role: "hideOthers", label: "隐藏其他" },
        { role: "unhide", label: "全部显示" },
        { type: "separator" },
        { role: "quit", label: `退出 ${appName}` },
      ],
    },
    {
      label: "编辑",
      submenu: [
        { role: "undo", label: "撤销" },
        { role: "redo", label: "重做" },
        { type: "separator" },
        { role: "cut", label: "剪切" },
        { role: "copy", label: "复制" },
        { role: "paste", label: "粘贴" },
        { role: "selectAll", label: "全选" },
      ],
    },
    {
      label: "窗口",
      submenu: [
        { role: "minimize", label: "最小化" },
        { role: "zoom", label: "缩放" },
        { type: "separator" },
        { role: "front", label: "前置全部窗口" },
      ],
    },
  ];
}

function installApplicationMenu({ Menu, platform = process.platform, appName = "媒措Moving" } = {}) {
  if (!Menu || typeof Menu.setApplicationMenu !== "function") {
    throw new TypeError("Electron Menu is required");
  }
  const template = buildApplicationMenuTemplate({ platform, appName });
  if (!template) {
    Menu.setApplicationMenu(null);
    return null;
  }
  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
  return menu;
}

module.exports = { buildApplicationMenuTemplate, installApplicationMenu };
