function deBookHtmlToText(html) {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  tmp.querySelectorAll('p,div,br,h1,h2,h3,h4,h5,h6,li,tr,blockquote').forEach(el => {
    el.insertAdjacentText('afterend', '\n');
  });
  tmp.querySelectorAll('script,style,noscript').forEach(el => el.remove());
  return tmp.innerText
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function deZipParse(arrayBuffer) {
  const buf = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  const u16 = o => view.getUint16(o, true);
  const u32 = o => view.getUint32(o, true);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (u32(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd === -1) throw new Error('Not a valid ZIP/EPUB file.');
  const cdOffset = u32(eocd + 16);
  const cdCount = u16(eocd + 10);
  const entries = [];
  let pos = cdOffset;
  for (let i = 0; i < cdCount; i++) {
    if (u32(pos) !== 0x02014b50) break;
    const compMethod = u16(pos + 10);
    const compSize = u32(pos + 20);
    const nameLen = u16(pos + 28);
    const extraLen = u16(pos + 30);
    const commentLen = u16(pos + 32);
    const localOffset = u32(pos + 42);
    const name = new TextDecoder('utf-8').decode(buf.slice(pos + 46, pos + 46 + nameLen));
    entries.push({ name, compMethod, compSize, localOffset });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return { entries, buf, view, u16, u32 };
}

async function deDecompressDeflate(compressedBytes) {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();
  writer.write(compressedBytes);
  writer.close();
  const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}

async function deEpubExtractText(arrayBuffer) {
  const zip = deZipParse(arrayBuffer);
  const { buf, view, u16, u32 } = zip;
  async function extractBytes(entry) {
    const lh = entry.localOffset;
    const lNameLen = u16(lh + 26);
    const lExtraLen = u16(lh + 28);
    const dataStart = lh + 30 + lNameLen + lExtraLen;
    const compressed = buf.slice(dataStart, dataStart + entry.compSize);
    if (entry.compMethod === 0) return compressed;
    if (entry.compMethod === 8) return await deDecompressDeflate(compressed);
    throw new Error('Unsupported compression: ' + entry.compMethod);
  }
  async function extractText(entry) {
    return new TextDecoder('utf-8').decode(await extractBytes(entry));
  }
  const containerEntry = zip.entries.find(e => e.name === 'META-INF/container.xml');
  let opfPath = null;
  if (containerEntry) {
    const m = (await extractText(containerEntry)).match(/full-path="([^"]+\.opf)"/i);
    if (m) opfPath = m[1];
  }
  let orderedHtmlEntries = [];
  if (opfPath) {
    const opfEntry = zip.entries.find(e => e.name === opfPath);
    if (opfEntry) {
      const opfXml = await extractText(opfEntry);
      const manifest = {};
      const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
      let mm;
      const manifestRe = /<item[^>]+id="([^"]+)"[^>]+href="([^"]+)"[^>]*>/gi;
      while ((mm = manifestRe.exec(opfXml)) !== null) manifest[mm[1]] = opfDir + mm[2];
      const spineRe = /<itemref[^>]+idref="([^"]+)"/gi;
      let sm;
      while ((sm = spineRe.exec(opfXml)) !== null) {
        const href = manifest[sm[1]];
        if (href) {
          const e = zip.entries.find(en => en.name === href || en.name === href.replace(/^\//, ''));
          if (e) orderedHtmlEntries.push(e);
        }
      }
    }
  }
  if (!orderedHtmlEntries.length) {
    orderedHtmlEntries = zip.entries.filter(e =>
      /\.(xhtml|html|htm)$/i.test(e.name) && !e.name.includes('toc') && !e.name.includes('nav')
    ).sort((a, b) => a.name.localeCompare(b.name));
  }
  const parts = [];
  for (const entry of orderedHtmlEntries) parts.push(deBookHtmlToText(await extractText(entry)));
  return parts.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function deBookPopulateDropdown() {
  const sel = document.getElementById('de-book-select');
  if (!sel) return;
  if (!(window.Desktop && Desktop.isElectron && Desktop.isElectron() && typeof Desktop.listFiles === 'function')) return;
  try {
    const result = await Desktop.listFiles('customBooks', { extensions: ['.epub', '.html', '.htm', '.xhtml', '.txt'] });
    const files = result && result.ok && Array.isArray(result.files) ? result.files : [];
    if (!files.length) return;
    files.forEach(file => {
      const opt = document.createElement('option');
      opt.value = file.relativePath || file.filename;
      opt.textContent = String(file.filename).replace(/\.(epub|html?|xhtml|txt)$/i, '');
      sel.appendChild(opt);
    });
    sel.style.display = '';
  } catch (e) {
    console.warn('Could not list customBooks:', e);
  }
}

async function deBookLoadSelected() {
  const sel = document.getElementById('de-book-select');
  if (!sel || !sel.value) return;
  const relativePath = sel.value;
  const label = sel.options[sel.selectedIndex].textContent;
  sel.disabled = true;
  try {
    const result = await Desktop.readByPath('customBooks', relativePath, { encoding: 'base64' });
    if (!result || !result.ok || !result.content) throw new Error(result && result.error ? result.error : 'Could not read file.');
    const binary = atob(result.content);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const lp = relativePath.toLowerCase();
    let text;
    if (lp.endsWith('.epub')) {
      text = await deEpubExtractText(bytes.buffer);
    } else {
      const rawText = new TextDecoder('utf-8').decode(bytes);
      text = (lp.endsWith('.html') || lp.endsWith('.htm') || lp.endsWith('.xhtml'))
        ? deBookHtmlToText(rawText)
        : rawText.trim();
    }
    if (!text) throw new Error('No readable text found.');
    deBookOpenModal(text, label);
  } catch (e) {
    showToast('Could not load book: ' + e.message, true);
  } finally {
    sel.disabled = false;
    sel.value = '';
  }
}

let _deBookSearchMatches = [];
let _deBookSearchIdx = -1;

function deBookOpenModal(text, label) {
  document.getElementById('de-book-modal-title').textContent = ' ' + label;
  const ta = document.getElementById('de-book-modal-text');
  ta.value = text;
  ta.onselect = ta.onmouseup = ta.onkeyup = deBookUpdateInsertBtn;
  ta.onkeydown = function (e) {
    if (e.key === 'Enter') { e.preventDefault(); deBookSearchStep(e.shiftKey ? -1 : 1); }
  };
  document.getElementById('de-book-modal-insert').disabled = true;
  document.getElementById('de-book-search-input').value = '';
  document.getElementById('de-book-search-count').textContent = '';
  document.getElementById('de-book-search-prev').disabled = true;
  document.getElementById('de-book-search-next').disabled = true;
  _deBookSearchMatches = [];
  _deBookSearchIdx = -1;
  document.getElementById('de-book-overlay').classList.add('active');
  document.getElementById('de-book-search-input').focus();
}

function deBookUpdateInsertBtn() {
  const ta = document.getElementById('de-book-modal-text');
  document.getElementById('de-book-modal-insert').disabled = ta.selectionStart === ta.selectionEnd;
}

function deBookSearchRun() {
  const query = document.getElementById('de-book-search-input').value;
  const ta = document.getElementById('de-book-modal-text');
  const countEl = document.getElementById('de-book-search-count');
  _deBookSearchMatches = [];
  _deBookSearchIdx = -1;
  if (!query) {
    countEl.textContent = '';
    document.getElementById('de-book-search-prev').disabled = true;
    document.getElementById('de-book-search-next').disabled = true;
    return;
  }
  const text = ta.value;
  const lower = text.toLowerCase();
  const q = query.toLowerCase();
  let pos = 0;
  while (true) {
    const idx = lower.indexOf(q, pos);
    if (idx === -1) break;
    _deBookSearchMatches.push(idx);
    pos = idx + 1;
  }
  const hasMatches = _deBookSearchMatches.length > 0;
  document.getElementById('de-book-search-prev').disabled = !hasMatches;
  document.getElementById('de-book-search-next').disabled = !hasMatches;
  if (hasMatches) {
    _deBookSearchIdx = 0;
    deBookSearchHighlight(query.length);
    countEl.textContent = _deBookSearchMatches.length + ' match' + (_deBookSearchMatches.length !== 1 ? 'es' : '') + ' — press Enter ↵';
  } else {
    countEl.textContent = 'No matches';
  }
}

function deBookSearchStep(dir) {
  if (!_deBookSearchMatches.length) return;
  _deBookSearchIdx = (_deBookSearchIdx + dir + _deBookSearchMatches.length) % _deBookSearchMatches.length;
  const query = document.getElementById('de-book-search-input').value;
  deBookSearchHighlight(query.length);
  document.getElementById('de-book-modal-text').focus();
}

function deBookScrollToPos(pos) {
  const ta = document.getElementById('de-book-modal-text');
  const style = window.getComputedStyle(ta);
  const mirror = document.createElement('div');
  mirror.style.cssText =
    'position:absolute;visibility:hidden;overflow:hidden;white-space:pre-wrap;word-wrap:break-word;' +
    'width:' + ta.clientWidth + 'px;' +
    'padding:' + style.padding + ';' +
    'font:' + style.font + ';' +
    'line-height:' + style.lineHeight + ';';
  mirror.textContent = ta.value.substring(0, pos);
  document.body.appendChild(mirror);
  const top = mirror.scrollHeight;
  document.body.removeChild(mirror);
  ta.scrollTop = Math.max(0, top - ta.clientHeight / 3);
}

function deBookSearchHighlight(len) {
  const ta = document.getElementById('de-book-modal-text');
  const start = _deBookSearchMatches[_deBookSearchIdx];
  ta.setSelectionRange(start, start + len);
  deBookScrollToPos(start);
  deBookUpdateInsertBtn();
  document.getElementById('de-book-search-count').textContent =
    (_deBookSearchIdx + 1) + ' / ' + _deBookSearchMatches.length;
}

function deBookSearchKey(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    deBookSearchStep(e.shiftKey ? -1 : 1);
  }
}

function deBookInsertSelection() {
  const ta = document.getElementById('de-book-modal-text');
  const selected = ta.value.substring(ta.selectionStart, ta.selectionEnd).trim();
  if (!selected) return;
  insertTextAtCursor(selected);
  deBookCloseModal();
  showToast('Text inserted');
}

function deBookCloseModal() {
  document.getElementById('de-book-overlay').classList.remove('active');
}

// ── Table insert ──────────────────────────────────────────
function insertTable(cols, rows) {
  if (currentViewMode === 'wysiwyg' && currentDocType === 'html') {
    let tableHtml = '<table><thead><tr>';
    for (let c = 1; c <= cols; c++) tableHtml += '<th>Header ' + c + '</th>';
    tableHtml += '</tr></thead><tbody>';
    for (let r = 1; r <= rows; r++) {
      tableHtml += '<tr>';
      for (let c = 1; c <= cols; c++) tableHtml += '<td>Cell</td>';
      tableHtml += '</tr>';
    }
    tableHtml += '</tbody></table><p><br></p>';
    if (typeof deExecCmd === 'function') {
      deExecCmd('insertHTML', tableHtml);
    }
    return;
  }
  if (currentDocType === 'html') {
    let tableHtml = '<table>\n <thead>\n <tr>\n';
    for (let c = 1; c <= cols; c++) tableHtml += ' <th>Header ' + c + '</th>\n';
    tableHtml += ' </tr>\n </thead>\n <tbody>\n';
    for (let r = 1; r <= rows; r++) {
      tableHtml += ' <tr>\n';
      for (let c = 1; c <= cols; c++) tableHtml += ' <td>Cell</td>\n';
      tableHtml += ' </tr>\n';
    }
    tableHtml += ' </tbody>\n</table>\n';
    insertTextAtCursor('\n' + tableHtml + '\n');
    return;
  }
  const header = '| ' + Array.from({ length: cols }, (_, i) => 'Col ' + (i + 1)).join(' | ') + ' |';
  const sep = '| ' + Array.from({ length: cols }, () => '---').join(' | ') + ' |';
  const row = '| ' + Array.from({ length: cols }, () => ' ').join(' | ') + ' |';
  const lines = [header, sep, ...Array.from({ length: rows }, () => row)];
  insertTextAtCursor('\n' + lines.join('\n') + '\n');
}

function dePromptInsertSpreadsheet() {
  const input = document.getElementById('de-spreadsheet-input');
  if (input) {
    input.value = '';
    input.click();
  }
}

async function deHandleSpreadsheetSelect(evt) {
  const file = evt.target && evt.target.files && evt.target.files[0];
  if (!file) return;
  await deImportSpreadsheetFile(file);
  evt.target.value = '';
}

async function deImportSpreadsheetFile(file) {
  if (typeof XLSX === 'undefined') {
    showToast('Spreadsheet engine (XLSX) not available.', true);
    return;
  }
  try {
    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(buffer, { type: 'array' });
    if (!wb || !wb.SheetNames || !wb.SheetNames.length) {
      showToast('No sheets found in spreadsheet.', true);
      return;
    }
    const sheetName = wb.SheetNames[0];
    const sheet = wb.Sheets[sheetName];
    const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' });
    if (!rawRows || !rawRows.length) {
      showToast('Spreadsheet sheet is empty.', true);
      return;
    }
    const rows = rawRows.filter(r => Array.isArray(r) && r.some(c => c != null && String(c).trim() !== ''));
    if (!rows.length) {
      showToast('Spreadsheet contains no data rows.', true);
      return;
    }
    const maxCols = Math.max(...rows.map(r => r.length));
    if (maxCols === 0) return;

    const headers = Array.from({ length: maxCols }, (_, i) => {
      const val = rows[0][i];
      return (val != null && String(val).trim()) ? String(val).replace(/\|/g, '\\|').trim() : ('Col ' + (i + 1));
    });
    const sep = Array.from({ length: maxCols }, () => '---');
    const lines = [
      '| ' + headers.join(' | ') + ' |',
      '| ' + sep.join(' | ') + ' |'
    ];

    for (let i = 1; i < rows.length; i++) {
      const rowVals = Array.from({ length: maxCols }, (_, c) => {
        const v = rows[i][c];
        return (v != null ? String(v) : '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
      });
      lines.push('| ' + rowVals.join(' | ') + ' |');
    }

    const mdTable = lines.join('\n');
    insertTextAtCursor('\n' + mdTable + '\n');
    showToast((t('deSpreadsheetImportSuccess') || 'Imported table from ') + (file.name || 'spreadsheet'));
  } catch (err) {
    console.error('Failed to parse spreadsheet', err);
    showToast('Could not import spreadsheet: ' + (err && err.message ? err.message : String(err)), true);
  }
}

function initTablePicker() {
  const grid = document.getElementById('tg-grid');
  const label = document.getElementById('tg-label');
  const COLS = 6, ROWS = 6;

  for (let r = 1; r <= ROWS; r++) {
    for (let c = 1; c <= COLS; c++) {
      const cell = document.createElement('span');
      cell.className = 'tg-cell';
      cell.dataset.r = r;
      cell.dataset.c = c;
      grid.appendChild(cell);
    }
  }

  grid.addEventListener('mousemove', function (e) {
    const cell = e.target.closest('.tg-cell');
    if (!cell) return;
    const hr = +cell.dataset.r, hc = +cell.dataset.c;
    label.textContent = hc + ' × ' + hr + ' table';
    grid.querySelectorAll('.tg-cell').forEach(el => {
      el.classList.toggle('active', +el.dataset.r <= hr && +el.dataset.c <= hc);
    });
  });

  grid.addEventListener('mouseleave', function () {
    grid.querySelectorAll('.tg-cell').forEach(el => el.classList.remove('active'));
    label.textContent = '—';
  });

  grid.addEventListener('click', function (e) {
    const cell = e.target.closest('.tg-cell');
    if (!cell) return;
    const rows = +cell.dataset.r, cols = +cell.dataset.c;
    document.getElementById('table-insert-wrap').classList.remove('open');
    insertTable(cols, rows);
  });
}

// ── Image insert & paste handling ─────────────────────────
const IMAGE_MIME_MAP = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  bmp: 'image/bmp', avif: 'image/avif'
};

function getImageExtFromMime(mimeType) {
  if (!mimeType) return 'png';
  const m = mimeType.toLowerCase();
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  if (m.includes('png')) return 'png';
  if (m.includes('webp')) return 'webp';
  if (m.includes('gif')) return 'gif';
  if (m.includes('svg')) return 'svg';
  if (m.includes('bmp')) return 'bmp';
  if (m.includes('avif')) return 'avif';
  return 'png';
}

async function fixPreviewImages(container) {
  if (!container) return;
  if (!window.Desktop || !Desktop.isElectron()) return;
  const imgs = container.querySelectorAll('img[src]');
  await Promise.all([...imgs].map(async (img) => {
    const src = img.getAttribute('src');
    if (!src || src.startsWith('data:') || src.startsWith('http://') ||
      src.startsWith('https://') || src.startsWith('//')) return;
    const relativePath = decodeURIComponent(src.replace(/\?.*$/, ''));
    const filename = relativePath.split('/').pop();
    if (!filename) return;
    try {
      let resolvedRel = relativePath;
      let r = await Desktop.readByPath('docEditorDocs', relativePath, { encoding: 'base64' });
      if ((!r || !r.ok || !r.content) && currentDocSubdir && !relativePath.startsWith(currentDocSubdir + '/')) {
        resolvedRel = currentDocSubdir + '/' + relativePath;
        r = await Desktop.readByPath('docEditorDocs', resolvedRel, { encoding: 'base64' });
      }
      if (r && r.content) {
        const ext = (filename.split('.').pop() || 'png').toLowerCase();
        img.dataset.deRelPath = resolvedRel;
        img.src = 'data:' + (IMAGE_MIME_MAP[ext] || 'image/png') + ';base64,' + r.content;
      }
    } catch (e) { }
  }));
}

async function deInlineAllImages(containerOrHtml) {
  if (!containerOrHtml) return containerOrHtml;
  let div;
  let isHtmlString = false;
  if (typeof containerOrHtml === 'string') {
    div = document.createElement('div');
    div.innerHTML = containerOrHtml;
    isHtmlString = true;
  } else {
    div = containerOrHtml;
  }
  await fixPreviewImages(div);
  return isHtmlString ? div.innerHTML : div;
}

async function embedImageFile(file) {
  if (!file || !(file.type && file.type.startsWith('image/')) && !file.name) return;
  const mimeExt = getImageExtFromMime(file.type);
  
  let rawName = (file.name || '').trim();
  const isGenericName = !rawName || rawName === 'image.png' || rawName === 'image.jpg' ||
    rawName === 'image.jpeg' || rawName === 'blob' || rawName === 'image' || !rawName.includes('.');

  let name;
  if (isGenericName) {
    const now = new Date();
    const stamp = now.toISOString().slice(0, 10).replace(/-/g, '') + '_' + Date.now().toString().slice(-6);
    name = `pasted_image_${stamp}.${mimeExt}`;
  } else {
    name = rawName.replace(/\s+/g, '_').replace(/[^\w.\-]/g, '');
    if (!name.includes('.')) name += `.${mimeExt}`;
  }

  if (window.Desktop && Desktop.isElectron()) {
    try {
      const r = await Desktop.saveBlob('docEditorDocs', name, file, currentDocSubdir);
      if (r && r.ok) {
        const filename = (r.file && r.file.filename) ? r.file.filename : name;
        const imgPath = currentDocSubdir ? currentDocSubdir + '/' + filename : filename;
        const altText = filename.replace(/\.[^.]+$/, '');
        const imgHtml = '<img src="' + escHtml(imgPath) + '" alt="' + escHtml(altText) + '" />';
        if (currentViewMode === 'wysiwyg' && currentDocType === 'html') {
          if (typeof deExecCmd === 'function') deExecCmd('insertHTML', imgHtml);
        } else if (currentDocType === 'html') {
          insertTextAtCursor('\n' + imgHtml + '\n');
        } else {
          insertTextAtCursor('\n![' + altText + '](' + imgPath + ')\n');
        }
        scheduleRender();
        showToast((t('deImageSaved') || 'Image saved: ') + name);
      } else {
        showToast((t('deImageSaveFailed') || 'Image save failed: ') + (r && r.error ? r.error : 'unknown'), true);
      }
    } catch (e) {
      showToast((t('deImageError') || 'Image error: ') + e.message, true);
    }
  } else {
    // Non-Electron fallback: embed as base64 data URL
    const reader = new FileReader();
    reader.onload = function (ev) {
      const altText = name.replace(/\.[^.]+$/, '') || 'image';
      const imgHtml = '<img src="' + ev.target.result + '" alt="' + escHtml(altText) + '" />';
      if (currentViewMode === 'wysiwyg' && currentDocType === 'html') {
        if (typeof deExecCmd === 'function') deExecCmd('insertHTML', imgHtml);
      } else if (currentDocType === 'html') {
        insertTextAtCursor('\n' + imgHtml + '\n');
      } else {
        insertTextAtCursor('\n![' + altText + '](' + ev.target.result + ')\n');
      }
      scheduleRender();
      showToast(t('deImageEmbedded') || 'Image embedded');
    };
    reader.readAsDataURL(file);
  }
}

function initImageDrop() {
  const overlay = document.getElementById('img-drop-overlay');
  const mainSplit = document.getElementById('main-split');
  let dragDepth = 0;

  mainSplit.addEventListener('dragenter', function (e) {
    const dt = e.dataTransfer;
    if (!dt || ![...dt.types].includes('Files')) return;
    e.preventDefault();
    dragDepth++;
    overlay.classList.add('active');
  });

  mainSplit.addEventListener('dragleave', function () {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) overlay.classList.remove('active');
  });

  mainSplit.addEventListener('dragover', function (e) {
    if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault();
  });

  mainSplit.addEventListener('drop', async function (e) {
    dragDepth = 0;
    overlay.classList.remove('active');
    const files = e.dataTransfer && e.dataTransfer.files;
    if (!files || !files.length) return;
    const fileList = Array.from(files);
    const odtFile = fileList.find(f => (f.name || '').toLowerCase().endsWith('.odt'));
    if (odtFile) {
      e.preventDefault();
      let diskPath = '';
      if (window.Desktop && typeof window.Desktop.getPathForFile === 'function') {
        try { diskPath = window.Desktop.getPathForFile(odtFile) || ''; } catch (_) {}
      }
      if (!diskPath && odtFile.path) diskPath = odtFile.path;
      if (diskPath) {
        await loadExternalDocByAbsPath(diskPath);
      } else {
        showToast(t('deOdtDropPathError') || 'Opening dropped ODT requires file path.', true);
      }
      return;
    }
    const sheetFile = fileList.find(f => /\.(ods|xlsx|xls|csv)$/i.test(f.name || ''));
    if (sheetFile) {
      e.preventDefault();
      await deImportSpreadsheetFile(sheetFile);
      return;
    }
    const imgFile = fileList.find(f => f.type && f.type.startsWith('image/'));
    if (imgFile) { e.preventDefault(); embedImageFile(imgFile); }
  });
}

function initImagePaste() {
  window.addEventListener('paste', function (e) {
    if (e.target && e.target.closest && e.target.closest('#db-panel-wrapper, #db-import-modal')) {
      return;
    }
    const cd = e.clipboardData || window.clipboardData;
    if (!cd) return;

    const items = Array.from(cd.items || []);
    const files = Array.from(cd.files || []);

    const imgItem = items.find(it => it.kind === 'file' && it.type && it.type.startsWith('image/'));
    const imgFile = imgItem ? imgItem.getAsFile() : files.find(f => f.type && f.type.startsWith('image/'));

    if (imgFile) {
      e.preventDefault();
      e.stopPropagation();
      embedImageFile(imgFile);
    }
  }, true);
}

let _deCtxDismissCleanup = null;
let _deCtxReturnFocus = null;

function deCloseContextMenu() {
  const existing = document.getElementById('de-img-ctx-menu');
  if (existing) existing.remove();
  if (typeof _deCtxDismissCleanup === 'function') {
    _deCtxDismissCleanup();
    _deCtxDismissCleanup = null;
  }
  if (_deCtxReturnFocus && typeof _deCtxReturnFocus.focus === 'function') {
    try { _deCtxReturnFocus.focus(); } catch (_) {}
  }
  _deCtxReturnFocus = null;
}

function deCloseImageContextMenu() {
  deCloseContextMenu();
}

function deOpenContextMenu(items, clientX, clientY, returnFocusEl) {
  deCloseContextMenu();
  if (!Array.isArray(items) || items.length === 0) return null;

  var menuItems = items.slice();
  var selectedTxt = '';
  try {
    var sel = window.getSelection ? window.getSelection() : null;
    selectedTxt = sel ? String(sel.toString() || '').trim() : '';
  } catch (_) {}
  if (selectedTxt && (window.TtsMiniPlayer || window.TtsService)) {
    var readLabel = (window.i18n && typeof window.i18n.t === 'function')
      ? window.i18n.t('viewerReadAloud')
      : 'Read Aloud';
    if (!readLabel || readLabel === 'viewerReadAloud') readLabel = 'Read Aloud';
    menuItems.unshift({ sep: true });
    menuItems.unshift({
      label: readLabel,
      icon: 'volume.svg',
      handler: function () {
        if (window.TtsMiniPlayer && typeof window.TtsMiniPlayer.speak === 'function') {
          window.TtsMiniPlayer.speak(selectedTxt);
        } else if (window.TtsService && typeof window.TtsService.speak === 'function') {
          window.TtsService.speak(selectedTxt);
        }
      }
    });
  }

  _deCtxReturnFocus = returnFocusEl || document.activeElement || null;

  const menu = document.createElement('div');
  menu.id = 'de-img-ctx-menu';
  menu.className = 'de-img-ctx-menu';
  menu.setAttribute('role', 'menu');

  const itemBtns = [];
  menuItems.forEach((item) => {
    if (!item) return;
    if (item.sep) {
      const sep = document.createElement('hr');
      sep.className = 'de-ctx-sep';
      menu.appendChild(sep);
      return;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'de-img-ctx-item' + (item.danger ? ' danger' : '');
    btn.setAttribute('role', 'menuitem');
    if (item.disabled) btn.disabled = true;
    if (item.icon) {
      const icon = document.createElement('img');
      icon.src = '../assets/icons/' + item.icon;
      icon.alt = '';
      btn.appendChild(icon);
    }
    const span = document.createElement('span');
    span.textContent = item.label || '';
    btn.appendChild(span);
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const targetReturn = _deCtxReturnFocus;
      _deCtxReturnFocus = null;
      deCloseContextMenu();
      if (typeof item.handler === 'function') item.handler();
      if (targetReturn && document.contains(targetReturn) && typeof targetReturn.focus === 'function') {
        // Keep focus if handler didn't already move it elsewhere
        if (!document.activeElement || document.activeElement === document.body) {
          try { targetReturn.focus(); } catch (_) {}
        }
      }
    });
    menu.appendChild(btn);
    if (!item.disabled) itemBtns.push(btn);
  });

  if (itemBtns.length === 0) return null;

  document.body.appendChild(menu);
  const mw = menu.offsetWidth || 200;
  const mh = menu.offsetHeight || 120;
  menu.style.left = Math.max(8, Math.min(clientX, window.innerWidth - mw - 8)) + 'px';
  menu.style.top = Math.max(8, Math.min(clientY, window.innerHeight - mh - 8)) + 'px';

  setTimeout(() => itemBtns[0].focus(), 0);

  const onKeyDown = (ev) => {
    const activeIdx = itemBtns.indexOf(document.activeElement);
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      ev.stopPropagation();
      itemBtns[(activeIdx + 1) % itemBtns.length].focus();
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      ev.stopPropagation();
      itemBtns[(activeIdx - 1 + itemBtns.length) % itemBtns.length].focus();
    } else if (ev.key === 'Home') {
      ev.preventDefault();
      ev.stopPropagation();
      itemBtns[0].focus();
    } else if (ev.key === 'End') {
      ev.preventDefault();
      ev.stopPropagation();
      itemBtns[itemBtns.length - 1].focus();
    } else if (ev.key === 'Escape' || ev.key === 'Tab') {
      ev.preventDefault();
      ev.stopPropagation();
      deCloseContextMenu();
    }
  };

  const onDocDismiss = (ev) => {
    if (!menu.contains(ev.target)) {
      _deCtxReturnFocus = null;
      deCloseContextMenu();
    }
  };

  menu.addEventListener('keydown', onKeyDown);
  const timerId = setTimeout(() => {
    document.addEventListener('click', onDocDismiss);
    document.addEventListener('contextmenu', onDocDismiss);
    document.addEventListener('keydown', onKeyDown, true);
  }, 0);

  _deCtxDismissCleanup = () => {
    clearTimeout(timerId);
    document.removeEventListener('click', onDocDismiss);
    document.removeEventListener('contextmenu', onDocDismiss);
    document.removeEventListener('keydown', onKeyDown, true);
  };

  return menu;
}

window.deOpenContextMenu = deOpenContextMenu;
window.deCloseContextMenu = deCloseContextMenu;

function initImageContextMenu() {
  const containers = ['preview-pane', 'wysiwyg-editor', 'full-preview-pane', 'hist-preview-pane'];
  containers.forEach((id) => {
    const el = document.getElementById(id);
    if (!el || el.dataset.deImgCtxBound === '1') return;
    el.dataset.deImgCtxBound = '1';
    el.addEventListener('contextmenu', function (e) {
      const img = e.target && e.target.closest ? e.target.closest('img') : null;
      if (!img) {
        if (id === 'preview-pane') {
          const selText = (window.getSelection() || '').toString().trim();
          const sourceEl = e.target && e.target.closest ? e.target.closest('[data-source-line]') : null;
          const previewTarget = e.target && e.target.closest ? e.target.closest('#preview-content *') : null;
          const items = [];
          const aiEnabled = !(window.DevFeatures && typeof window.DevFeatures.isEnabled === 'function' && !window.DevFeatures.isEnabled('aiDocumentEditor'));
          if (aiEnabled && selText && typeof window.deAiOpenPopover === 'function') {
            const selObj = window.getSelection ? window.getSelection() : null;
            let anchorRect = null;
            if (selObj && selObj.rangeCount > 0) {
              try {
                const r = selObj.getRangeAt(0).getBoundingClientRect();
                if (r && (r.width > 0 || r.height > 0)) anchorRect = r;
              } catch (_) {}
            }
            const ctx = { text: selText, source: 'preview', anchorRect };
            items.push({
              icon: 'sparkles.svg',
              label: (typeof t === 'function' ? t('deAiAskTitle') : '') || 'Ask AI',
              handler: () => window.deAiOpenPopover(ctx)
            });
          }
          if (selText && typeof deLookupWordInDictionary === 'function') {
            items.push({
              icon: 'dictionary.svg',
              label: (typeof t === 'function' ? t('deLookupInDict') : '') || 'Look up in Dictionary',
              handler: () => deLookupWordInDictionary(selText)
            });
          }
          if (window.DeWordGloss && typeof window.DeWordGloss.isFeatureEnabled === 'function' && window.DeWordGloss.isFeatureEnabled()) {
            let tagText = '';
            let tagCtx = '';
            const queuedTarget = e.target && e.target.closest ? e.target.closest('.cmt-gloss-queued') : null;
            if (selText) {
              tagText = selText.replace(/\s+/g, ' ').trim();
              tagCtx = sourceEl ? (sourceEl.textContent || '') : tagText;
            } else if (queuedTarget) {
              tagText = String(queuedTarget.getAttribute('data-gloss-queued') || queuedTarget.textContent || '').trim();
              tagCtx = sourceEl ? (sourceEl.textContent || '') : tagText;
            } else if (typeof window.DeWordGloss.getWordAtPoint === 'function') {
              const tok = window.DeWordGloss.getWordAtPoint(e.clientX, e.clientY);
              if (tok && tok.word) {
                tagText = tok.word;
                tagCtx = (tok.node && tok.node.nodeValue) ? tok.node.nodeValue : (sourceEl ? (sourceEl.textContent || '') : '');
              }
            }
            const cleanTag = String(tagText || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').trim();
            if (cleanTag) {
              const lowerTag = cleanTag.toLowerCase();
              const isQueued = typeof window.DeWordGloss.getTaggedQueue === 'function' &&
                window.DeWordGloss.getTaggedQueue().some(q => q && q.lower === lowerTag);
              const shortLabel = cleanTag.length > 26 ? (cleanTag.slice(0, 25) + '…') : cleanTag;
              const tpl = isQueued
                ? ((typeof t === 'function' ? t('deGlossCtxRemoveTag') : '') || 'Remove "{w}" from Tag List')
                : ((typeof t === 'function' ? t('deGlossCtxAddTag') : '') || 'Tag "{w}" for Gloss');
              items.push({
                icon: 'bookmark.svg',
                label: tpl.replace('{w}', shortLabel),
                handler: () => {
                  if (typeof window.DeWordGloss.toggleWordInQueue === 'function') {
                    window.DeWordGloss.toggleWordInQueue(cleanTag, tagCtx);
                  }
                  const selObj = window.getSelection ? window.getSelection() : null;
                  if (selObj && !selObj.isCollapsed) {
                    try { selObj.removeAllRanges(); } catch (_) {}
                  }
                }
              });
            }
          }
          if (sourceEl && typeof mdEditor !== 'undefined' && mdEditor) {
            const lineNum = parseInt(sourceEl.getAttribute('data-source-line'), 10);
            if (Number.isFinite(lineNum) && lineNum > 0) {
              items.push({
                icon: 'file-text.svg',
                label: (typeof t === 'function' ? t('deCtxJumpToCode') : '') || 'Jump to Code Line',
                handler: () => {
                  if (window.DeCodePreviewSync) DeCodePreviewSync.suppressNext(450);
                  mdEditor.revealLineInCenter(lineNum, monaco.editor.ScrollType.Smooth);
                  mdEditor.setPosition({ lineNumber: lineNum, column: 1 });
                  mdEditor.focus();
                }
              });
            }
          }
          if (previewTarget && typeof deHandlePreviewElementClick === 'function') {
            items.push({
              icon: 'palette.svg',
              label: (typeof t === 'function' ? t('deCtxInspectStyle') : '') || 'Inspect Element Style',
              handler: () => {
                deHandlePreviewElementClick({ target: previewTarget, stopPropagation: () => {} });
                const drawer = document.getElementById('de-inspector-drawer');
                if (drawer && drawer.hidden) {
                  const styleBtn = document.getElementById('de-pill-style-btn');
                  if (styleBtn) styleBtn.click();
                }
              }
            });
          }
          if (items.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            deOpenContextMenu(items, e.clientX, e.clientY, e.target);
          }
        }
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      const relPathAttr = img.dataset.deRelPath || '';
      const rawSrc = img.getAttribute('src') || '';
      let relPath = relPathAttr;
      if (!relPath && rawSrc && !rawSrc.startsWith('data:') && !rawSrc.startsWith('http://') && !rawSrc.startsWith('https://') && !rawSrc.startsWith('blob:')) {
        const clean = decodeURIComponent(rawSrc.replace(/\?.*$/, ''));
        relPath = (typeof currentDocSubdir !== 'undefined' && currentDocSubdir && !clean.startsWith(currentDocSubdir + '/') && !clean.includes('/'))
          ? (currentDocSubdir + '/' + clean)
          : clean;
      }

      const openPdfLabel = (typeof t === 'function' ? t('fmOpenInPdfStudio') : '') || 'Open in Viewer';
      const items = [
        {
          icon: 'viewer.svg',
          label: openPdfLabel,
          handler: () => {
            if (relPath && window.Desktop && Desktop.isElectron()) {
              Desktop.openTool('viewer.html', { query: { openTarget: 'docEditorDocs', openRelPath: relPath } });
              return;
            }
            const src = img.src || rawSrc;
            if (!src) return;
            const filename = (relPath ? relPath.split('/').pop() : (img.alt || 'image.png')) || 'image.png';
            const key = 'cmt_pdf_open_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
            try {
              localStorage.setItem(key, JSON.stringify({ dataUrl: src, filename }));
            } catch (_) { return; }
            if (window.Desktop && Desktop.isElectron()) {
              Desktop.openTool('viewer.html', { query: { openStorageKey: key } });
            } else {
              window.open('viewer.html?openStorageKey=' + encodeURIComponent(key), '_blank');
            }
          }
        }
      ];

      if (relPath && window.Desktop && Desktop.isElectron()) {
        items.push({
          icon: 'saved-files.svg',
          label: (typeof t === 'function' ? t('fmOpenInSystem') : '') || 'Open file in system',
          handler: () => Desktop.openNative('docEditorDocs', relPath)
        });
        items.push({
          icon: 'file-manager.svg',
          label: (typeof t === 'function' ? t('fmOpenLocation') : '') || 'Open location',
          handler: () => Desktop.showInFolder('docEditorDocs', relPath)
        });
      }

      deOpenContextMenu(items, e.clientX, e.clientY, e.target);
    });
  });
}

// ── Monaco init ──────────────────────────────────────────
let _resolveDeBoot;
window.__deBootPromise = new Promise(function (resolve) { _resolveDeBoot = resolve; });
const _deUrlParams = new URLSearchParams(window.location.search);
const _deDetachPanel = _deUrlParams.get('detach');
const _deIsDetached = _deDetachPanel === 'css' || _deDetachPanel === 'script' || _deDetachPanel === 'minidb' || _deDetachPanel === 'inspector';
if (_deUrlParams.get('presentation') === '1') {
  _resolveDeBoot();
} else {
  require.config({ paths: { vs: '../modules/monaco-editor/min/vs' } });

  require(['vs/editor/editor.main'], async function () {
  try {
  if (typeof registerTypstLanguage === 'function') {
    registerTypstLanguage(monaco);
  }

  monaco.editor.defineTheme('cmt-markdown', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'keyword.md', foreground: 'c0397a' }, // # headings
      { token: 'strong.md', foreground: 'c0397a' }, // **bold** markers
      { token: 'emphasis.md', foreground: 'c0397a' }, // _italic_ markers
      { token: 'keyword.heading', foreground: '0d9488', fontStyle: 'bold' },
      { token: 'string.math', foreground: '2563eb' },
      { token: 'tag', foreground: 'd97706' },
      { token: 'type.identifier', foreground: '7c3aed' }
    ],
    colors: {}
  });

  if (typeof monaco.languages.registerFoldingRangeProvider === 'function' && !window._deHtmlFoldingRegistered) {
    window._deHtmlFoldingRegistered = true;
    const VOID_HTML_TAGS = new Set([
      'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
      'link', 'meta', 'param', 'source', 'track', 'wbr'
    ]);
    monaco.languages.registerFoldingRangeProvider('html', {
      provideFoldingRanges(model) {
        const ranges = [];
        const stack = [];
        const lineCount = model.getLineCount();
        let commentStart = -1;
        for (let lineNum = 1; lineNum <= lineCount; lineNum++) {
          const line = model.getLineContent(lineNum);
          if (commentStart === -1) {
            const cOpen = line.indexOf('<!--');
            if (cOpen !== -1 && line.indexOf('-->', cOpen + 4) === -1) {
              commentStart = lineNum;
            }
          } else {
            if (line.indexOf('-->') !== -1) {
              if (lineNum > commentStart) {
                ranges.push({
                  start: commentStart,
                  end: lineNum,
                  kind: monaco.languages.FoldingRangeKind.Comment
                });
              }
              commentStart = -1;
            }
            continue;
          }

          const tagRegex = /<\/?([a-zA-Z][a-zA-Z0-9:-]*)(?:\s[^>]*)?>/g;
          let m;
          while ((m = tagRegex.exec(line)) !== null) {
            const full = m[0];
            const tag = m[1].toLowerCase();
            if (VOID_HTML_TAGS.has(tag) || full.endsWith('/>')) continue;
            if (full.startsWith('</')) {
              for (let s = stack.length - 1; s >= 0; s--) {
                if (stack[s].tag === tag) {
                  const openEntry = stack.splice(s, 1)[0];
                  if (lineNum > openEntry.line) {
                    ranges.push({
                      start: openEntry.line,
                      end: lineNum,
                      kind: monaco.languages.FoldingRangeKind.Region
                    });
                  }
                  break;
                }
              }
            } else {
              stack.push({ tag, line: lineNum });
            }
          }
        }
        return ranges;
      }
    });
  }

  mdEditor = monaco.editor.create(
    document.getElementById('md-editor-container'),
    {
      value: '',
      language: 'markdown',
      theme: 'cmt-markdown',
      wordWrap: 'on',
      minimap: { enabled: false },
      fontSize: 14,
      lineNumbers: 'on',
      scrollBeyondLastLine: false,
      automaticLayout: true,
      tabSize: 2,
      renderWhitespace: 'none',
      folding: true,
      showFoldingControls: 'always',
      foldingHighlight: true,
    }
  );

  function createCssEditor() {
    if (cssEditor) return cssEditor;
    const cssEl = document.getElementById('css-editor-container');
    if (!cssEl) return null;
    cssEditor = monaco.editor.create(cssEl, {
      value: '',
      language: 'css',
      theme: 'vs',
      minimap: { enabled: false },
      fontSize: 13,
      lineNumbers: 'off',
      scrollBeyondLastLine: false,
      automaticLayout: true,
      folding: true,
      showFoldingControls: 'always',
    });
    window.cssEditor = cssEditor;
    cssEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      if (window.DeDetach && DeDetach.isDetached()) { DeDetach.requestSave(); return; }
      saveDoc();
    });
    cssEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyF, () => {
      if (window.DeCodeFormatter) DeCodeFormatter.cleanCssEditor();
    });
    cssEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyO, openDocModal);
    cssEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyN, newDoc);
    cssEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyL, () => openSyntaxHelpModal());
    cssEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyF, () => {
      if (window.DeSearchReplace) DeSearchReplace.open({ mode: 'find', editor: 'css' });
    });
    cssEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyH, () => {
      if (window.DeSearchReplace) DeSearchReplace.open({ mode: 'replace', editor: 'css' });
    });
    cssEditor.addCommand(monaco.KeyCode.F3, () => {
      if (window.DeSearchReplace) DeSearchReplace.step(1);
    });
    cssEditor.addCommand(monaco.KeyMod.Shift | monaco.KeyCode.F3, () => {
      if (window.DeSearchReplace) DeSearchReplace.step(-1);
    });
    if (typeof cssEditor.onDidFocusEditorText === 'function') {
      cssEditor.onDidFocusEditorText(() => {
        if (window.DeSearchReplace) DeSearchReplace.setFocusedEditor('css');
      });
    }
    cssEditor.addAction({
      id: 'cmt-css-add-to-custom-css-rules',
      label: window.t ? t('deCtxSaveToCssRules') : 'Save Selection to Custom CSS Rules Library…',
      keybindings: [],
      precondition: 'editorHasSelection',
      contextMenuGroupId: '1_snippets',
      contextMenuOrder: 1.1,
      run: function (ed) {
        const sel = ed.getSelection();
        const text = ed.getModel().getValueInRange(sel);
        if (!text || !text.trim()) {
          showToast(window.t ? t('dePleaseSelectText') : 'Please select some text first', true);
          return;
        }
        openAddCustomCssModal(text.trim());
      }
    });
    cssEditor.onDidChangeModelContent(function () {
      cssModified = true;
      if (cssHighlightDecorations.length > 0) {
        cssHighlightDecorations = cssEditor.deltaDecorations(cssHighlightDecorations, []);
      }
      currentStylesheetName = '@inline@';
      const cssText = cssEditor.getValue();
      document.getElementById('custom-css-style').textContent = deBuildScopedPreviewCss(cssText, '#preview-content');
      const fpCss = document.getElementById('full-preview-custom-css');
      if (fpCss) fpCss.textContent = deBuildScopedPreviewCss(cssText, '#full-preview-content');
      if (!window._deInspectorApplyingCss) scheduleRender();
      if (!deSyncingLayoutCss) {
        const parsed = deParsePageLayoutFromCss(cssText);
        if (parsed.found) {
          pageLayout = parsed.layout;
          syncPopupToState();
          applyPageLayoutToPreview();
          updatePreviewFooter();
        }
      }
      if (window.DeDetach) DeDetach.notifyCssChanged(cssText);
    });
    return cssEditor;
  }

  function createScriptEditor() {
    if (scriptEditor) return scriptEditor;
    const scriptEl = document.getElementById('script-editor-container');
    if (!scriptEl) return null;
    scriptEditor = monaco.editor.create(scriptEl, {
      value: deScriptTextCache || '',
      language: 'javascript',
      theme: 'vs',
      minimap: { enabled: false },
      fontSize: 13,
      lineNumbers: 'on',
      scrollBeyondLastLine: false,
      automaticLayout: true,
      tabSize: 2,
      folding: true,
      showFoldingControls: 'always',
    });
    window.scriptEditor = scriptEditor;
    scriptEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      if (window.DeDetach && DeDetach.isDetached()) { DeDetach.requestSave(); return; }
      saveDoc();
    });
    scriptEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyF, () => {
      if (window.DeCodeFormatter) {
        DeCodeFormatter.cleanScriptEditor();
        if (typeof showToast === 'function') showToast(window.t ? t('deCleanCodeDone') : 'Code formatted');
      }
    });
    scriptEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyO, openDocModal);
    scriptEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyN, newDoc);
    scriptEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyL, () => openSyntaxHelpModal());
    scriptEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyF, () => {
      if (window.DeSearchReplace) DeSearchReplace.open({ mode: 'find', editor: 'script' });
    });
    scriptEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyH, () => {
      if (window.DeSearchReplace) DeSearchReplace.open({ mode: 'replace', editor: 'script' });
    });
    scriptEditor.addCommand(monaco.KeyCode.F3, () => {
      if (window.DeSearchReplace) DeSearchReplace.step(1);
    });
    scriptEditor.addCommand(monaco.KeyMod.Shift | monaco.KeyCode.F3, () => {
      if (window.DeSearchReplace) DeSearchReplace.step(-1);
    });
    if (typeof scriptEditor.onDidFocusEditorText === 'function') {
      scriptEditor.onDidFocusEditorText(() => {
        if (window.DeSearchReplace) DeSearchReplace.setFocusedEditor('script');
      });
    }
    scriptEditor.onDidChangeModelContent(function () {
      if (deScriptSetting) return;
      scriptModified = true;
      docModified = true;
      if (typeof updateDocIndicator === 'function') updateDocIndicator();
      if (window.DeDetach) DeDetach.notifyScriptChanged(scriptEditor.getValue());
    });
    return scriptEditor;
  }

  window.mdEditor = mdEditor;
  window.deEnsureCssEditor = createCssEditor;
  window.deEnsureScriptEditor = createScriptEditor;

  if (!_deIsDetached || _deDetachPanel === 'css') {
    createCssEditor();
  }
  if (_deDetachPanel === 'script') {
    createScriptEditor();
  } else if (!_deIsDetached) {
    const scriptToggleBtn = document.getElementById('btn-toggle-script-editor');
    if (scriptToggleBtn) {
      scriptToggleBtn.addEventListener('click', createScriptEditor, { capture: true, once: true });
    }
    const deferScriptInit = () => {
      if (!scriptEditor) createScriptEditor();
    };
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(deferScriptInit, { timeout: 1500 });
    } else {
      setTimeout(deferScriptInit, 300);
    }
  }

  mdEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, saveDoc);
  mdEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyF, () => {
    if (window.DeCodeFormatter) DeCodeFormatter.cleanAll();
  });
  mdEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyL, () => openSyntaxHelpModal());
  mdEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyN, newDoc);
  mdEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyF, () => {
    if (window.DeSearchReplace) DeSearchReplace.open({ mode: 'find', editor: 'md' });
  });
  mdEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyH, () => {
    if (window.DeSearchReplace) DeSearchReplace.open({ mode: 'replace', editor: 'md' });
  });
  mdEditor.addCommand(monaco.KeyCode.F3, () => {
    if (window.DeSearchReplace) DeSearchReplace.step(1);
  });
  mdEditor.addCommand(monaco.KeyMod.Shift | monaco.KeyCode.F3, () => {
    if (window.DeSearchReplace) DeSearchReplace.step(-1);
  });
  if (typeof mdEditor.onDidFocusEditorText === 'function') {
    mdEditor.onDidFocusEditorText(() => {
      if (window.DeSearchReplace) DeSearchReplace.setFocusedEditor('md');
    });
  }

  mdEditor.addAction({
    id: 'cmt-add-to-syntax-snippets',
    label: window.t ? t('deCtxAddToSnippets') : 'Add Selection to Syntax Snippets…',
    keybindings: [],
    precondition: 'editorHasSelection',
    contextMenuGroupId: '1_snippets',
    contextMenuOrder: 1.1,
    run: function (ed) {
      const sel = ed.getSelection();
      const text = ed.getModel().getValueInRange(sel);
      if (!text || !text.trim()) {
        showToast(window.t ? t('dePleaseSelectText') : 'Please select some text first', true);
        return;
      }
      openAddSyntaxSnippetModal(text.trim(), currentDocType);
    }
  });

  mdEditor.addAction({
    id: 'cmt-add-to-custom-css',
    label: window.t ? t('deCtxAddToCustomCss') : 'Add Selection to Custom CSS…',
    keybindings: [],
    precondition: 'editorHasSelection',
    contextMenuGroupId: '1_snippets',
    contextMenuOrder: 1.2,
    run: function (ed) {
      const sel = ed.getSelection();
      const text = ed.getModel().getValueInRange(sel);
      if (!text || !text.trim()) {
        showToast(window.t ? t('dePleaseSelectText') : 'Please select some text first', true);
        return;
      }
      openAddCustomCssModal(text.trim());
    }
  });

  const _deIsAiEnabled = () => !(window.DevFeatures && typeof window.DevFeatures.isEnabled === 'function' && !window.DevFeatures.isEnabled('aiDocumentEditor'));
  const _deAiCtxKey = mdEditor.createContextKey('cmtAiDocumentEditorEnabled', _deIsAiEnabled());
  if (window.DevFeatures && typeof window.DevFeatures.onChange === 'function') {
    window.DevFeatures.onChange(function () {
      _deAiCtxKey.set(_deIsAiEnabled());
    });
  }

  mdEditor.addAction({
    id: 'cmt-ask-ai',
    label: window.t ? t('deAiAskTitle', 'Ask AI') : 'Ask AI',
    keybindings: [],
    precondition: 'cmtAiDocumentEditorEnabled',
    contextMenuGroupId: '1_snippets',
    contextMenuOrder: 1.25,
    run: function (ed) {
      if (!_deIsAiEnabled()) return;
      if (typeof window.deAiOpenPopover !== 'function') return;
      const sel = ed.getSelection();
      const model = ed.getModel();
      const text = (sel && model) ? model.getValueInRange(sel).trim() : '';
      let anchorRect = null;
      try {
        const pos = (sel && !sel.isEmpty()) ? sel.getStartPosition() : ed.getPosition();
        const dom = ed.getDomNode();
        const vis = pos ? ed.getScrolledVisiblePosition(pos) : null;
        if (dom && vis) {
          const base = dom.getBoundingClientRect();
          anchorRect = {
            left: base.left + vis.left,
            top: base.top + vis.top,
            right: base.left + vis.left,
            bottom: base.top + vis.top + (vis.height || 18),
            width: 0,
            height: vis.height || 18
          };
        }
      } catch (_) {}
      window.deAiOpenPopover({
        text: text,
        source: 'monaco',
        monacoRange: (sel && !sel.isEmpty()) ? sel : null,
        wysiwygRange: null,
        anchorRect: anchorRect
      });
    }
  });

  mdEditor.addAction({
    id: 'cmt-lookup-word-in-dictionary',
    label: window.t ? t('deLookupInDict', 'Look up in Dictionary') : 'Look up in Dictionary',
    keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyD],
    contextMenuGroupId: '1_snippets',
    contextMenuOrder: 1.3,
    run: function (ed) {
      const sel = ed.getSelection();
      const text = ed.getModel().getValueInRange(sel);
      deLookupWordInDictionary(text);
    }
  });

  mdEditor.addAction({
    id: 'cmt-quick-tag-word-gloss',
    label: window.t ? t('deGlossQuickTagAction', 'Tag Word for Annotation') : 'Tag Word for Annotation',
    keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyG],
    contextMenuGroupId: '1_snippets',
    contextMenuOrder: 1.35,
    run: function (ed) {
      if (!window.DeWordGloss || typeof window.DeWordGloss.toggleWordInQueue !== 'function') return;
      const model = ed.getModel();
      if (!model) return;
      const sel = ed.getSelection();
      let word = '';
      if (sel && !sel.isEmpty()) {
        word = model.getValueInRange(sel);
      } else {
        const pos = ed.getPosition();
        if (pos) {
          const hit = model.getWordAtPosition(pos);
          if (hit && hit.word) word = hit.word;
        }
      }
      const pos = ed.getPosition();
      const context = (pos && typeof model.getLineContent === 'function') ? model.getLineContent(pos.lineNumber) : '';
      window.DeWordGloss.toggleWordInQueue(word, context);
    }
  });

  mdEditor.addAction({
    id: 'cmt-insert-split-marker',
    label: window.t ? t('deCtxInsertSplitMarker') : 'Insert Split Marker (Split Here)',
    keybindings: [],
    contextMenuGroupId: '1_snippets',
    contextMenuOrder: 1.4,
    run: function (ed) {
      const pos = ed.getPosition();
      const model = ed.getModel();
      if (!pos || !model) return;
      const lineContent = model.getLineContent(pos.lineNumber);
      const marker = '<!-- cmt:split -->';
      const textToInsert = lineContent.trim()
        ? '\n' + marker + '\n'
        : marker + '\n';
      const insertPos = lineContent.trim()
        ? { startLineNumber: pos.lineNumber, startColumn: lineContent.length + 1, endLineNumber: pos.lineNumber, endColumn: lineContent.length + 1 }
        : { startLineNumber: pos.lineNumber, startColumn: 1, endLineNumber: pos.lineNumber, endColumn: lineContent.length + 1 };
      ed.executeEdits('cmt-split-marker', [{ range: insertPos, text: textToInsert, forceMoveMarkers: true }]);
      ed.focus();
      if (typeof deRefreshSplitMarkerDecorations === 'function') deRefreshSplitMarkerDecorations();
    }
  });

  mdEditor.addAction({
    id: 'cmt-fold-all-elements',
    label: window.t ? t('deCtxFoldAll') : 'Collapse All Elements',
    keybindings: [],
    contextMenuGroupId: '9_cutcopypaste',
    contextMenuOrder: 9.1,
    run: function (ed) {
      ed.trigger('cmt', 'editor.foldAll', null);
    }
  });

  mdEditor.addAction({
    id: 'cmt-unfold-all-elements',
    label: window.t ? t('deCtxUnfoldAll') : 'Expand All Elements',
    keybindings: [],
    contextMenuGroupId: '9_cutcopypaste',
    contextMenuOrder: 9.2,
    run: function (ed) {
      ed.trigger('cmt', 'editor.unfoldAll', null);
    }
  });

  let _splitDecorations = [];
  window.deRefreshSplitMarkerDecorations = function () {
    if (!mdEditor) return;
    const model = mdEditor.getModel();
    if (!model) return;
    const matches = model.findMatches('<!--\\s*cmt:split\\b[^>]*-->', false, true, false, null, false);
    const next = matches.map(m => ({
      range: new monaco.Range(m.range.startLineNumber, 1, m.range.startLineNumber, 1),
      options: {
        isWholeLine: true,
        className: 'de-monaco-split-line',
        glyphMarginClassName: 'de-monaco-split-glyph'
      }
    }));
    _splitDecorations = mdEditor.deltaDecorations(_splitDecorations, next);
  };

  mdEditor.onDidChangeModelContent(function () {
    if (wysiwygIsUpdatingFromEditor) return;
    if (mdHighlightDecorations.length > 0) {
      mdHighlightDecorations = mdEditor.deltaDecorations(mdHighlightDecorations, []);
    }
    docModified = true;
    updateDocIndicator();
    scheduleRender();
    checkTypingTriggers();
    if (typeof window.deRefreshSplitMarkerDecorations === 'function') {
      window.deRefreshSplitMarkerDecorations();
    }
    if (typeof window.deSyncEmptyHint === 'function') {
      window.deSyncEmptyHint();
    }
  });

  if (window.DeDetach && DeDetach.isDetached()) {
    DeDetach.announceReady();
    return;
  }
  await loadPersistedState();
  await openFromQueryParams(_initialSearchParams);
  renderPreview();
  if (window.DeCodePreviewSync) {
    DeCodePreviewSync.suppressNext(400);
    DeCodePreviewSync.init();
  }
  } finally {
    _resolveDeBoot();
  }
});
}

// ── Document management ──────────────────────────────────
