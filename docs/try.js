// Observe only the public overlay host. No account data, API calls or simulated Lens.
const status = document.getElementById("extension-status");
const detail = document.getElementById("extension-detail");
const guideBody = document.getElementById("guide-body");
const guideToggle = document.getElementById("hide-guide");

guideToggle.addEventListener("click", () => {
  guideBody.hidden = !guideBody.hidden;
  guideToggle.setAttribute("aria-expanded", String(!guideBody.hidden));
  guideToggle.textContent = guideBody.hidden ? "展开" : "收起";
});

function updateStatus() {
  const host = document.getElementById("lumen-root");
  const quiet = host?.dataset.lumenMode === "quiet";
  status.textContent = host ? (quiet ? "lumen 页面界面已加载 · 安静模式" : "lumen 页面界面已加载") : "尚未检测到 lumen 页面界面";
  detail.textContent = host
    ? (quiet ? "安静模式隐藏正文标记。你仍可以打开波形入口阅读本页卡片，或在插件弹窗中切换阅读模式。" : "试着打开页面上的波形入口，查看本页卡片。卡片是否加载成功，请以插件内的结果为准。")
    : "如果刚装好插件，请刷新本页，并在浏览器中允许 lumen 访问此网站；也请检查插件弹窗里的本站开关。";
}

// The host is a direct child of <html>; avoid observing article/UGC changes.
const hostObserver = new MutationObserver(updateStatus);
let watchedHost;
function watchHost() {
  const host = document.getElementById("lumen-root");
  if (host === watchedHost) return;
  hostObserver.disconnect();
  watchedHost = host;
  if (host) hostObserver.observe(host, {attributes: true, attributeFilter: ["data-lumen-mode"]});
}
const hostMountObserver = new MutationObserver(() => { watchHost(); updateStatus(); });
hostMountObserver.observe(document.documentElement, {childList: true});
watchHost();
updateStatus();
