(() => {
  const isTheme = (value) => value === "light" || value === "dark";
  let theme = null;

  try {
    const prefix = "wanas-theme-preference=";
    const cookie = document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(prefix));
    const cookieTheme = cookie ? cookie.slice(prefix.length) : null;
    if (isTheme(cookieTheme)) theme = cookieTheme;
  } catch (error) {
    console.error("Could not read the color theme cookie", error);
  }

  if (!theme) {
    try {
      const saved = localStorage.getItem("wanas-theme");
      const legacy = localStorage.getItem("wanas-admin-theme");
      if (isTheme(saved)) theme = saved;
      else if (isTheme(legacy)) theme = legacy;
    } catch (error) {
      console.error("Could not read the color theme preference", error);
    }
  }

  if (!theme) {
    try {
      theme = window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    } catch (error) {
      console.error("Could not detect the system color theme", error);
      theme = "light";
    }
  }

  document.documentElement.dataset.theme = theme;
})();
