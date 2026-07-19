(function () {
  const root = document.querySelector("[data-composition-id]");
  if (!root) return;

  const variables =
    window.__hyperframes && typeof window.__hyperframes.getVariables === "function"
      ? window.__hyperframes.getVariables()
      : {};

  root.querySelectorAll("[data-var]").forEach((element) => {
    const key = element.dataset.var;
    if (key && variables[key] !== undefined && variables[key] !== null) {
      element.innerHTML = String(variables[key]);
    }
  });

  const duration = Number(root.dataset.duration || 30);
  const progress = root.querySelector(".progress-fill");
  const caption = root.querySelector(".sf-caption");
  const grid = root.querySelector(".sf-grid");
  const scenes = Array.from(root.querySelectorAll(".sf-scene")).map((element) => ({
    element,
    start: Number(element.dataset.start || 0),
    end: Number(element.dataset.start || 0) + Number(element.dataset.duration || 5),
  }));

  const captions = scenes.map((scene) => ({
    start: scene.start,
    end: scene.end,
    text: scene.element.dataset.caption || "",
  }));

  function clamp(value, min = 0, max = 1) {
    return Math.max(min, Math.min(max, value));
  }

  function smooth(value) {
    const x = clamp(value);
    return x * x * (3 - 2 * x);
  }

  function sceneOpacity(time, start, end) {
    return clamp(Math.min(smooth((time - start) / 0.65), smooth((end - time) / 0.65)));
  }

  function revealValue(localTime, start, durationSeconds = 0.72) {
    return smooth((localTime - start) / durationSeconds);
  }

  function setReveal(element, amount, index) {
    const eased = clamp(amount);
    const direction = index % 2 === 0 ? -1 : 1;
    const x = Number(element.dataset.revealX || direction * 36);
    const y = Number(element.dataset.revealY || 22);
    const scale = Number(element.dataset.revealScale || 0.025);
    const minOpacity = Number(element.dataset.minOpacity || 0);
    element.style.opacity = (minOpacity + (1 - minOpacity) * eased).toFixed(4);
    element.style.transform = `translate(${(1 - eased) * x}px, ${(1 - eased) * y}px) scale(${1 - (1 - eased) * scale})`;

    if (element.classList.contains("sf-card") || element.classList.contains("sf-panel")) {
      const glow = Math.sin(eased * Math.PI);
      const color = element.dataset.glow || "rgba(66, 232, 255, 0.18)";
      element.style.boxShadow = `0 ${28 + glow * 8}px ${82 + glow * 36}px rgba(0,0,0,0.32), 0 0 ${glow * 32}px ${color}`;
    }
  }

  function renderFrame(t = 0) {
    const time = clamp(t, 0, duration);
    if (progress) progress.style.width = `${(time / duration) * 100}%`;
    if (grid) grid.style.transform = `translateY(${(time * -14) % 80}px)`;

    for (const scene of scenes) {
      const opacity = sceneOpacity(time, scene.start, scene.end);
      const local = clamp((time - scene.start) / (scene.end - scene.start));
      const lift = (1 - smooth(local * 1.2)) * 38;
      scene.element.style.opacity = opacity.toFixed(4);
      scene.element.style.transform = `translateY(${lift}px) scale(${1 + (1 - opacity) * 0.012})`;

      const localTime = time - scene.start;
      Array.from(scene.element.querySelectorAll(".reveal")).forEach((element, index) => {
        const delay = Number(element.dataset.revealDelay || 0.12 + index * 0.32);
        const durationSeconds = Number(element.dataset.revealDuration || 0.72);
        setReveal(element, revealValue(localTime, delay, durationSeconds), index);
      });
    }

    if (caption) {
      const active = captions.find((item) => time >= item.start && time < item.end) || captions[captions.length - 1];
      caption.textContent = active ? active.text : "";
    }
  }

  window.renderFrame = renderFrame;
  renderFrame(0);
})();
