import { useState } from "react";
import { ping } from "./api";
import "./App.css";

/**
 * Task Zero 占位首页：仅验证 invoke 链路（api adapter → Tauri command `ping`）。
 * 真实 IA/页面结构在 DESIGN 切片按 PAGE_SPEC 落地。
 */
function App() {
  const [pong, setPong] = useState("");

  async function handlePing() {
    setPong(await ping());
  }

  return (
    <main className="container">
      <h1>manju-studio</h1>
      <p>Task Zero 脚手架基线。</p>
      <button type="button" onClick={handlePing}>
        ping
      </button>
      <p data-testid="pong">{pong}</p>
    </main>
  );
}

export default App;
