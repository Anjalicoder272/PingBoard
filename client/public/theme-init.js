// Runs before the app paints so dark-mode users never see a white flash.
(function () {
  try {
    var saved = localStorage.getItem("pb-theme");
    var dark = saved === "dark" || (saved !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  } catch (e) {
    document.documentElement.dataset.theme = "light";
  }
})();
