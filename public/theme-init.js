(() => {
  try {
    const raw =
      localStorage.getItem("elecircuits.theme") ?? localStorage.getItem("techtools.theme");
    const theme = raw ? (JSON.parse(raw) === "light" ? "light" : "dark") : "dark";
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === "light" ? "#fafafa" : "#0d0f12";
  } catch {
    document.documentElement.dataset.theme = "dark";
  }
})();
