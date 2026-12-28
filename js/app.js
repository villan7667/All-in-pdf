(function () {
  const tools = window.PDF_TOOLS || [];
  const engine = window.PDFEngine;

  const state = {
    category: "all",
    query: "",
    activeTool: null,
    files: [],
    pageOrder: [],
    removedSet: new Set(),
    selectedSet: new Set(),
    sigMode: "draw",
    sigImageDataUrl: null
  };

  const el = {
    navbar: document.getElementById("navbar"),
    themeToggle: document.getElementById("themeToggle"),
    toolSearch: document.getElementById("toolSearch"),
    filterBar: document.getElementById("filterBar"),
    toolsGrid: document.getElementById("toolsGrid"),
    toolCount: document.getElementById("toolCount"),
    emptyState: document.getElementById("emptyState"),
    emptyQuery: document.getElementById("emptyQuery"),
    resetFiltersBtn: document.getElementById("resetFiltersBtn"),
    toolModal: document.getElementById("toolModal"),
    modalIcon: document.getElementById("modalIcon"),
    modalTitle: document.getElementById("modalTitle"),
    modalDesc: document.getElementById("modalDesc"),
    closeModal: document.getElementById("closeModal"),
    dropzone: document.getElementById("dropzone"),
    fileInput: document.getElementById("fileInput"),
    dropzoneTitle: document.getElementById("dropzoneTitle"),
    dropzoneHint: document.getElementById("dropzoneHint"),
    fileList: document.getElementById("fileList"),
    toolOptions: document.getElementById("toolOptions"),
    previewArea: document.getElementById("previewArea"),
    progressWrap: document.getElementById("progressWrap"),
    progressLabel: document.getElementById("progressLabel"),
    progressPct: document.getElementById("progressPct"),
    progressFill: document.getElementById("progressFill"),
    resultCard: document.getElementById("resultCard"),
    clearWorkspaceBtn: document.getElementById("clearWorkspaceBtn"),
    addMoreBtn: document.getElementById("addMoreBtn"),
    runToolBtn: document.getElementById("runToolBtn"),
    runToolLabel: document.getElementById("runToolLabel"),
    toastStack: document.getElementById("toastStack")
  };

  function toast(message, type = "") {
    const t = document.createElement("div");
    t.className = `toast ${type}`;
    t.textContent = message;
    el.toastStack.appendChild(t);
    setTimeout(() => {
      t.style.opacity = "0";
      t.style.transform = "translateY(8px)";
      t.style.transition = "all 220ms ease";
      setTimeout(() => t.remove(), 240);
    }, 3200);
  }

  function initTheme() {
    const saved = localStorage.getItem("aio_pdf_theme");
    const theme = saved || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", theme);
    el.themeToggle.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("aio_pdf_theme", next);
    });
  }

  function renderGrid() {
    const q = state.query.trim().toLowerCase();
    const filtered = tools.filter((t) => {
      const matchCat = state.category === "all" || t.category === state.category;
      const matchQ =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.desc.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q);
      return matchCat && matchQ;
    });

    el.toolCount.textContent = `${filtered.length} ${filtered.length === 1 ? "tool" : "tools"}`;
    el.toolsGrid.innerHTML = "";

    if (!filtered.length) {
      el.emptyState.classList.remove("hidden");
      el.emptyQuery.textContent = state.query;
      return;
    }

    el.emptyState.classList.add("hidden");
    filtered.forEach((tool, idx) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "tool-card";
      card.style.setProperty("--accent-color", tool.color);
      card.style.setProperty("--icon-bg", tool.bg);
      card.style.animationDelay = `${Math.min(idx * 28, 360)}ms`;
      card.innerHTML = `
        <div class="tool-card-top">
          <div class="tool-icon">${tool.icon}</div>
          <span class="tool-tag">${tool.tag}</span>
        </div>
        <h3>${tool.name}</h3>
        <p>${tool.desc}</p>
        <span class="tool-card-cta">${tool.cta} →</span>
      `;
      card.addEventListener("click", () => openTool(tool));
      el.toolsGrid.appendChild(card);
    });
  }

  function setProgress(pct, label) {
    el.progressWrap.classList.remove("hidden");
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    el.progressFill.style.width = `${clamped}%`;
    el.progressPct.textContent = `${clamped}%`;
    el.progressLabel.textContent = label || "Processing…";
  }

  function resetResult() {
    el.resultCard.classList.add("hidden");
    el.resultCard.innerHTML = "";
    el.progressWrap.classList.add("hidden");
    el.progressFill.style.width = "0%";
  }

  function openTool(tool) {
    state.activeTool = tool;
    state.files = [];
    state.pageOrder = [];
    state.removedSet.clear();
    state.selectedSet.clear();
    state.sigImageDataUrl = null;
    state.sigMode = "draw";

    el.modalIcon.innerHTML = tool.icon;
    el.modalIcon.style.background = tool.bg;
    el.modalIcon.style.color = tool.color;
    el.modalTitle.textContent = tool.name;
    el.modalDesc.textContent = tool.desc;
    el.runToolLabel.textContent = tool.cta;

    el.fileInput.accept = tool.accept;
    el.fileInput.multiple = Boolean(tool.multiple);
    el.fileInput.value = "";

    el.dropzoneTitle.innerHTML = tool.noFileRequired
      ? `Optional: drop a file here or <span>browse</span>`
      : tool.multiple
      ? `Drop your files here or <span>browse</span>`
      : `Drop your file here or <span>browse</span>`;
    el.dropzoneHint.textContent = tool.accept.includes("image")
      ? "JPG, PNG, or WEBP images supported"
      : tool.accept.includes("docx")
      ? "Word (.docx) document supported"
      : tool.accept.includes("xlsx")
      ? "Excel (.xlsx, .xls) or CSV supported"
      : tool.accept.includes("html")
      ? "HTML markup file or paste code below"
      : tool.accept.includes(".md")
      ? "Markdown (.md) file or type below"
      : tool.accept.includes(".txt")
      ? "Text (.txt) file or type below"
      : tool.multiple
      ? "Select 2 or more PDF files"
      : "Single PDF file supported";

    el.fileList.classList.add("hidden");
    el.fileList.innerHTML = "";
    el.previewArea.classList.add("hidden");
    el.previewArea.innerHTML = "";
    el.addMoreBtn.classList.toggle("hidden", !tool.multiple);
    resetResult();
    renderToolOptions(tool);

    el.toolModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeModal() {
    el.toolModal.classList.add("hidden");
    document.body.style.overflow = "";
    state.activeTool = null;
  }

  function renderFileList() {
    if (!state.files.length) {
      el.fileList.classList.add("hidden");
      el.fileList.innerHTML = "";
      return;
    }
    el.fileList.classList.remove("hidden");
    el.fileList.innerHTML = "";
    state.files.forEach((f, idx) => {
      const row = document.createElement("div");
      row.className = "file-item";
      row.innerHTML = `
        <div class="file-meta">
          <div class="file-name">${f.name}</div>
          <div class="file-size">${engine.formatBytes(f.size)}</div>
        </div>
        <div class="file-actions">
          ${state.files.length > 1 ? `<button class="mini-btn" title="Move up" data-act="up">↑</button><button class="mini-btn" title="Move down" data-act="down">↓</button>` : ""}
          <button class="mini-btn danger" title="Remove file" data-act="rm">×</button>
        </div>
      `;
      row.querySelectorAll("button").forEach((btn) => {
        btn.addEventListener("click", () => {
          const act = btn.dataset.act;
          if (act === "up" && idx > 0) {
            [state.files[idx - 1], state.files[idx]] = [state.files[idx], state.files[idx - 1]];
          } else if (act === "down" && idx < state.files.length - 1) {
            [state.files[idx + 1], state.files[idx]] = [state.files[idx], state.files[idx + 1]];
          } else if (act === "rm") {
            state.files.splice(idx, 1);
          }
          renderFileList();
        });
      });
      el.fileList.appendChild(row);
    });
  }

  function renderToolOptions(tool) {
    const id = tool.id;
    let html = "";

    if (id === "split") {
      html = `
        <div class="option-grid">
          <div class="field">
            <label for="optSplitMode">Split mode</label>
            <select id="optSplitMode">
              <option value="all">Extract every page (ZIP)</option>
              <option value="range">Custom page range (PDF)</option>
              <option value="every-n">Split every N pages (ZIP)</option>
            </select>
          </div>
          <div class="field" id="wrapSplitRange" style="display:none">
            <label for="optSplitRange">Page ranges</label>
            <input type="text" id="optSplitRange" placeholder="e.g. 1-3, 5, 7-9" />
          </div>
          <div class="field" id="wrapSplitEvery" style="display:none">
            <label for="optSplitEvery">Pages per file</label>
            <input type="number" id="optSplitEvery" min="1" value="2" />
          </div>
        </div>`;
    } else if (id === "rotate") {
      html = `
        <div class="option-grid">
          <div class="field">
            <label for="optRotateAngle">Rotation angle</label>
            <select id="optRotateAngle">
              <option value="90">90° Clockwise</option>
              <option value="180">180° Flip</option>
              <option value="270">90° Counter-clockwise</option>
            </select>
          </div>
          <div class="field">
            <label for="optRotateScope">Apply to</label>
            <select id="optRotateScope">
              <option value="all">All pages</option>
              <option value="range">Specific page range</option>
            </select>
          </div>
          <div class="field" id="wrapRotateRange" style="display:none">
            <label for="optRotateRange">Pages</label>
            <input type="text" id="optRotateRange" placeholder="e.g. 1, 3-5" />
          </div>
        </div>`;
    } else if (id === "crop") {
      html = `
        <div class="option-grid">
          <div class="field"><label for="optCropTop">Top (pt)</label><input type="number" id="optCropTop" min="0" value="24" /></div>
          <div class="field"><label for="optCropBottom">Bottom (pt)</label><input type="number" id="optCropBottom" min="0" value="24" /></div>
          <div class="field"><label for="optCropLeft">Left (pt)</label><input type="number" id="optCropLeft" min="0" value="24" /></div>
          <div class="field"><label for="optCropRight">Right (pt)</label><input type="number" id="optCropRight" min="0" value="24" /></div>
        </div>`;
    } else if (id === "compress") {
      html = `
        <div class="field">
          <label for="optCompressLevel">Compression preset</label>
          <select id="optCompressLevel">
            <option value="low">Balanced (High visual clarity)</option>
            <option value="medium" selected>Recommended (Strong reduction)</option>
            <option value="extreme">Maximum (Smallest file size)</option>
          </select>
        </div>`;
    } else if (id === "images-to-pdf") {
      html = `
        <div class="option-grid">
          <div class="field">
            <label for="optImgPageSize">Page size</label>
            <select id="optImgPageSize">
              <option value="a4">A4 (210 × 297 mm)</option>
              <option value="letter">US Letter</option>
              <option value="fit">Fit to image</option>
            </select>
          </div>
          <div class="field">
            <label for="optImgOrient">Orientation</label>
            <select id="optImgOrient">
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </div>
          <div class="field">
            <label for="optImgMargin">Margin (mm)</label>
            <input type="number" id="optImgMargin" min="0" max="40" value="10" />
          </div>
        </div>`;
    } else if (id === "text-to-pdf") {
      html = `
        <div class="option-grid">
          <div class="field"><label for="optTextTitle">Document title</label><input type="text" id="optTextTitle" placeholder="My Notes" /></div>
          <div class="field"><label for="optTextSize">Font size (pt)</label><input type="number" id="optTextSize" min="8" max="24" value="11" /></div>
        </div>
        <div class="field">
          <label for="optTextBody">Content</label>
          <textarea id="optTextBody" placeholder="Type or paste your text here, or drop a .txt file above…"></textarea>
        </div>`;
    } else if (id === "markdown-to-pdf") {
      html = `
        <div class="md-split">
          <div class="field">
            <label for="optMdInput">Markdown source</label>
            <textarea id="optMdInput" placeholder="# Hello World&#10;&#10;Write **bold** notes, lists, and code blocks…"></textarea>
          </div>
          <div class="field">
            <label>Live preview</label>
            <div class="md-preview" id="optMdPreview"><p style="color:var(--text-muted)">Preview updates as you type…</p></div>
          </div>
        </div>`;
    } else if (id === "html-to-pdf") {
      html = `
        <div class="field">
          <label for="optHtmlInput">HTML content</label>
          <textarea id="optHtmlInput" placeholder="<h1>Project Brief</h1><p>Paste HTML markup or upload an .html file above.</p>"></textarea>
        </div>`;
    } else if (id === "pdf-to-jpg" || id === "pdf-to-png") {
      html = `
        <div class="field">
          <label for="optImgScale">Resolution quality</label>
          <select id="optImgScale">
            <option value="1.5">Standard (1.5× DPI)</option>
            <option value="2" selected>High (2× DPI)</option>
            <option value="3">Ultra HD (3× DPI)</option>
          </select>
        </div>`;
    } else if (id === "watermark") {
      html = `
        <div class="option-grid">
          <div class="field"><label for="optWmText">Watermark text</label><input type="text" id="optWmText" value="CONFIDENTIAL" /></div>
          <div class="field"><label for="optWmColor">Color</label><input type="color" id="optWmColor" value="#4f46e5" style="height:40px;padding:3px" /></div>
          <div class="field"><label for="optWmSize">Font size</label><input type="number" id="optWmSize" min="12" max="120" value="44" /></div>
          <div class="field">
            <label for="optWmPos">Position</label>
            <select id="optWmPos">
              <option value="center">Center</option>
              <option value="top">Top</option>
              <option value="bottom">Bottom</option>
            </select>
          </div>
        </div>
        <div class="option-grid">
          <div class="field">
            <label for="optWmOpacity">Opacity: <span id="wmOpacityVal">25%</span></label>
            <div class="range-row"><input type="range" id="optWmOpacity" min="5" max="90" value="25" /></div>
          </div>
          <div class="field">
            <label for="optWmRotation">Rotation (°)</label>
            <input type="number" id="optWmRotation" min="-180" max="180" value="-45" />
          </div>
        </div>`;
    } else if (id === "page-numbers") {
      html = `
        <div class="option-grid">
          <div class="field">
            <label for="optPnPos">Position</label>
            <select id="optPnPos">
              <option value="bottom-center" selected>Bottom Center</option>
              <option value="bottom-right">Bottom Right</option>
              <option value="bottom-left">Bottom Left</option>
              <option value="top-center">Top Center</option>
              <option value="top-right">Top Right</option>
              <option value="top-left">Top Left</option>
            </select>
          </div>
          <div class="field"><label for="optPnStart">Start number</label><input type="number" id="optPnStart" min="1" value="1" /></div>
          <div class="field"><label for="optPnPrefix">Prefix text</label><input type="text" id="optPnPrefix" placeholder="Page " /></div>
          <div class="field"><label for="optPnSize">Font size</label><input type="number" id="optPnSize" min="7" max="24" value="10" /></div>
        </div>
        <label style="display:inline-flex;align-items:center;gap:0.5rem;font-size:0.86rem;cursor:pointer;">
          <input type="checkbox" id="optPnShowTotal" checked /> Show total pages (e.g. 1 / 5)
        </label>`;
    } else if (id === "sign") {
      html = `
        <div class="sig-tabs">
          <button type="button" class="sig-tab active" data-sig="draw">Draw</button>
          <button type="button" class="sig-tab" data-sig="type">Type</button>
          <button type="button" class="sig-tab" data-sig="upload">Upload PNG</button>
        </div>
        <div id="sigDrawWrap">
          <div class="sig-pad-wrap"><canvas id="sigCanvas" width="760" height="170"></canvas></div>
          <div style="margin-top:0.45rem;display:flex;justify-content:flex-end;">
            <button type="button" class="btn btn-secondary btn-sm" id="clearSigBtn">Clear Signature</button>
          </div>
        </div>
        <div id="sigTypeWrap" class="hidden">
          <div class="field"><label for="sigTypeInput">Type your signature</label><input type="text" id="sigTypeInput" placeholder="Your Full Name" /></div>
        </div>
        <div id="sigUploadWrap" class="hidden">
          <div class="field"><label for="sigFileInput">Choose transparent PNG image</label><input type="file" id="sigFileInput" accept="image/png,image/jpeg" /></div>
        </div>
        <div class="option-grid">
          <div class="field">
            <label for="optSigPos">Placement</label>
            <select id="optSigPos">
              <option value="bottom-right" selected>Bottom Right</option>
              <option value="bottom-left">Bottom Left</option>
              <option value="bottom-center">Bottom Center</option>
              <option value="top-right">Top Right</option>
              <option value="top-left">Top Left</option>
            </select>
          </div>
          <div class="field"><label for="optSigPage">Page number (or "all")</label><input type="text" id="optSigPage" value="1" /></div>
          <div class="field"><label for="optSigWidth">Signature width (pt)</label><input type="number" id="optSigWidth" min="60" max="320" value="150" /></div>
        </div>`;
    } else if (id === "metadata") {
      html = `
        <div class="option-grid">
          <div class="field"><label for="optMetaTitle">Title</label><input type="text" id="optMetaTitle" placeholder="Annual Report" /></div>
          <div class="field"><label for="optMetaAuthor">Author</label><input type="text" id="optMetaAuthor" placeholder="Author name" /></div>
          <div class="field"><label for="optMetaSubject">Subject</label><input type="text" id="optMetaSubject" placeholder="Document topic" /></div>
          <div class="field"><label for="optMetaKeywords">Keywords (comma-separated)</label><input type="text" id="optMetaKeywords" placeholder="pdf, report, 2026" /></div>
          <div class="field"><label for="optMetaCreator">Creator</label><input type="text" id="optMetaCreator" value="All in One PDF" /></div>
          <div class="field"><label for="optMetaProducer">Producer</label><input type="text" id="optMetaProducer" value="All in One PDF" /></div>
        </div>`;
    }

    el.toolOptions.innerHTML = html;

    if (id === "split") {
      const modeSel = document.getElementById("optSplitMode");
      const sync = () => {
        document.getElementById("wrapSplitRange").style.display = modeSel.value === "range" ? "flex" : "none";
        document.getElementById("wrapSplitEvery").style.display = modeSel.value === "every-n" ? "flex" : "none";
      };
      modeSel.addEventListener("change", sync);
    }

    if (id === "rotate") {
      const scopeSel = document.getElementById("optRotateScope");
      scopeSel.addEventListener("change", () => {
        document.getElementById("wrapRotateRange").style.display = scopeSel.value === "range" ? "flex" : "none";
      });
    }

    if (id === "watermark") {
      const rng = document.getElementById("optWmOpacity");
      rng.addEventListener("input", () => {
        document.getElementById("wmOpacityVal").textContent = `${rng.value}%`;
      });
    }

    if (id === "markdown-to-pdf") {
      const input = document.getElementById("optMdInput");
      const preview = document.getElementById("optMdPreview");
      input.addEventListener("input", () => {
        preview.innerHTML = input.value.trim()
          ? marked.parse(input.value)
          : `<p style="color:var(--text-muted)">Preview updates as you type…</p>`;
      });
    }

    if (id === "sign") {
      setupSignaturePad();
    }
  }

  function setupSignaturePad() {
    const canvas = document.getElementById("sigCanvas");
    const ctx = canvas.getContext("2d");
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    let drawing = false;
    const pos = (e) => {
      const rect = canvas.getBoundingClientRect();
      const pt = e.touches ? e.touches[0] : e;
      return {
        x: ((pt.clientX - rect.left) / rect.width) * canvas.width,
        y: ((pt.clientY - rect.top) / rect.height) * canvas.height
      };
    };

    const start = (e) => {
      drawing = true;
      const p = pos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      e.preventDefault();
    };
    const move = (e) => {
      if (!drawing) return;
      const p = pos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      e.preventDefault();
    };
    const stop = () => { drawing = false; };

    canvas.addEventListener("mousedown", start);
    canvas.addEventListener("mousemove", move);
    window.addEventListener("mouseup", stop);
    canvas.addEventListener("touchstart", start, { passive: false });
    canvas.addEventListener("touchmove", move, { passive: false });
    window.addEventListener("touchend", stop);

    document.getElementById("clearSigBtn").addEventListener("click", () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    });

    document.querySelectorAll(".sig-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".sig-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        state.sigMode = tab.dataset.sig;
        document.getElementById("sigDrawWrap").classList.toggle("hidden", state.sigMode !== "draw");
        document.getElementById("sigTypeWrap").classList.toggle("hidden", state.sigMode !== "type");
        document.getElementById("sigUploadWrap").classList.toggle("hidden", state.sigMode !== "upload");
      });
    });

    document.getElementById("sigFileInput").addEventListener("change", (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => { state.sigImageDataUrl = reader.result; };
      reader.readAsDataURL(f);
    });
  }

  function getSignatureDataUrl() {
    if (state.sigMode === "upload") return state.sigImageDataUrl;
    if (state.sigMode === "type") {
      const txt = (document.getElementById("sigTypeInput")?.value || "").trim();
      if (!txt) return null;
      const c = document.createElement("canvas");
      c.width = 520;
      c.height = 140;
      const ctx = c.getContext("2d");
      ctx.font = "italic 64px Georgia, serif";
      ctx.fillStyle = "#111827";
      ctx.textBaseline = "middle";
      ctx.fillText(txt, 24, 72);
      return c.toDataURL("image/png");
    }
    const canvas = document.getElementById("sigCanvas");
    return canvas ? canvas.toDataURL("image/png") : null;
  }

  async function loadThumbnailsForActive() {
    const id = state.activeTool?.id;
    if (!["remove-pages", "extract-pages", "organize"].includes(id)) return;
    if (!state.files.length) return;

    el.previewArea.classList.remove("hidden");
    el.previewArea.innerHTML = `<p style="font-size:0.86rem;color:var(--text-muted)">Rendering page thumbnails…</p>`;

    try {
      const thumbs = await engine.renderThumbnails(state.files[0], 140);
      state.pageOrder = thumbs.map((t) => ({ ...t, rotation: 0 }));
      state.removedSet.clear();
      state.selectedSet.clear();
      renderThumbGrid();
    } catch (err) {
      el.previewArea.innerHTML = `<p style="color:var(--danger);font-size:0.86rem">Could not render preview: ${err.message}</p>`;
    }
  }

  function renderThumbGrid() {
    const id = state.activeTool.id;
    const hint =
      id === "remove-pages"
        ? "Click pages to mark them for removal (red)."
        : id === "extract-pages"
        ? "Click pages to select them for extraction (blue)."
        : "Use arrows to reorder pages or rotate individual pages.";

    el.previewArea.innerHTML = `<p style="font-size:0.82rem;font-weight:700;color:var(--text-muted);margin-bottom:0.65rem">${hint}</p><div class="thumb-grid" id="thumbGrid"></div>`;
    const grid = document.getElementById("thumbGrid");

    state.pageOrder.forEach((item, pos) => {
      const card = document.createElement("div");
      card.className = "thumb-card";
      if (id === "remove-pages" && state.removedSet.has(item.index)) card.classList.add("removed");
      if (id === "extract-pages" && state.selectedSet.has(item.index)) card.classList.add("selected");

      item.canvas.style.transform = `rotate(${item.rotation || 0}deg)`;
      card.appendChild(item.canvas);

      const lbl = document.createElement("div");
      lbl.className = "thumb-label";
      lbl.textContent = `Page ${item.pageNum}`;
      card.appendChild(lbl);

      if (id === "organize") {
        const ctrls = document.createElement("div");
        ctrls.className = "thumb-controls";
        ctrls.innerHTML = `
          <button type="button" class="mini-btn" data-op="left" title="Move left">←</button>
          <button type="button" class="mini-btn" data-op="rot" title="Rotate 90°">↻</button>
          <button type="button" class="mini-btn" data-op="right" title="Move right">→</button>
        `;
        ctrls.querySelectorAll("button").forEach((b) => {
          b.addEventListener("click", (e) => {
            e.stopPropagation();
            const op = b.dataset.op;
            if (op === "left" && pos > 0) {
              [state.pageOrder[pos - 1], state.pageOrder[pos]] = [state.pageOrder[pos], state.pageOrder[pos - 1]];
            } else if (op === "right" && pos < state.pageOrder.length - 1) {
              [state.pageOrder[pos + 1], state.pageOrder[pos]] = [state.pageOrder[pos], state.pageOrder[pos + 1]];
            } else if (op === "rot") {
              item.rotation = ((item.rotation || 0) + 90) % 360;
            }
            renderThumbGrid();
          });
        });
        card.appendChild(ctrls);
      } else {
        card.addEventListener("click", () => {
          if (id === "remove-pages") {
            state.removedSet.has(item.index) ? state.removedSet.delete(item.index) : state.removedSet.add(item.index);
          } else if (id === "extract-pages") {
            state.selectedSet.has(item.index) ? state.selectedSet.delete(item.index) : state.selectedSet.add(item.index);
          }
          renderThumbGrid();
        });
      }

      grid.appendChild(card);
    });
  }

  async function handleFilesAdded(fileListObj) {
    const incoming = Array.from(fileListObj || []);
    if (!incoming.length || !state.activeTool) return;
    resetResult();

    if (state.activeTool.multiple) {
      state.files.push(...incoming);
    } else {
      state.files = [incoming[0]];
    }
    renderFileList();

    if (["text-to-pdf", "markdown-to-pdf", "html-to-pdf"].includes(state.activeTool.id)) {
      const content = await incoming[0].text();
      if (state.activeTool.id === "text-to-pdf") document.getElementById("optTextBody").value = content;
      if (state.activeTool.id === "markdown-to-pdf") {
        const inp = document.getElementById("optMdInput");
        inp.value = content;
        inp.dispatchEvent(new Event("input"));
      }
      if (state.activeTool.id === "html-to-pdf") document.getElementById("optHtmlInput").value = content;
    }

    await loadThumbnailsForActive();
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function showResult(res) {
    el.resultCard.classList.remove("hidden");

    if (res.compareData) {
      const [a, b] = res.compareData;
      el.resultCard.innerHTML = `
        <div class="result-header"><div class="result-title">Comparison Ready</div></div>
        <table class="compare-table">
          <thead><tr><th>Property</th><th>${a.name}</th><th>${b.name}</th></tr></thead>
          <tbody>
            <tr><td>File Size</td><td>${a.size}</td><td>${b.size}</td></tr>
            <tr><td>Pages</td><td>${a.pages}</td><td>${b.pages}</td></tr>
            <tr><td>Dimensions</td><td>${a.dimensions}</td><td>${b.dimensions}</td></tr>
            <tr><td>Word Count</td><td>${a.words}</td><td>${b.words}</td></tr>
            <tr><td>Title</td><td>${a.title}</td><td>${b.title}</td></tr>
            <tr><td>Author</td><td>${a.author}</td><td>${b.author}</td></tr>
          </tbody>
        </table>`;
      return;
    }

    let statsLine = `${res.filename} • ${engine.formatBytes(res.blob.size)}`;
    if (res.originalSize && res.originalSize > 0) {
      const diff = res.originalSize - res.blob.size;
      const pct = Math.round((diff / res.originalSize) * 100);
      statsLine = diff > 0
        ? `${engine.formatBytes(res.originalSize)} → ${engine.formatBytes(res.blob.size)} (Saved ${pct}%)`
        : `${engine.formatBytes(res.originalSize)} → ${engine.formatBytes(res.blob.size)} (Already optimized)`;
    }

    el.resultCard.innerHTML = `
      <div class="result-header">
        <div>
          <div class="result-title">Done! Your file is ready.</div>
          <div class="result-stats">${statsLine}</div>
        </div>
        <div class="result-actions">
          ${res.textOutput ? `<button type="button" class="btn btn-secondary btn-sm" id="copyTextBtn">Copy Text</button>` : ""}
          <button type="button" class="btn btn-secondary btn-sm hidden" id="shareResultBtn">Share / Save</button>
          <button type="button" class="btn btn-primary btn-sm" id="downloadResultBtn">Download</button>
        </div>
      </div>
      ${res.textOutput ? `<pre class="text-output"></pre>` : ""}`;

    if (res.textOutput) {
      el.resultCard.querySelector(".text-output").textContent = res.textOutput;
      document.getElementById("copyTextBtn").addEventListener("click", async () => {
        await navigator.clipboard.writeText(res.textOutput);
        toast("Copied text to clipboard!", "success");
      });
    }

    document.getElementById("downloadResultBtn").addEventListener("click", () => {
      triggerDownload(res.blob, res.filename);
    });

    const shareBtn = document.getElementById("shareResultBtn");
    if (navigator.canShare && typeof File !== "undefined") {
      try {
        const shareFile = new File([res.blob], res.filename, { type: res.blob.type || "application/octet-stream" });
        if (navigator.canShare({ files: [shareFile] })) {
          shareBtn.classList.remove("hidden");
          shareBtn.addEventListener("click", async () => {
            try {
              await navigator.share({ files: [shareFile], title: res.filename });
            } catch (_) {}
          });
        }
      } catch (_) {}
    }
  }

  async function runActiveTool() {
    const tool = state.activeTool;
    if (!tool) return;
    resetResult();

    if (!tool.noFileRequired && !state.files.length) {
      toast("Please add a file first.", "error");
      return;
    }

    el.runToolBtn.disabled = true;
    try {
      setProgress(10, "Starting…");
      let res;
      switch (tool.id) {
        case "merge":
          if (state.files.length < 2) throw new Error("Add at least 2 PDF files to merge.");
          res = await engine.mergePdfs(state.files, setProgress);
          break;
        case "split":
          res = await engine.splitPdf(
            state.files[0],
            {
              mode: document.getElementById("optSplitMode").value,
              ranges: document.getElementById("optSplitRange").value,
              everyN: document.getElementById("optSplitEvery").value
            },
            setProgress
          );
          break;
        case "remove-pages":
          res = await engine.removePages(state.files[0], state.removedSet, setProgress);
          break;
        case "extract-pages":
          res = await engine.extractPages(state.files[0], Array.from(state.selectedSet).sort((a, b) => a - b), setProgress);
          break;
        case "organize":
          res = await engine.organizePdf(state.files[0], state.pageOrder, setProgress);
          break;
        case "rotate":
          res = await engine.rotatePdf(
            state.files[0],
            Number(document.getElementById("optRotateAngle").value),
            document.getElementById("optRotateScope").value,
            document.getElementById("optRotateRange").value,
            setProgress
          );
          break;
        case "crop":
          res = await engine.cropPdf(
            state.files[0],
            {
              top: document.getElementById("optCropTop").value,
              bottom: document.getElementById("optCropBottom").value,
              left: document.getElementById("optCropLeft").value,
              right: document.getElementById("optCropRight").value
            },
            setProgress
          );
          break;
        case "compress":
          res = await engine.compressPdf(state.files[0], document.getElementById("optCompressLevel").value, setProgress);
          break;
        case "repair":
          res = await engine.repairFlattenPdf(state.files[0], setProgress);
          break;
        case "images-to-pdf":
          res = await engine.imagesToPdf(
            state.files,
            {
              pageSize: document.getElementById("optImgPageSize").value,
              orientation: document.getElementById("optImgOrient").value,
              margin: document.getElementById("optImgMargin").value
            },
            setProgress
          );
          break;
        case "text-to-pdf":
          res = await engine.textToPdf(
            document.getElementById("optTextTitle").value,
            document.getElementById("optTextBody").value,
            document.getElementById("optTextSize").value,
            setProgress
          );
          break;
        case "markdown-to-pdf":
          res = await engine.markdownToPdf(document.getElementById("optMdInput").value, setProgress);
          break;
        case "html-to-pdf":
          res = await engine.htmlToPdf(document.getElementById("optHtmlInput").value, setProgress);
          break;
        case "word-to-pdf":
          res = await engine.wordToPdf(state.files[0], setProgress);
          break;
        case "excel-to-pdf":
          res = await engine.excelToPdf(state.files[0], setProgress);
          break;
        case "pdf-to-jpg":
          res = await engine.pdfToImages(state.files[0], "jpg", document.getElementById("optImgScale").value, setProgress);
          break;
        case "pdf-to-png":
          res = await engine.pdfToImages(state.files[0], "png", document.getElementById("optImgScale").value, setProgress);
          break;
        case "pdf-to-text":
          res = await engine.pdfToText(state.files[0], false, setProgress);
          break;
        case "pdf-to-markdown":
          res = await engine.pdfToText(state.files[0], true, setProgress);
          break;
        case "watermark":
          res = await engine.addWatermark(
            state.files[0],
            {
              text: document.getElementById("optWmText").value,
              color: document.getElementById("optWmColor").value,
              fontSize: document.getElementById("optWmSize").value,
              position: document.getElementById("optWmPos").value,
              opacity: Number(document.getElementById("optWmOpacity").value) / 100,
              rotation: document.getElementById("optWmRotation").value
            },
            setProgress
          );
          break;
        case "page-numbers":
          res = await engine.addPageNumbers(
            state.files[0],
            {
              position: document.getElementById("optPnPos").value,
              startNum: document.getElementById("optPnStart").value,
              prefix: document.getElementById("optPnPrefix").value,
              fontSize: document.getElementById("optPnSize").value,
              showTotal: document.getElementById("optPnShowTotal").checked
            },
            setProgress
          );
          break;
        case "sign":
          res = await engine.signPdf(
            state.files[0],
            getSignatureDataUrl(),
            {
              position: document.getElementById("optSigPos").value,
              page: document.getElementById("optSigPage").value.trim(),
              width: document.getElementById("optSigWidth").value
            },
            setProgress
          );
          break;
        case "metadata":
          res = await engine.editMetadata(
            state.files[0],
            {
              title: document.getElementById("optMetaTitle").value,
              author: document.getElementById("optMetaAuthor").value,
              subject: document.getElementById("optMetaSubject").value,
              keywords: document.getElementById("optMetaKeywords").value,
              creator: document.getElementById("optMetaCreator").value,
              producer: document.getElementById("optMetaProducer").value
            },
            setProgress
          );
          break;
        case "compare":
          res = await engine.comparePdfs(state.files, setProgress);
          break;
      }

      setProgress(100, "Complete!");
      showResult(res);
      toast("Processed successfully!", "success");
    } catch (err) {
      el.progressWrap.classList.add("hidden");
      toast(err.message || "Something went wrong while processing.", "error");
    } finally {
      el.runToolBtn.disabled = false;
    }
  }

  function bindEvents() {
    window.addEventListener("scroll", () => {
      el.navbar.classList.toggle("scrolled", window.scrollY > 12);
    });

    el.toolSearch.addEventListener("input", (e) => {
      state.query = e.target.value;
      renderGrid();
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
        e.preventDefault();
        el.toolSearch.focus();
      } else if (e.key === "Escape" && !el.toolModal.classList.contains("hidden")) {
        closeModal();
      }
    });

    el.filterBar.querySelectorAll(".filter-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        el.filterBar.querySelectorAll(".filter-pill").forEach((p) => {
          p.classList.remove("active");
          p.setAttribute("aria-selected", "false");
        });
        pill.classList.add("active");
        pill.setAttribute("aria-selected", "true");
        state.category = pill.dataset.category;
        renderGrid();
      });
    });

    document.querySelectorAll("[data-jump]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.jump;
        const match = el.filterBar.querySelector(`[data-category="${target}"]`);
        if (match) match.click();
        document.getElementById("toolsSection").scrollIntoView({ behavior: "smooth" });
      });
    });

    el.resetFiltersBtn.addEventListener("click", () => {
      state.query = "";
      state.category = "all";
      el.toolSearch.value = "";
      el.filterBar.querySelector('[data-category="all"]').click();
    });

    el.closeModal.addEventListener("click", closeModal);
    el.toolModal.addEventListener("click", (e) => {
      if (e.target === el.toolModal) closeModal();
    });

    el.dropzone.addEventListener("click", () => el.fileInput.click());
    el.addMoreBtn.addEventListener("click", () => el.fileInput.click());
    el.fileInput.addEventListener("change", (e) => handleFilesAdded(e.target.files));

    ["dragenter", "dragover"].forEach((evt) => {
      el.dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        el.dropzone.classList.add("dragover");
      });
    });
    ["dragleave", "drop"].forEach((evt) => {
      el.dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        el.dropzone.classList.remove("dragover");
      });
    });
    el.dropzone.addEventListener("drop", (e) => handleFilesAdded(e.dataTransfer.files));

    el.clearWorkspaceBtn.addEventListener("click", () => {
      if (state.activeTool) openTool(state.activeTool);
    });

    el.runToolBtn.addEventListener("click", runActiveTool);
  }

  initTheme();
  bindEvents();
  renderGrid();
})();
