// Observe only the public overlay host. No account data, API calls, or simulated Lens.
(() => {
  const audio = document.getElementById("campfire-audio");
  const stokeAudio = document.getElementById("stoke-audio");
  const soundBtn = document.getElementById("sound-toggle");
  const soundLabel = document.getElementById("sound-label");
  const stokeBtn = document.getElementById("stoke-btn");
  const fireWhisper = document.getElementById("fire-whisper");
  const canvas = document.getElementById("bonfire-canvas");

  const guideToggle = document.getElementById("guide-toggle");
  const guideDrawer = document.getElementById("guide-drawer");
  const guideClose = document.getElementById("guide-close");
  const extTitle = document.getElementById("ext-status-title");
  const extDetail = document.getElementById("ext-status-detail");

  if (!soundBtn || !soundLabel || !stokeBtn || !fireWhisper || !guideToggle || !guideDrawer || !guideClose || !extTitle || !extDetail) {
    return;
  }

  let soundOn = false;
  let liveEnergy = 0;
  let fadeFactor = 0;
  let fadeRaf = null;
  let bonfireApi = null;

  function applyVolume() {
    if (!audio || (!soundOn && fadeFactor <= 0.001)) return;
    const stageGain = 0.14 + Math.min(1.15, liveEnergy) * 0.62;
    audio.volume = Math.max(0, Math.min(1, stageGain * fadeFactor));
  }

  function animateFade(target, durationMs, onDone) {
    if (fadeRaf) cancelAnimationFrame(fadeRaf);
    const start = fadeFactor;
    const t0 = performance.now();
    function step(now) {
      const p = Math.min(1, (now - t0) / durationMs);
      fadeFactor = start + (target - start) * p;
      applyVolume();
      if (p < 1) {
        fadeRaf = requestAnimationFrame(step);
      } else {
        fadeRaf = null;
        if (onDone) onDone();
      }
    }
    fadeRaf = requestAnimationFrame(step);
  }

  function syncSoundUI(playing) {
    soundOn = playing;
    soundBtn.setAttribute("aria-pressed", String(playing));
    soundLabel.textContent = playing ? "柴火声 · 开" : "柴火声 · 关";
    if (bonfireApi) bonfireApi.setSoundState(playing);
  }

  function startAmbient() {
    if (!audio || soundOn) return;
    fadeFactor = 0.02;
    applyVolume();
    const p = audio.play();
    if (p && typeof p.then === "function") {
      p.then(() => {
        syncSoundUI(true);
        animateFade(1.0, 650);
      }).catch(() => {
        syncSoundUI(false);
      });
    } else {
      syncSoundUI(true);
      animateFade(1.0, 650);
    }
  }

  function stopAmbient() {
    if (!audio || !soundOn) return;
    syncSoundUI(false);
    animateFade(0.0, 420, () => {
      if (!soundOn) audio.pause();
    });
  }

  function toggleSound() {
    if (soundOn) {
      stopAmbient();
      fireWhisper.textContent = "柴火声已暂停";
    } else {
      startAmbient();
      fireWhisper.textContent = "真实柴火声正轻响";
    }
  }

  function playStokeSfx() {
    if (!stokeAudio) return;
    try {
      const sfx = stokeAudio.cloneNode();
      sfx.volume = 0.72;
      const p = sfx.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch {}
  }

  let stokeFlashTimer = null;
  function triggerAddWood() {
    if (!soundOn) startAmbient();
    playStokeSfx();
    if (bonfireApi) bonfireApi.addWood();

    stokeBtn.classList.add("stoked");
    clearTimeout(stokeFlashTimer);
    stokeFlashTimer = setTimeout(() => stokeBtn.classList.remove("stoked"), 650);
  }

  soundBtn.addEventListener("click", toggleSound);
  stokeBtn.addEventListener("click", triggerAddWood);

  const stageLabels = {
    3: "柴火正旺 · 轻点火焰听见柴火声",
    2: "火势平稳 · 轻点火焰听见柴火声",
    1: "余柴渐尽 · 可再添一根柴",
    0: "只剩中央几点火星 · 添一根柴重新燃起",
  };

  if (canvas && typeof window.mountBonfire3D === "function") {
    try {
      bonfireApi = window.mountBonfire3D(canvas, {
        onClickFire: toggleSound,
        onStoke: ({ woodCount, stage }) => {
          const whispers = [
            "新柴落进火心，火星轻轻扬起",
            "火光亮了一圈，炭床重新泛红",
            "干柴在火里爆开细响，夜色退后半步",
          ];
          fireWhisper.textContent =
            stage === 3
              ? whispers[(woodCount - 1) % whispers.length]
              : "添了一根新柴，火苗重新跳起来";
        },
        onStageChange: ({ stage }) => {
          fireWhisper.textContent = stageLabels[stage] || stageLabels[2];
        },
        onEnergy: (e) => {
          liveEnergy = e;
          if (soundOn) applyVolume();
        },
      });
      window.__bonfireApi = bonfireApi;
    } catch (err) {
      console.error(err);
    }
  }

  if (!bonfireApi) {
    const vp = document.querySelector(".bonfire-viewport");
    if (vp) {
      vp.innerHTML =
        '<p class="webgl-fallback">当前浏览器环境未启用 WebGL2，无法渲染 3D 篝火；下方长文与插画仍可正常使用 lumen。</p>';
    }
  }

  // 键盘空格在首屏快捷添柴（避免拦截输入框和正文交互）
  document.addEventListener("keydown", (e) => {
    if (e.code !== "Space" || e.repeat) return;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || (e.target && e.target.isContentEditable)) return;
    if (window.scrollY < window.innerHeight * 0.55 && guideDrawer.hidden) {
      e.preventDefault();
      triggerAddWood();
    }
  });

  // 右上角可收起试玩抽屉
  function setDrawer(open) {
    guideDrawer.hidden = !open;
    guideToggle.setAttribute("aria-expanded", String(open));
  }

  guideToggle.addEventListener("click", () => setDrawer(guideDrawer.hidden));
  guideClose.addEventListener("click", () => setDrawer(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !guideDrawer.hidden) setDrawer(false);
  });

  // 真实扩展宿主状态观察（直接监听 #lumen-root 的 data-lumen-mode 属性变化）
  function updateStatus() {
    const host = document.getElementById("lumen-root");
    const quiet = host?.dataset.lumenMode === "quiet";
    const nextTitle = host
      ? quiet
        ? "lumen 页面界面已加载 · 安静模式"
        : "lumen 页面界面已加载"
      : "尚未检测到 lumen 页面界面";
    const nextDetail = host
      ? quiet
        ? "安静模式会隐藏正文标记。你仍可从页面边缘波形入口查看本页卡片或加入 Companion，或在插件弹窗中切换阅读模式。"
        : "可以直接划选正文、悬停插画涂鸦、Alt+拖拽框选区域，或点击边缘波形入口查看本页卡片。卡片是否加载成功请以插件内结果为准。"
      : "如果尚未安装或刚加载扩展，请刷新本页，并确认浏览器允许 lumen 访问此网站；也请检查插件弹窗里的本站开关。";

    if (extTitle.textContent !== nextTitle) extTitle.textContent = nextTitle;
    if (extDetail.textContent !== nextDetail) extDetail.textContent = nextDetail;
  }

  // The host is mounted under <html>; observe mount/unmount and #lumen-root's own mode attribute.
  const hostAttrObserver = new MutationObserver(updateStatus);
  let watchedHost = null;

  function watchHost() {
    const host = document.getElementById("lumen-root");
    if (host === watchedHost) return;
    hostAttrObserver.disconnect();
    watchedHost = host;
    if (host) {
      hostAttrObserver.observe(host, {
        attributes: true,
        attributeFilter: ["data-lumen-mode"],
      });
    }
  }

  const hostMountObserver = new MutationObserver(() => {
    watchHost();
    updateStatus();
  });
  hostMountObserver.observe(document.documentElement, { childList: true });
  if (document.body) {
    hostMountObserver.observe(document.body, { childList: true });
  }

  watchHost();
  updateStatus();
})();
