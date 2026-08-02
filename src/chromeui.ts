/**
 * ブラウザchrome UI本体。ヘッドレスChromiumの専用ページとしてレンダリングし、
 * screencastでターミナル上部にピクセル描画される。
 * 操作は window.tbAction(action) で外へ、状態は window.tbSetState(state) で中へ。
 */
export const CHROME_HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; user-select: none; }
  html, body { height: 100%; overflow: hidden; }
  body {
    display: flex; flex-direction: column;
    font-family: -apple-system, "Segoe UI", "Hiragino Sans", sans-serif;
    background: #1b1d23; color: #c9cdd6;
  }
  #tabs {
    flex: 1 1 50%; display: flex; align-items: flex-end;
    padding: 4px 8px 0; gap: 2px; min-height: 0;
  }
  .tab {
    display: flex; align-items: center; gap: 8px;
    max-width: 220px; min-width: 90px; height: 100%;
    padding: 0 10px 0 14px;
    background: #262933; color: #9aa1af;
    border-radius: 8px 8px 0 0;
    font-size: 13px; cursor: pointer; overflow: hidden;
  }
  .tab:hover { background: #2d313d; }
  .tab.active { background: #3a4050; color: #eceff5; }
  .tab .title { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tab .close {
    width: 18px; height: 18px; line-height: 18px; text-align: center;
    border-radius: 50%; font-size: 12px; flex: none;
  }
  .tab .close:hover { background: #e5484d; color: #fff; }
  #new {
    width: 26px; height: 26px; margin: 0 0 3px 4px; flex: none;
    border-radius: 6px; border: none; background: transparent; color: #9aa1af;
    font-size: 17px; cursor: pointer;
  }
  #new:hover { background: #2d313d; color: #eceff5; }
  #nav {
    flex: 1 1 50%; display: flex; align-items: center;
    padding: 5px 10px; gap: 6px; background: #3a4050; min-height: 0;
  }
  .navbtn {
    width: 28px; height: 28px; flex: none;
    border: none; border-radius: 6px; background: transparent; color: #c9cdd6;
    font-size: 14px; cursor: pointer;
  }
  .navbtn:hover { background: #4a5164; }
  .navbtn.loading { animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  #url {
    flex: 1; height: 28px; padding: 0 12px;
    border: 1px solid transparent; border-radius: 14px;
    background: #262933; color: #c9cdd6; font-size: 13px; outline: none;
  }
  #url:focus { border-color: #5b7fff; background: #1b1d23; color: #eceff5; }
</style>
</head>
<body>
  <div id="tabs"></div>
  <div id="nav">
    <button class="navbtn" data-nav="back">&#9664;</button>
    <button class="navbtn" data-nav="forward">&#9654;</button>
    <button class="navbtn" data-nav="reload">&#10227;</button>
    <input id="url" spellcheck="false" placeholder="URLを入力">
  </div>
<script>
  const send = (a) => window.tbAction && window.tbAction(a);
  let editing = false;

  window.tbSetState = (state) => {
    const tabs = document.getElementById("tabs");
    tabs.innerHTML = "";
    state.tabs.forEach((t, i) => {
      const el = document.createElement("div");
      el.className = "tab" + (t.active ? " active" : "");
      el.dataset.tab = String(i + 1);
      const title = document.createElement("span");
      title.className = "title";
      title.textContent = t.title || "新しいタブ";
      const close = document.createElement("span");
      close.className = "close";
      close.dataset.close = "";
      close.textContent = "\\u00d7";
      close.addEventListener("click", (e) => {
        e.stopPropagation();
        send({ type: "close", n: i + 1 });
      });
      el.addEventListener("click", () => send({ type: "select", n: i + 1 }));
      el.append(title, close);
      tabs.appendChild(el);
    });
    const plus = document.createElement("button");
    plus.id = "new";
    plus.dataset.new = "";
    plus.textContent = "+";
    plus.addEventListener("click", () => send({ type: "new" }));
    tabs.appendChild(plus);

    const reload = document.querySelector("[data-nav='reload']");
    reload.classList.toggle("loading", !!state.loading);
    const url = document.getElementById("url");
    if (!editing) url.value = state.url || "";
  };

  for (const dir of ["back", "forward", "reload"]) {
    document.querySelector("[data-nav='" + dir + "']")
      .addEventListener("click", () => send({ type: dir }));
  }

  const url = document.getElementById("url");
  url.addEventListener("focus", () => {
    editing = true;
    url.select();
    send({ type: "focus" });
  });
  url.addEventListener("blur", () => {
    editing = false;
    send({ type: "blur" });
  });
  url.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const value = url.value.trim();
      url.blur();
      if (value) send({ type: "navigate", url: value });
    } else if (e.key === "Escape") {
      url.blur();
    }
  });
</script>
</body>
</html>`;
