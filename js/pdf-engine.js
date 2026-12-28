if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

window.PDFEngine = (function () {
  const { PDFDocument, rgb, degrees, StandardFonts } = PDFLib;

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return "0 B";
    const units = ["B", "KB", "MB", "GB"];
    let i = 0;
    let val = bytes;
    while (val >= 1024 && i < units.length - 1) {
      val /= 1024;
      i++;
    }
    return `${val.toFixed(val >= 100 || i === 0 ? 0 : 2)} ${units[i]}`;
  }

  function hexToRgb(hex) {
    const clean = (hex || "#4f46e5").replace("#", "");
    const num = parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16);
    return rgb(((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255);
  }

  function parseRanges(rangeStr, totalPages) {
    const clean = (rangeStr || "").trim();
    if (!clean) return [];
    const set = new Set();
    clean.split(",").forEach((part) => {
      const seg = part.trim();
      if (!seg) return;
      if (seg.includes("-")) {
        const [aRaw, bRaw] = seg.split("-").map((s) => parseInt(s.trim(), 10));
        if (isNaN(aRaw) || isNaN(bRaw)) return;
        const start = Math.max(1, Math.min(aRaw, bRaw));
        const end = Math.min(totalPages, Math.max(aRaw, bRaw));
        for (let p = start; p <= end; p++) set.add(p - 1);
      } else {
        const n = parseInt(seg, 10);
        if (!isNaN(n) && n >= 1 && n <= totalPages) set.add(n - 1);
      }
    });
    return Array.from(set).sort((a, b) => a - b);
  }

  function stripExt(name) {
    return (name || "document").replace(/\.[^.]+$/, "");
  }

  async function readBuffer(file) {
    return await file.arrayBuffer();
  }

  async function loadPdfJs(buffer) {
    return await pdfjsLib.getDocument({ data: buffer.slice(0) }).promise;
  }

  async function renderThumbnails(file, maxWidth = 150) {
    const buffer = await readBuffer(file);
    const pdf = await loadPdfJs(buffer);
    const items = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const baseVp = page.getViewport({ scale: 1 });
      const scale = maxWidth / baseVp.width;
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext("2d");
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      items.push({ index: i - 1, pageNum: i, canvas, width: baseVp.width, height: baseVp.height });
    }
    return items;
  }

  async function mergePdfs(files, onProgress) {
    const merged = await PDFDocument.create();
    for (let i = 0; i < files.length; i++) {
      onProgress((i / files.length) * 90, `Merging ${files[i].name}…`);
      const src = await PDFDocument.load(await readBuffer(files[i]), { ignoreEncryption: true });
      const pages = await merged.copyPages(src, src.getPageIndices());
      pages.forEach((p) => merged.addPage(p));
    }
    onProgress(95, "Finalizing merged PDF…");
    const bytes = await merged.save();
    return { blob: new Blob([bytes], { type: "application/pdf" }), filename: "merged-all-in-one.pdf" };
  }

  async function splitPdf(file, opts, onProgress) {
    const buffer = await readBuffer(file);
    const src = await PDFDocument.load(buffer, { ignoreEncryption: true });
    const total = src.getPageCount();
    const base = stripExt(file.name);

    if (opts.mode === "range") {
      const indices = parseRanges(opts.ranges, total);
      if (!indices.length) throw new Error("Enter a valid page range (e.g. 1-3, 5).");
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, indices);
      copied.forEach((p) => out.addPage(p));
      onProgress(95, "Building extracted PDF…");
      const bytes = await out.save();
      return { blob: new Blob([bytes], { type: "application/pdf" }), filename: `${base}-split.pdf` };
    }

    const zip = new JSZip();
    const chunkSize = opts.mode === "every-n" ? Math.max(1, parseInt(opts.everyN, 10) || 1) : 1;
    let part = 1;
    for (let i = 0; i < total; i += chunkSize) {
      onProgress(((i + 1) / total) * 85, `Creating part ${part}…`);
      const out = await PDFDocument.create();
      const slice = [];
      for (let j = i; j < Math.min(total, i + chunkSize); j++) slice.push(j);
      const copied = await out.copyPages(src, slice);
      copied.forEach((p) => out.addPage(p));
      const bytes = await out.save();
      const label = slice.length === 1 ? `page-${slice[0] + 1}` : `pages-${slice[0] + 1}-${slice[slice.length - 1] + 1}`;
      zip.file(`${base}-${label}.pdf`, bytes);
      part++;
    }
    onProgress(95, "Bundling ZIP archive…");
    const zipBlob = await zip.generateAsync({ type: "blob" });
    return { blob: zipBlob, filename: `${base}-split.zip` };
  }

  async function removePages(file, removeSet, onProgress) {
    const src = await PDFDocument.load(await readBuffer(file), { ignoreEncryption: true });
    const total = src.getPageCount();
    const keep = [];
    for (let i = 0; i < total; i++) {
      if (!removeSet.has(i)) keep.push(i);
    }
    if (!keep.length) throw new Error("At least one page must remain in the PDF.");
    onProgress(60, "Rebuilding PDF without selected pages…");
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, keep);
    copied.forEach((p) => out.addPage(p));
    const bytes = await out.save();
    return { blob: new Blob([bytes], { type: "application/pdf" }), filename: `${stripExt(file.name)}-removed.pdf` };
  }

  async function extractPages(file, keepIndices, onProgress) {
    const src = await PDFDocument.load(await readBuffer(file), { ignoreEncryption: true });
    if (!keepIndices.length) throw new Error("Select at least one page to extract.");
    onProgress(60, "Extracting selected pages…");
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, keepIndices);
    copied.forEach((p) => out.addPage(p));
    const bytes = await out.save();
    return { blob: new Blob([bytes], { type: "application/pdf" }), filename: `${stripExt(file.name)}-extracted.pdf` };
  }

  async function organizePdf(file, pageOrder, onProgress) {
    const src = await PDFDocument.load(await readBuffer(file), { ignoreEncryption: true });
    const out = await PDFDocument.create();
    onProgress(50, "Applying custom page order…");
    const indices = pageOrder.map((p) => p.index);
    const copied = await out.copyPages(src, indices);
    copied.forEach((page, i) => {
      const extra = pageOrder[i].rotation || 0;
      if (extra) {
        const cur = page.getRotation().angle;
        page.setRotation(degrees((cur + extra) % 360));
      }
      out.addPage(page);
    });
    const bytes = await out.save();
    return { blob: new Blob([bytes], { type: "application/pdf" }), filename: `${stripExt(file.name)}-organized.pdf` };
  }

  async function rotatePdf(file, angle, pageScope, rangeStr, onProgress) {
    const src = await PDFDocument.load(await readBuffer(file), { ignoreEncryption: true });
    const total = src.getPageCount();
    const targets =
      pageScope === "range" ? parseRanges(rangeStr, total) : Array.from({ length: total }, (_, i) => i);
    if (!targets.length) throw new Error("No valid pages specified.");
    onProgress(60, "Rotating pages…");
    targets.forEach((idx) => {
      const page = src.getPage(idx);
      const cur = page.getRotation().angle;
      page.setRotation(degrees((cur + angle) % 360));
    });
    const bytes = await src.save();
    return { blob: new Blob([bytes], { type: "application/pdf" }), filename: `${stripExt(file.name)}-rotated.pdf` };
  }

  async function cropPdf(file, margins, onProgress) {
    const src = await PDFDocument.load(await readBuffer(file), { ignoreEncryption: true });
    const pages = src.getPages();
    onProgress(60, "Applying crop margins…");
    pages.forEach((page) => {
      const { width, height } = page.getSize();
      const left = Math.max(0, Number(margins.left) || 0);
      const right = Math.max(0, Number(margins.right) || 0);
      const top = Math.max(0, Number(margins.top) || 0);
      const bottom = Math.max(0, Number(margins.bottom) || 0);
      const newW = Math.max(20, width - left - right);
      const newH = Math.max(20, height - top - bottom);
      page.setCropBox(left, bottom, newW, newH);
      page.setMediaBox(left, bottom, newW, newH);
    });
    const bytes = await src.save();
    return { blob: new Blob([bytes], { type: "application/pdf" }), filename: `${stripExt(file.name)}-cropped.pdf` };
  }

  async function compressPdf(file, level, onProgress) {
    const preset = {
      low: { scale: 1.5, quality: 0.78 },
      medium: { scale: 1.2, quality: 0.58 },
      extreme: { scale: 0.9, quality: 0.38 }
    }[level] || { scale: 1.2, quality: 0.58 };

    const buffer = await readBuffer(file);
    const pdf = await loadPdfJs(buffer);
    const out = await PDFDocument.create();

    for (let i = 1; i <= pdf.numPages; i++) {
      onProgress((i / pdf.numPages) * 90, `Optimizing page ${i} of ${pdf.numPages}…`);
      const page = await pdf.getPage(i);
      const origVp = page.getViewport({ scale: 1 });
      const renderVp = page.getViewport({ scale: preset.scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(renderVp.width);
      canvas.height = Math.round(renderVp.height);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: renderVp }).promise;
      const jpgUrl = canvas.toDataURL("image/jpeg", preset.quality);
      const img = await out.embedJpg(jpgUrl);
      const newPage = out.addPage([origVp.width, origVp.height]);
      newPage.drawImage(img, { x: 0, y: 0, width: origVp.width, height: origVp.height });
    }
    const bytes = await out.save({ useObjectStreams: true });
    return {
      blob: new Blob([bytes], { type: "application/pdf" }),
      filename: `${stripExt(file.name)}-compressed.pdf`,
      originalSize: file.size
    };
  }

  async function repairFlattenPdf(file, onProgress) {
    onProgress(40, "Parsing PDF streams…");
    const src = await PDFDocument.load(await readBuffer(file), { ignoreEncryption: true });
    try {
      const form = src.getForm();
      form.flatten();
    } catch (_) {}
    onProgress(75, "Rewriting clean PDF document…");
    const out = await PDFDocument.create();
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
    const bytes = await out.save({ useObjectStreams: true });
    return { blob: new Blob([bytes], { type: "application/pdf" }), filename: `${stripExt(file.name)}-repaired.pdf` };
  }

  async function imagesToPdf(files, opts, onProgress) {
    const { jsPDF } = window.jspdf;
    const orient = opts.orientation || "portrait";
    const format = opts.pageSize || "a4";
    const margin = Number(opts.margin) || 10;

    let doc = null;
    for (let i = 0; i < files.length; i++) {
      onProgress((i / files.length) * 90, `Adding ${files[i].name}…`);
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(files[i]);
      });

      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = dataUrl;
      });

      const imgRatio = img.width / img.height;
      const isFit = format === "fit";
      const pageOrient = isFit ? (imgRatio > 1 ? "landscape" : "portrait") : orient;
      const pageFormat = isFit ? [img.width * 0.264583, img.height * 0.264583] : format;

      if (!doc) {
        doc = new jsPDF({ orientation: pageOrient, unit: "mm", format: pageFormat });
      } else {
        doc.addPage(pageFormat, pageOrient);
      }

      const pw = doc.internal.pageSize.getWidth();
      const ph = doc.internal.pageSize.getHeight();
      const availW = Math.max(10, pw - (isFit ? 0 : margin * 2));
      const availH = Math.max(10, ph - (isFit ? 0 : margin * 2));

      let dw = availW;
      let dh = dw / imgRatio;
      if (dh > availH) {
        dh = availH;
        dw = dh * imgRatio;
      }
      const x = (pw - dw) / 2;
      const y = (ph - dh) / 2;
      const imgType = dataUrl.includes("image/png") ? "PNG" : dataUrl.includes("image/webp") ? "WEBP" : "JPEG";
      doc.addImage(dataUrl, imgType, x, y, dw, dh);
    }

    onProgress(96, "Generating PDF…");
    const blob = doc.output("blob");
    return { blob, filename: "images-all-in-one.pdf" };
  }

  async function textToPdf(title, text, fontSize, onProgress) {
    if (!text.trim()) throw new Error("Enter some text or upload a .txt file first.");
    onProgress(50, "Typesetting PDF document…");
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    const margin = 18;
    let y = margin;

    if (title && title.trim()) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(18);
      const titleLines = doc.splitTextToSize(title.trim(), pw - margin * 2);
      doc.text(titleLines, margin, y);
      y += titleLines.length * 8 + 4;
      doc.setDrawColor(200, 205, 220);
      doc.line(margin, y, pw - margin, y);
      y += 8;
    }

    const size = Math.max(8, Math.min(24, Number(fontSize) || 11));
    doc.setFont("helvetica", "normal");
    doc.setFontSize(size);
    const lineH = size * 0.48;
    const lines = doc.splitTextToSize(text, pw - margin * 2);
    for (const line of lines) {
      if (y + lineH > ph - margin) {
        doc.addPage();
        y = margin;
      }
      doc.text(line, margin, y);
      y += lineH;
    }

    onProgress(95, "Saving PDF…");
    const safeTitle = (title || "notes").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "notes";
    return { blob: doc.output("blob"), filename: `${safeTitle}.pdf` };
  }

  function renderHtmlToTextBlocks(htmlString) {
    const parser = new DOMParser();
    const parsed = parser.parseFromString(htmlString, "text/html");
    const blocks = [];
    const walk = (node) => {
      if (node.nodeType !== 1) return;
      const tag = node.tagName.toLowerCase();
      if (["script", "style", "head"].includes(tag)) return;
      if (["h1", "h2", "h3", "h4"].includes(tag)) {
        const txt = node.innerText.trim();
        if (txt) blocks.push({ type: tag, text: txt });
        return;
      }
      if (tag === "p" || tag === "blockquote") {
        const txt = node.innerText.trim();
        if (txt) blocks.push({ type: "p", text: txt });
        return;
      }
      if (tag === "li") {
        const txt = node.innerText.trim();
        if (txt) blocks.push({ type: "li", text: "• " + txt });
        return;
      }
      if (tag === "pre" || tag === "code") {
        const txt = node.textContent.trim();
        if (txt && tag === "pre") blocks.push({ type: "code", text: txt });
        return;
      }
      if (tag === "tr") {
        const cells = Array.from(node.querySelectorAll("th,td")).map((c) => c.innerText.trim());
        if (cells.length) blocks.push({ type: "row", text: cells.join("  |  ") });
        return;
      }
      Array.from(node.children).forEach(walk);
    };
    walk(parsed.body);
    if (!blocks.length && parsed.body.innerText.trim()) {
      blocks.push({ type: "p", text: parsed.body.innerText.trim() });
    }
    return blocks;
  }

  async function blocksToPdf(blocks, filename, onProgress) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    const margin = 16;
    let y = margin;

    for (let i = 0; i < blocks.length; i++) {
      onProgress((i / Math.max(1, blocks.length)) * 90, "Laying out document…");
      const b = blocks[i];
      if (b.type === "h1") {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(19);
        y += 3;
      } else if (b.type === "h2") {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(14.5);
        y += 2;
      } else if (b.type === "h3" || b.type === "h4") {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(12);
        y += 1.5;
      } else if (b.type === "code") {
        doc.setFont("courier", "normal");
        doc.setFontSize(9.5);
      } else {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(10.8);
      }

      const lineH = b.type === "h1" ? 8 : b.type === "h2" ? 6.5 : 5.2;
      const lines = doc.splitTextToSize(b.text, pw - margin * 2);
      for (const line of lines) {
        if (y + lineH > ph - margin) {
          doc.addPage();
          y = margin;
        }
        doc.text(line, margin, y);
        y += lineH;
      }
      y += b.type.startsWith("h") ? 3 : 2.2;
    }

    onProgress(96, "Finalizing PDF…");
    return { blob: doc.output("blob"), filename };
  }

  async function markdownToPdf(mdText, onProgress) {
    if (!mdText.trim()) throw new Error("Enter Markdown content or upload an .md file first.");
    const html = marked.parse(mdText);
    const blocks = renderHtmlToTextBlocks(html);
    return await blocksToPdf(blocks, "markdown-document.pdf", onProgress);
  }

  async function htmlToPdf(htmlText, onProgress) {
    if (!htmlText.trim()) throw new Error("Enter HTML markup or upload an .html file first.");
    const blocks = renderHtmlToTextBlocks(htmlText);
    return await blocksToPdf(blocks, "html-document.pdf", onProgress);
  }

  async function wordToPdf(file, onProgress) {
    onProgress(35, "Reading DOCX content…");
    const buffer = await readBuffer(file);
    const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
    const blocks = renderHtmlToTextBlocks(result.value || "<p></p>");
    return await blocksToPdf(blocks, `${stripExt(file.name)}.pdf`, onProgress);
  }

  async function excelToPdf(file, onProgress) {
    onProgress(35, "Parsing spreadsheet…");
    const buffer = await readBuffer(file);
    const wb = XLSX.read(buffer, { type: "array" });
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    const margin = 12;

    wb.SheetNames.forEach((sheetName, sIdx) => {
      if (sIdx > 0) doc.addPage();
      const sheet = wb.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.text(sheetName, margin, margin + 4);
      let y = margin + 12;

      const maxCols = Math.max(1, ...rows.map((r) => r.length));
      const colW = (pw - margin * 2) / Math.min(maxCols, 10);

      rows.slice(0, 300).forEach((row, rIdx) => {
        if (y > ph - margin) {
          doc.addPage();
          y = margin + 4;
        }
        doc.setFont("helvetica", rIdx === 0 ? "bold" : "normal");
        doc.setFontSize(rIdx === 0 ? 8.5 : 8);
        if (rIdx === 0) {
          doc.setFillColor(236, 239, 250);
          doc.rect(margin, y - 4, pw - margin * 2, 6, "F");
        }
        row.slice(0, 10).forEach((cell, cIdx) => {
          const val = String(cell ?? "").slice(0, 28);
          doc.text(val, margin + cIdx * colW + 1, y);
        });
        doc.setDrawColor(230, 233, 242);
        doc.line(margin, y + 1.8, pw - margin, y + 1.8);
        y += 6;
      });
    });

    onProgress(95, "Building spreadsheet PDF…");
    return { blob: doc.output("blob"), filename: `${stripExt(file.name)}.pdf` };
  }

  async function pdfToImages(file, format, scaleVal, onProgress) {
    const buffer = await readBuffer(file);
    const pdf = await loadPdfJs(buffer);
    const zip = new JSZip();
    const ext = format === "png" ? "png" : "jpg";
    const mime = format === "png" ? "image/png" : "image/jpeg";
    const scale = Number(scaleVal) || 2;
    const base = stripExt(file.name);

    for (let i = 1; i <= pdf.numPages; i++) {
      onProgress((i / pdf.numPages) * 88, `Rendering page ${i} of ${pdf.numPages}…`);
      const page = await pdf.getPage(i);
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const blob = await new Promise((res) => canvas.toBlob(res, mime, 0.92));
      zip.file(`${base}-page-${i}.${ext}`, blob);
    }

    onProgress(95, "Packaging ZIP file…");
    const zipBlob = await zip.generateAsync({ type: "blob" });
    return { blob: zipBlob, filename: `${base}-${ext}-pages.zip` };
  }

  async function pdfToText(file, asMarkdown, onProgress) {
    const buffer = await readBuffer(file);
    const pdf = await loadPdfJs(buffer);
    const sections = [];

    for (let i = 1; i <= pdf.numPages; i++) {
      onProgress((i / pdf.numPages) * 92, `Extracting text from page ${i}…`);
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const lines = [];
      let lastY = null;
      let buf = [];
      content.items.forEach((item) => {
        const y = Math.round(item.transform[5]);
        if (lastY !== null && Math.abs(y - lastY) > 6) {
          lines.push(buf.join(" ").replace(/\s+/g, " ").trim());
          buf = [];
        }
        buf.push(item.str);
        lastY = y;
      });
      if (buf.length) lines.push(buf.join(" ").replace(/\s+/g, " ").trim());
      const body = lines.filter(Boolean).join(asMarkdown ? "\n\n" : "\n");
      sections.push(asMarkdown ? `## Page ${i}\n\n${body}` : `--- Page ${i} ---\n${body}`);
    }

    const text = sections.join("\n\n");
    const ext = asMarkdown ? "md" : "txt";
    return {
      blob: new Blob([text], { type: "text/plain;charset=utf-8" }),
      filename: `${stripExt(file.name)}.${ext}`,
      textOutput: text
    };
  }

  async function addWatermark(file, opts, onProgress) {
    const src = await PDFDocument.load(await readBuffer(file), { ignoreEncryption: true });
    const font = await src.embedFont(StandardFonts.HelveticaBold);
    const pages = src.getPages();
    const label = opts.text || "CONFIDENTIAL";
    const size = Number(opts.fontSize) || 44;
    const opacity = Math.max(0.05, Math.min(1, Number(opts.opacity) || 0.25));
    const angle = Number(opts.rotation) || -45;
    const color = hexToRgb(opts.color || "#4f46e5");

    pages.forEach((page, i) => {
      onProgress(((i + 1) / pages.length) * 90, `Stamping page ${i + 1}…`);
      const { width, height } = page.getSize();
      const textWidth = font.widthOfTextAtSize(label, size);
      let x = (width - textWidth * Math.cos((angle * Math.PI) / 180)) / 2;
      let y = (height - textWidth * Math.sin((angle * Math.PI) / 180)) / 2;
      if (opts.position === "top") y = height - 60;
      if (opts.position === "bottom") y = 45;
      page.drawText(label, { x: Math.max(12, x), y: Math.max(12, y), size, font, color, opacity, rotate: degrees(angle) });
    });

    const bytes = await src.save();
    return { blob: new Blob([bytes], { type: "application/pdf" }), filename: `${stripExt(file.name)}-watermarked.pdf` };
  }

  async function addPageNumbers(file, opts, onProgress) {
    const src = await PDFDocument.load(await readBuffer(file), { ignoreEncryption: true });
    const font = await src.embedFont(StandardFonts.Helvetica);
    const pages = src.getPages();
    const size = Number(opts.fontSize) || 10;
    const startNum = Number(opts.startNum) || 1;
    const total = pages.length;
    const prefix = opts.prefix || "";
    const showTotal = opts.showTotal !== false;
    const pos = opts.position || "bottom-center";

    pages.forEach((page, i) => {
      onProgress(((i + 1) / total) * 90, `Numbering page ${i + 1}…`);
      const { width, height } = page.getSize();
      const label = showTotal ? `${prefix}${startNum + i} / ${startNum + total - 1}` : `${prefix}${startNum + i}`;
      const tw = font.widthOfTextAtSize(label, size);
      const pad = 26;
      const x = pos.includes("left") ? pad : pos.includes("right") ? width - tw - pad : (width - tw) / 2;
      const y = pos.includes("top") ? height - pad : pad - 4;
      page.drawText(label, { x, y, size, font, color: rgb(0.25, 0.28, 0.35) });
    });

    const bytes = await src.save();
    return { blob: new Blob([bytes], { type: "application/pdf" }), filename: `${stripExt(file.name)}-numbered.pdf` };
  }

  async function signPdf(file, sigDataUrl, opts, onProgress) {
    if (!sigDataUrl) throw new Error("Draw, type, or upload a signature first.");
    const src = await PDFDocument.load(await readBuffer(file), { ignoreEncryption: true });
    const pages = src.getPages();
    const targetIdx = opts.page === "all" ? null : Math.max(0, Math.min(pages.length - 1, (Number(opts.page) || 1) - 1));
    const pngBytes = await fetch(sigDataUrl).then((r) => r.arrayBuffer());
    const sigImg = await src.embedPng(pngBytes);
    const sigW = Number(opts.width) || 150;
    const sigH = (sigImg.height / sigImg.width) * sigW;

    const applyToPage = (page) => {
      const { width, height } = page.getSize();
      const pad = 32;
      let x = width - sigW - pad;
      let y = pad;
      if (opts.position === "bottom-left") x = pad;
      if (opts.position === "bottom-center") x = (width - sigW) / 2;
      if (opts.position === "top-right") y = height - sigH - pad;
      if (opts.position === "top-left") { x = pad; y = height - sigH - pad; }
      page.drawImage(sigImg, { x, y, width: sigW, height: sigH });
    };

    onProgress(65, "Embedding signature…");
    if (targetIdx === null) pages.forEach(applyToPage);
    else applyToPage(pages[targetIdx]);

    const bytes = await src.save();
    return { blob: new Blob([bytes], { type: "application/pdf" }), filename: `${stripExt(file.name)}-signed.pdf` };
  }

  async function editMetadata(file, meta, onProgress) {
    onProgress(50, "Updating PDF metadata…");
    const src = await PDFDocument.load(await readBuffer(file), { ignoreEncryption: true });
    if (meta.title !== undefined) src.setTitle(meta.title);
    if (meta.author !== undefined) src.setAuthor(meta.author);
    if (meta.subject !== undefined) src.setSubject(meta.subject);
    if (meta.keywords !== undefined) {
      src.setKeywords(meta.keywords.split(",").map((k) => k.trim()).filter(Boolean));
    }
    if (meta.creator !== undefined) src.setCreator(meta.creator);
    if (meta.producer !== undefined) src.setProducer(meta.producer);
    const bytes = await src.save();
    return { blob: new Blob([bytes], { type: "application/pdf" }), filename: `${stripExt(file.name)}-metadata.pdf` };
  }

  async function comparePdfs(files, onProgress) {
    if (files.length < 2) throw new Error("Upload 2 PDF files to compare.");
    onProgress(40, "Inspecting both PDFs…");
    const readInfo = async (file) => {
      const buf = await readBuffer(file);
      const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
      const first = doc.getPage(0);
      const { width, height } = first ? first.getSize() : { width: 0, height: 0 };
      const jsDoc = await loadPdfJs(buf);
      let wordCount = 0;
      for (let i = 1; i <= Math.min(jsDoc.numPages, 25); i++) {
        const p = await jsDoc.getPage(i);
        const c = await p.getTextContent();
        wordCount += c.items.map((x) => x.str).join(" ").trim().split(/\s+/).filter(Boolean).length;
      }
      return {
        name: file.name,
        size: formatBytes(file.size),
        pages: doc.getPageCount(),
        dimensions: `${Math.round(width)} × ${Math.round(height)} pt`,
        title: doc.getTitle() || "—",
        author: doc.getAuthor() || "—",
        words: `${wordCount}${jsDoc.numPages > 25 ? "+ (first 25 pages)" : ""}`
      };
    };
    const [a, b] = await Promise.all([readInfo(files[0]), readInfo(files[1])]);
    onProgress(95, "Generating comparison…");
    return { compareData: [a, b] };
  }

  return {
    formatBytes,
    renderThumbnails,
    mergePdfs,
    splitPdf,
    removePages,
    extractPages,
    organizePdf,
    rotatePdf,
    cropPdf,
    compressPdf,
    repairFlattenPdf,
    imagesToPdf,
    textToPdf,
    markdownToPdf,
    htmlToPdf,
    wordToPdf,
    excelToPdf,
    pdfToImages,
    pdfToText,
    addWatermark,
    addPageNumbers,
    signPdf,
    editMetadata,
    comparePdfs
  };
})();
