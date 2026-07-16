import { useState } from "react";

import type { ProjectSummary } from "./api";
import { HomePage } from "./pages/home/HomePage";
import { WorkbenchShell } from "./pages/shell/WorkbenchShell";

/**
 * App 顶层路由：轻量自研 state 路由（决策记录见 pages/shell/WorkbenchShell.tsx
 * 文件头注释）——首页（PAGE-001）⇄ 工作台（PAGE-002），不引入 react-router。
 */
type View =
  | { type: "home" }
  | { type: "workbench"; project: ProjectSummary };

function App() {
  const [view, setView] = useState<View>({ type: "home" });

  if (view.type === "workbench") {
    return (
      <WorkbenchShell
        project={view.project}
        onBackHome={() => setView({ type: "home" })}
      />
    );
  }
  return <HomePage onOpened={(project) => setView({ type: "workbench", project })} />;
}

export default App;
