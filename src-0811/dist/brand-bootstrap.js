(() => {
  try {
    if (localStorage.getItem("moving.brand.v2") !== "1") {
      localStorage.setItem("shotfun.theme", "light");
      localStorage.setItem("shotfun.settings.themeMode", "light");
      localStorage.setItem("moving.brand.v2", "1");
    }
  } catch {}
  document.documentElement.setAttribute("data-theme", "light");
})();
