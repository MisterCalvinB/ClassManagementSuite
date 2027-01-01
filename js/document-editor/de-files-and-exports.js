function deNormalizeRelPath(relativePath) {
  const cleaned = String(relativePath || '')
    .replace(/\\/g, '/')
    .trim()
    .replace(/^\.\//, '')
    .replace(/^\/+|\/+$/g, '');
  return cleaned === '.' ? '' : cleaned;
}

function deJoinRelPath(basePath, childName) {
  const parts = [deNormalizeRelPath(basePath), deNormalizeRelPath(childName)].filter(Boolean);
  return parts.join('/');
}

function deBasename(relativePath) {
  const normalized = deNormalizeRelPath(relativePath);
  if (!normalized) return '';
  const idx = normalized.lastIndexOf('/');
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

function deDirname(relativePath) {
  const normalized = deNormalizeRelPath(relativePath);
  if (!normalized) return '';
  const idx = normalized.lastIndexOf('/');
  return idx >= 0 ? normalized.slice(0, idx) : '';
}

function deNativeSiblingPath(filePath, filename) {
  const source = String(filePath || '').trim();
  const name = String(filename || '').trim();
  if (!source || !name) return '';
  const slashIdx = Math.max(source.lastIndexOf('/'), source.lastIndexOf('\\'));
  if (slashIdx < 0) return name;
  return source.slice(0, slashIdx + 1) + name;
}

function deRelativeFromCurrent(relativePath, currentPath) {
  const target = deNormalizeRelPath(relativePath);
  const current = deNormalizeRelPath(currentPath);
  if (!current) return target;
  if (target === current) return '';
  const prefix = current + '/';
  return target.startsWith(prefix) ? target.slice(prefix.length) : null;
}

function deSplitTargetPath(relativePath) {
  const normalized = deNormalizeRelPath(relativePath);
  return {
    subdir: deDirname(normalized) || null,
    filename: deBasename(normalized)
  };
}

function deDocContainerPathFromBundle(bundlePath) {
  return deDirname(deNormalizeRelPath(bundlePath));
}

function deDocBaseName(filename) {
  return String(filename || '').replace(/\.(md|html)$/i, '');
}

function deDocIsBundledPath(subdir, filename) {
  const normalized = deNormalizeRelPath(subdir || '');
  if (!normalized) return false;
  return deBasename(normalized).toLowerCase() === deDocBaseName(filename).toLowerCase();
}

function deDocTargetContainerFromCurrent(subdir, filename) {
  const normalized = deNormalizeRelPath(subdir || '');
  if (!normalized) return '';
  return deDocIsBundledPath(normalized, filename)
    ? deDirname(normalized)
    : normalized;
}

function deDocFlatRelPath(subdir, filename) {
  return deJoinRelPath(subdir || '', filename || '');
}

function deDocBrowserDisplayName(relativePath) {
  return deBasename(relativePath);
}

function deTemplateBrowserDisplayName(relativePath) {
  return deBasename(relativePath).replace(/\.(md|html)$/i, '');
}

function deStylesheetBrowserDisplayName(relativePath) {
  return deBasename(relativePath);
}

async function deListTargetEntries(target, currentPath, extensions) {
  const result = await Desktop.listByPath(target, currentPath || '', {
    extensions,
    recursive: true,
    includeDirectories: true
  });
  return (result && result.ok && Array.isArray(result.files)) ? result.files : [];
}

function deBuildBundleBrowserEntries(rawEntries, currentPath, extensions, displayNameFn) {
  const folders = new Map();
  const bundleFiles = new Map();
  const directFiles = [];
  const allowedExts = new Set((extensions || []).map(ext => String(ext || '').toLowerCase()));

  rawEntries.forEach(entry => {
    const relativePath = deNormalizeRelPath(entry.relativePath || entry.filename || '');
    const inner = deRelativeFromCurrent(relativePath, currentPath);
    if (!inner) return;
    const parts = inner.split('/').filter(Boolean);
    if (!parts.length) return;

    if (entry.isDirectory) {
      if (parts.length === 1) {
        folders.set(parts[0], {
          kind: 'dir',
          name: parts[0],
          relativePath: deJoinRelPath(currentPath, parts[0])
        });
      }
      return;
    }

    if (parts.length === 1) {
      directFiles.push({
        kind: 'file',
        name: deBasename(relativePath),
        displayName: displayNameFn(relativePath),
        relativePath,
        suggestedName: deBasename(relativePath),
        isBundle: false
      });
      return;
    }

    if (parts.length === 2) {
      const folderName = parts[0];
      const fileName = parts[1];
      const ext = fileName.includes('.') ? ('.' + fileName.split('.').pop().toLowerCase()) : '';
      if (!allowedExts.has(ext)) return;
      if (fileName.toLowerCase() !== (folderName + ext).toLowerCase()) return;
      if (!bundleFiles.has(folderName)) {
        bundleFiles.set(folderName, {
          kind: 'file',
          name: fileName,
          displayName: displayNameFn(relativePath),
          relativePath,
          suggestedName: fileName,
          isBundle: true,
          bundlePath: deJoinRelPath(currentPath, folderName)
        });
      }
    }
  });

  const rows = [];
  folders.forEach((entry, folderName) => {
    if (!bundleFiles.has(folderName)) rows.push(entry);
  });
  bundleFiles.forEach(entry => rows.push(entry));
  directFiles.forEach(entry => rows.push(entry));

  rows.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1;
    return a.displayName ? a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' })
      : a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });

  return rows;
}

function deBuildPlainBrowserEntries(rawEntries, currentPath, displayNameFn) {
  const rows = [];
  rawEntries.forEach(entry => {
    const relativePath = deNormalizeRelPath(entry.relativePath || entry.filename || '');
    const inner = deRelativeFromCurrent(relativePath, currentPath);
    if (!inner) return;
    const parts = inner.split('/').filter(Boolean);
    if (!parts.length) return;

    if (entry.isDirectory) {
      if (parts.length === 1) {
        rows.push({ kind: 'dir', name: parts[0], relativePath: deJoinRelPath(currentPath, parts[0]) });
      }
      return;
    }

    if (parts.length === 1) {
      rows.push({
        kind: 'file',
        name: deBasename(relativePath),
        displayName: displayNameFn(relativePath),
        relativePath,
        suggestedName: deBasename(relativePath),
        isBundle: false
      });
    }
  });

  rows.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1;
    return (a.displayName || a.name).localeCompare((b.displayName || b.name), undefined, { sensitivity: 'base' });
  });

  return rows;
}

async function deRenderFileBrowser() {
  if (!fileBrowserState) return;
  const state = fileBrowserState;
  const body = document.getElementById('file-modal-body');
  const rawEntries = await deListTargetEntries(state.target, state.currentPath, state.extensions);
  state.entries = state.bundleMode
    ? deBuildBundleBrowserEntries(rawEntries, state.currentPath, state.extensions, state.displayNameFn)
    : deBuildPlainBrowserEntries(rawEntries, state.currentPath, state.displayNameFn);

  body.innerHTML = '';

  if (Array.isArray(state.sourceTabs) && state.sourceTabs.length) {
    const tabBar = document.createElement('div');
    tabBar.className = 'file-modal-tabs';
    state.sourceTabs.forEach(tab => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'file-modal-tab' + (tab.active ? ' active' : '') + (tab.isAction ? ' file-modal-tab-action' : '');
      btn.textContent = tab.label;
      btn.onclick = tab.onClick;
      tabBar.appendChild(btn);
    });
    body.appendChild(tabBar);
  }

  const nav = document.createElement('div');
  nav.className = 'file-browser-nav';

  const upBtn = document.createElement('button');
  upBtn.className = 'modal-toolbar-btn';
  upBtn.textContent = t('deFileBrowserUp') || 'Up';
  upBtn.disabled = !state.currentPath;
  upBtn.onclick = async () => {
    if (!state.currentPath) return;
    state.currentPath = deDirname(state.currentPath);
    await deRenderFileBrowser();
  };
  nav.appendChild(upBtn);

  const crumbs = document.createElement('div');
  crumbs.className = 'file-browser-breadcrumbs';
  const rootBtn = document.createElement('button');
  rootBtn.className = 'file-browser-crumb';
  rootBtn.textContent = state.rootLabel || (t('deFileBrowserRoot') || 'Root');
  rootBtn.onclick = async () => {
    state.currentPath = '';
    await deRenderFileBrowser();
  };
  crumbs.appendChild(rootBtn);
  const segments = state.currentPath ? state.currentPath.split('/').filter(Boolean) : [];
  let builtPath = '';
  segments.forEach(segment => {
    const sep = document.createElement('span');
    sep.className = 'file-browser-sep';
    sep.textContent = '›';
    crumbs.appendChild(sep);
    builtPath = deJoinRelPath(builtPath, segment);
    const crumbBtn = document.createElement('button');
    crumbBtn.className = 'file-browser-crumb';
    crumbBtn.textContent = segment;
    crumbBtn.onclick = async () => {
      state.currentPath = builtPath;
      await deRenderFileBrowser();
    };
    crumbs.appendChild(crumbBtn);
  });
  nav.appendChild(crumbs);

  const actions = document.createElement('div');
  actions.className = 'modal-toolbar';
  if (Array.isArray(state.toolbarButtons)) {
    state.toolbarButtons.forEach(item => {
      const btn = document.createElement('button');
      btn.className = 'modal-toolbar-btn';
      btn.textContent = item.label;
      btn.onclick = item.onClick;
      actions.appendChild(btn);
    });
  }
  if (state.allowCreateFolder) {
    const folderBtn = document.createElement('button');
    folderBtn.className = 'modal-toolbar-btn';
    folderBtn.textContent = t('deFileBrowserNewFolder') || 'New Folder';
    folderBtn.onclick = async () => {
      state.showNewFolderInput = !state.showNewFolderInput;
      if (!state.showNewFolderInput) state.newFolderName = '';
      await deRenderFileBrowser();
    };
    actions.appendChild(folderBtn);
  }
  if (actions.children.length) nav.appendChild(actions);
  body.appendChild(nav);

  if (state.allowCreateFolder && state.showNewFolderInput) {
    const folderBar = document.createElement('div');
    folderBar.className = 'file-browser-savebar';

    const folderInput = document.createElement('input');
    folderInput.className = 'modal-input';
    folderInput.id = 'file-browser-folder-input';
    folderInput.type = 'text';
    folderInput.autocomplete = 'off';
    folderInput.spellcheck = false;
    folderInput.placeholder = t('deFileBrowserFolderPrompt') || 'Folder name';
    folderInput.value = state.newFolderName || '';
    folderInput.oninput = () => {
      state.newFolderName = folderInput.value;
    };

    const createBtn = document.createElement('button');
    createBtn.className = 'modal-btn';
    createBtn.textContent = t('deFileBrowserCreateFolder') || 'Create';

    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'modal-btn modal-btn-cancel';
    cancelBtn.textContent = t('btnCancel') || 'Cancel';

    const handleCreateFolder = async () => {
      const folderName = String(folderInput.value || '').trim().replace(/[\\/:*?"<>|]/g, '');
      if (!folderName) {
        showToast(t('deFileBrowserFolderPrompt') || 'Folder name', true);
        folderInput.focus();
        return;
      }
      const folderPath = deJoinRelPath(state.currentPath, folderName);
      const r = await Desktop.createDirectoryByPath(state.target, folderPath);
      if (!r || !r.ok) {
        showToast((t('deFileBrowserFolderCreateError') || 'Could not create folder: ') + ((r && r.error) || ''), true);
        return;
      }
      state.showNewFolderInput = false;
      state.newFolderName = '';
      showToast((t('deFileBrowserFolderCreated') || 'Folder created: ') + folderName);
      await deRenderFileBrowser();
    };

    createBtn.onclick = handleCreateFolder;
    cancelBtn.onclick = async () => {
      state.showNewFolderInput = false;
      state.newFolderName = '';
      await deRenderFileBrowser();
    };
    folderInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') handleCreateFolder();
      if (e.key === 'Escape') cancelBtn.click();
    });

    folderBar.appendChild(folderInput);
    folderBar.appendChild(createBtn);
    folderBar.appendChild(cancelBtn);
    body.appendChild(folderBar);

    setTimeout(() => {
      folderInput.focus();
      folderInput.select();
    }, 40);
  }

  if (state.mode === 'save') {
    const saveBar = document.createElement('div');
    saveBar.className = 'file-browser-savebar';
    const input = document.createElement('input');
    input.className = 'modal-input';
    input.id = 'file-browser-name-input';
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = state.placeholder || '';
    input.value = state.suggestedName || '';
    const saveBtn = document.createElement('button');
    saveBtn.className = 'modal-btn';
    saveBtn.textContent = state.saveButtonLabel || (t('save') || 'Save');
    const handleSave = async () => {
      if (state.saving) return;
      const typedName = String(input.value || '').trim();
      if (!typedName) {
        showToast(t('deFileBrowserEnterName') || 'Enter a file name.', true);
        input.focus();
        return;
      }
      if (state.confirmOverwrite) {
        const existing = (state.entries || []).find(entry => entry.kind === 'file' && String(entry.suggestedName || '').toLowerCase() === typedName.toLowerCase());
        if (existing && !await showConfirm((t('deFileBrowserOverwriteConfirm') || 'Overwrite "{name}"?').replace('{name}', existing.suggestedName || typedName))) return;
      }
      state.saving = true;
      saveBtn.disabled = true;
      try {
        await state.onSave(typedName, state.currentPath);
      } finally {
        state.saving = false;
        saveBtn.disabled = false;
      }
    };
    saveBtn.onclick = handleSave;
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') handleSave();
    });
    saveBar.appendChild(input);
    saveBar.appendChild(saveBtn);
    body.appendChild(saveBar);
    setTimeout(() => {
      input.focus();
      input.select();
    }, 40);
  }

  if (!(state.entries || []).length) {
    const empty = document.createElement('div');
    empty.className = 'modal-empty';
    empty.innerHTML = state.emptyText || (t('deFileBrowserFolderEmpty') || 'This folder is empty.');
    body.appendChild(empty);
    return;
  }

  const list = document.createElement('div');
  list.className = 'file-list';
  state.entries.forEach(entry => {
    const row = document.createElement('div');
    row.className = 'file-row' + (entry.kind === 'dir' ? ' file-row-dir' : '');

    const info = document.createElement('div');
    info.className = 'file-row-info';
    info.style.cursor = 'pointer';
    info.innerHTML = '<span class="file-row-name">' + escHtml(entry.displayName || entry.name) + '</span>';
    info.onclick = async () => {
      if (entry.kind === 'dir') {
        state.currentPath = entry.relativePath;
        await deRenderFileBrowser();
        return;
      }
      if (state.mode === 'save') {
        const input = document.getElementById('file-browser-name-input');
        if (input) {
          input.value = entry.suggestedName || entry.name;
          input.focus();
          input.select();
        }
      } else {
        await state.onOpen(entry.relativePath, entry);
      }
    };
    row.appendChild(info);

    const actionBtn = document.createElement('button');
    actionBtn.className = 'file-row-btn' + (state.mode === 'save' ? ' file-row-btn-outline' : '');
    actionBtn.textContent = entry.kind === 'dir'
      ? (t('deFileBrowserOpenFolder') || 'Open')
      : (state.mode === 'save' ? (t('deFileBrowserSelectName') || 'Select') : (state.openButtonLabel || (t('deFileBrowserOpen') || 'Open')));
    actionBtn.onclick = info.onclick;
    row.appendChild(actionBtn);

    if (entry.kind === 'file' && state.mode !== 'save') {
      const newWinBtn = document.createElement('button');
      newWinBtn.className = 'file-row-btn file-row-btn-outline';
      newWinBtn.title = t('deOpenInNewWindow') || 'Open in New Window';
      newWinBtn.innerHTML = '<img src="../assets/icons/document-editor.svg" class="btn-icon" alt="" style="width:12px;height:12px;vertical-align:-1px;margin-right:4px;" />' + (t('deOpenInNewWindowShort') || 'New Window');
      newWinBtn.onclick = async (e) => {
        e.stopPropagation();
        if (window.Desktop && Desktop.isElectron()) {
          Desktop.openTool('document-editor.html', {
            newWindow: true,
            query: { editTarget: state.target || 'docEditorDocs', editRelPath: entry.relativePath }
          });
          hideModal('file-modal');
        }
      };
      row.appendChild(newWinBtn);
    }

    if (entry.kind === 'file' || (entry.kind === 'dir' && state.allowDeleteFolders)) {
      const delBtn = document.createElement('button');
      delBtn.className = 'file-row-btn file-row-btn-del';
      delBtn.textContent = t('deFileBrowserDelete') || 'Del';
      delBtn.onclick = async () => {
        const label = entry.displayName || entry.name;
        const confirmText = entry.kind === 'dir'
          ? (t('deFileBrowserDeleteFolderConfirm') || 'Delete folder "{name}"?').replace('{name}', label)
          : (t('deFileBrowserDeleteFileConfirm') || 'Delete "{name}"?').replace('{name}', label);
        if (!await showConfirm(confirmText)) return;
        await state.onDelete(entry);
        await deRenderFileBrowser();
      };
      row.appendChild(delBtn);
    }

    list.appendChild(row);
  });
  body.appendChild(list);
}

async function deOpenFileBrowser(config) {
  fileBrowserState = Object.assign({
    currentPath: '',
    toolbarButtons: [],
    allowCreateFolder: true,
    allowDeleteFolders: false,
    confirmOverwrite: false,
    bundleMode: false,
    rootLabel: t('deFileBrowserRoot') || 'Root'
  }, config || {});
  fileBrowserState.currentPath = deNormalizeRelPath(fileBrowserState.currentPath);
  document.getElementById('file-modal-title').textContent = fileBrowserState.title || 'Files';
  await deRenderFileBrowser();
  showModal('file-modal');
}

async function deApplyLoadedOdt(odtData, opts = {}) {
  mdEditor.setValue(odtData.markdown || '');
  currentDocName = opts.name || odtData.name || 'document.odt';
  currentDocSubdir = opts.subdir != null ? opts.subdir : null;
  currentEditTarget = opts.target || null;
  currentEditRelPath = opts.relPath || null;
  currentDocStoredInDocs = !!opts.storedInDocs;
  currentOpenedDiskPath = opts.diskPath || null;
  currentDocType = 'md';
  docModified = false;
  _initialLoadDone = true;
  updateDocIndicator();
  const typeBtn = document.getElementById('btn-doc-type');
  if (typeBtn) {
    typeBtn.textContent = 'ODT';
    typeBtn.classList.remove('html-mode', 'typ-mode');
  }
  if (mdEditor) monaco.editor.setModelLanguage(mdEditor.getModel(), 'markdown');
  deUpdateViewSwitcherState();
  currentDocMeta = {};
  if (odtData.layout) {
    if (odtData.layout.size) pageLayout.size = odtData.layout.size;
    if (odtData.layout.customW) pageLayout.customW = odtData.layout.customW;
    if (odtData.layout.customH) pageLayout.customH = odtData.layout.customH;
    if (odtData.layout.orientation) pageLayout.orientation = odtData.layout.orientation;
    if (odtData.layout.margins) pageLayout.margins = Object.assign({}, pageLayout.margins, odtData.layout.margins);
    if (odtData.layout.fontFamily) pageLayout.fontFamily = odtData.layout.fontFamily;
    if (odtData.layout.fontSize) pageLayout.fontSize = odtData.layout.fontSize;
    if (typeof odtData.layout.pageNumbers === 'boolean') pageLayout.pageNumbers = odtData.layout.pageNumbers;
    if (typeof syncPopupToState === 'function') syncPopupToState();
    if (typeof applyPageLayoutToPreview === 'function') applyPageLayoutToPreview();
  }
  renderPreview();
  if (Array.isArray(odtData.warnings) && odtData.warnings.length) {
    const warnMsg = (t('deOdtUnsupportedWarning') || 'ODT loaded. Some complex elements may not be preserved on save: {items}.')
      .replace('{items}', odtData.warnings.join(', '));
    showToast(warnMsg);
  } else if (opts.showLoadedToast) {
    showToast(t('deOdtLoadedNotice') || 'ODT loaded. Edits can be saved directly back to .odt.');
  }
}

async function deBuildOdtExportPayload(overrides = {}) {
  deSyncPageLayoutFromControls();
  deSyncCssEditorWithLayout(true);
  const markdown = mdEditor.getValue();
  const blocks = deBuildExportBlocksFromHtml(markdown);
  const [cssStyles, images] = await Promise.all([
    Promise.resolve(extractDocxStylesFromCss(cssEditor ? cssEditor.getValue() : '')),
    collectDocxImages(markdown)
  ]);
  return Object.assign({
    markdown,
    blocks,
    styles: cssStyles,
    defaultName: currentDocName || 'document',
    fontFamily: cssStyles.fontFamily || pageLayout.fontFamily,
    fontSize: cssStyles.fontSize || pageLayout.fontSize,
    color: cssStyles.color || null,
    lineHeight: cssStyles.lineHeight || null,
    margins: pageLayout.margins,
    size: pageLayout.size,
    customW: pageLayout.customW,
    customH: pageLayout.customH,
    orientation: pageLayout.orientation,
    imageWidth: pageLayout.imageWidth || 'auto',
    pageNumbers: !!pageLayout.pageNumbers,
    pageNumbersPos: pageLayout.pageNumbersPos || 'center',
    footer: !!pageLayout.footer,
    footerText: pageLayout.footerText || '',
    footerAlign: pageLayout.footerAlign || 'center',
    images
  }, overrides);
}

async function refreshDocList() {
  if (!window.Desktop || !Desktop.isElectron()) return [];
  try {
    const r = await Desktop.listByPath('docEditorDocs', '', { recursive: true, extensions: ['.md', '.html', '.typ', '.odt'] });
    if (!r || !r.ok || !Array.isArray(r.files)) return [];
    const hasVersionCheck = Boolean(window.LinksService && typeof window.LinksService.isDocumentVersionFile === 'function');
    return r.files.filter(f => {
      if (!f || f.isDirectory) return false;
      const rp = String(f.relativePath || f.filename || '').replace(/\\/g, '/').replace(/^\/+/, '');
      if (!rp) return false;
      const rpLower = rp.toLowerCase();
      if (rpLower.startsWith('history/') || rpLower.includes('/history/')) return false;
      if (hasVersionCheck && window.LinksService.isDocumentVersionFile(rp, f.filename)) return false;
      return true;
    });
  } catch (e) { return []; }
}

function deBuildFileModalTabs(activeTab, mode) {
  if (mode === 'save') {
    return [
      { label: t('deFileTabDocs') || 'Documents', active: activeTab === 'docs', onClick: () => { if (activeTab !== 'docs') saveDocAs(); } },
      { label: t('deFileTabTemplates') || 'Templates', active: activeTab === 'templates', onClick: () => { if (activeTab !== 'templates') saveAsTemplate(); } },
      { label: t('deFileTabSaveToDisk') || 'Save to Disk…', isAction: true, onClick: () => { hideModal('file-modal'); saveDocToFolder(); } }
    ];
  }
  return [
    { label: t('deFileTabDocs') || 'Documents', active: activeTab === 'docs', onClick: () => { if (activeTab !== 'docs') openDocModal(); } },
    { label: t('deFileTabTemplates') || 'Templates', active: activeTab === 'templates', onClick: () => { if (activeTab !== 'templates') openTemplateModal(); } },
    { label: t('deFileTabBrowseDisk') || 'Browse Disk…', isAction: true, onClick: () => { hideModal('file-modal'); openFromDisk(); } }
  ];
}

async function openDocModal() {
  fileModalMode = 'open-doc';
  await deOpenFileBrowser({
    title: t('skmDeOpen') || 'Open document',
    target: 'docEditorDocs',
    currentPath: currentDocSubdir || '',
    extensions: ['.md', '.html', '.typ', '.odt'],
    bundleMode: false,
    displayNameFn: deDocBrowserDisplayName,
    rootLabel: t('deFileBrowserDocumentsRoot') || 'Documents',
    openButtonLabel: t('deFileBrowserOpen') || 'Open',
    sourceTabs: deBuildFileModalTabs('docs', 'open'),
    emptyText: '<div>' + (t('deFileBrowserNoDocuments') || 'No saved documents yet.') + '<br>' + (t('deFileBrowserUseSaveHint') || 'Use Save to create one.') + '</div>',
    onOpen: async relativePath => {
      await loadDoc(relativePath);
    },
    onDelete: async entry => {
      await Desktop.deleteByPath('docEditorDocs', entry.relativePath).catch(() => { });
      await deDeleteLegacyManagedArtifacts(entry.name || deBasename(entry.relativePath), deDirname(entry.relativePath) || null);
    }
  });
}

async function openFromDisk() {
  if (!window.Desktop || !Desktop.isElectron()) {
    showToast(t('deOpenFromDiskNoElectron') || 'File import requires the desktop app.', true);
    return;
  }
  const r = await Desktop.pickAndReadFile([
    { name: t('deDocFilterName') || 'Documents & Spreadsheets', extensions: ['typ', 'html', 'md', 'txt', 'odt', 'ods', 'xlsx', 'csv'] },
    { name: t('deAllFilesFilter') || 'All Files', extensions: ['*'] }
  ]);
  if (!r || r.canceled) return;
  if (!r.ok) {
    showToast((t('deOpenFromDiskError') || 'Could not read file: ') + (r.error || ''), true);
    return;
  }
  const diskPath = r.path || r.filePath;
  if (diskPath && window.Desktop && Desktop.isElectron() && typeof Desktop.checkFileOpen === 'function') {
    try {
      const check = await Desktop.checkFileOpen({
        pageFile: 'document-editor.html',
        diskPath: diskPath
      });
      if (check && check.isOpen) {
        const msg = (window.t && t('deFileAlreadyOpenToast'))
          ? t('deFileAlreadyOpenToast')
          : 'This document is already open in another window.';
        showToast(msg);
        return;
      }
    } catch (_) {}
  }
  const ext = (r.name.split('.').pop() || '').toLowerCase();
  if (ext === 'odt') {
    showToast(t('deOpeningOdt') || 'Loading and converting ODT document…');
    const odtData = await Desktop.readOdtFile(r.path);
    if (!odtData || !odtData.ok) {
      showToast('Could not open ODT: ' + ((odtData && odtData.error) || 'unknown error'), true);
      return;
    }
    await deApplyLoadedOdt(odtData, {
      name: r.name,
      diskPath: r.path || null,
      showLoadedToast: true
    });
    return;
  }
  if (ext === 'ods' || ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
    try {
      const binRes = await Desktop.readDiskFile(r.path, { encoding: 'base64' });
      if (!binRes || !binRes.ok || !binRes.content) {
        showToast((t('deOpenFromDiskError') || 'Could not read file: ') + ((binRes && binRes.error) || r.name), true);
        return;
      }
      const rawBin = atob(binRes.content);
      const bytes = new Uint8Array(rawBin.length);
      for (let i = 0; i < rawBin.length; i++) bytes[i] = rawBin.charCodeAt(i);
      const fakeFile = new File([bytes], r.name);
      if (typeof deImportSpreadsheetFile === 'function') {
        await deImportSpreadsheetFile(fakeFile);
      } else {
        showToast(t('deSpreadsheetImportUnavailable') || 'Spreadsheet importer is not available.', true);
      }
    } catch (spErr) {
      showToast((t('deOpenFromDiskError') || 'Could not read file: ') + (spErr && spErr.message ? spErr.message : String(spErr)), true);
    }
    return;
  }
  const diskDocType = ext === 'typ' ? 'typ' : (ext === 'html' ? 'html' : 'md');
  const inlineState = deExtractStyleBlocks(r.content || '');
  mdEditor.setValue(inlineState.content || '');
  if (window.DeWordGloss && typeof DeWordGloss.loadFromDocument === 'function') DeWordGloss.loadFromDocument(inlineState.content || '');
  currentDocName = r.name;
  currentDocSubdir = null;
  currentEditTarget = null;
  currentEditRelPath = null;
  currentDocStoredInDocs = false;
  currentOpenedDiskPath = r.path || null;
  currentDocType = diskDocType;
  docModified = true;
  updateDocIndicator();
  const typeBtn = document.getElementById('btn-doc-type');
  if (typeBtn) {
    typeBtn.textContent = currentDocType.toUpperCase();
    typeBtn.classList.toggle('html-mode', currentDocType === 'html');
    typeBtn.classList.toggle('typ-mode', currentDocType === 'typ');
  }
  if (mdEditor) monaco.editor.setModelLanguage(mdEditor.getModel(), currentDocType === 'html' ? 'html' : (currentDocType === 'typ' ? 'typst' : 'markdown'));
  deUpdateViewSwitcherState();
  currentDocMeta = {};
  deApplyManagedDocState(inlineState.cssText || '', null);
  syncPopupToState && syncPopupToState();
  applyPageLayoutToPreview && applyPageLayoutToPreview();
  renderPreview();
  showToast((t('deOpenFromDiskSuccess') || 'Opened — save to store a copy in Documents.').replace('{name}', r.name));
}

async function saveDocToFolder() {
  if (!window.Desktop || !Desktop.isElectron()) {
    showToast(t('deSaveToFolderNoElectron') || 'File export requires the desktop app.', true);
    return;
  }

  const content = deBuildPersistedCurrentDocContent();
  const suggestedBase = (currentDocName || 'document').replace(/\.(md|html)$/i, '');
  const suggestedName = suggestedBase + '.' + currentDocType;

  const r = await Desktop.saveToDisk({
    title: t('deSaveToFolderDialogTitle') || 'Save document to folder',
    defaultPath: suggestedName,
    filters: [
      { name: t('deSaveToFolderFilterName') || 'Documents', extensions: ['typ', 'md', 'html'] },
      { name: t('deAllFilesFilter') || 'All Files', extensions: ['*'] }
    ],
    content,
    encoding: 'utf8'
  });

  if (!r || r.canceled) return;
  if (!r.ok) {
    showToast((t('deSaveToFolderError') || 'Could not save file: ') + (r.error || ''), true);
    return;
  }
  showToast((t('deSaveToFolderSuccess') || 'Saved to folder: ') + (r.name || suggestedName));
  if (window.showExportSuccessPopup && r.path) {
    showExportSuccessPopup(r.path, r.name || suggestedName);
  }
}

async function loadDoc(relativePath) {
  if (!window.Desktop || !Desktop.isElectron()) return;
  try {
    let normRel = String(relativePath || '').replace(/\\/g, '/').trim().replace(/^\/+/, '');
    if (normRel.startsWith('docEditorDocs/')) normRel = normRel.slice('docEditorDocs/'.length);
    else if (normRel.startsWith('user/document-editor/docs/')) normRel = normRel.slice('user/document-editor/docs/'.length);
    else if (normRel.startsWith('document-editor/docs/')) normRel = normRel.slice('document-editor/docs/'.length);
    else if (normRel.startsWith('doceditor/')) normRel = normRel.slice('doceditor/'.length);

    if (window.Desktop && Desktop.isElectron() && typeof Desktop.checkFileOpen === 'function') {
      try {
        const check = await Desktop.checkFileOpen({
          pageFile: 'document-editor.html',
          target: 'docEditorDocs',
          relativePath: normRel
        });
        if (check && check.isOpen) {
          const msg = (window.t && t('deFileAlreadyOpenToast'))
            ? t('deFileAlreadyOpenToast')
            : 'This document is already open in another window.';
          showToast(msg);
          hideModal('file-modal');
          return;
        }
      } catch (_) {}
    }

    if (normRel.toLowerCase().endsWith('.odt')) {
      showToast(t('deOpeningOdt') || 'Loading and converting ODT document…');
      const odtData = await Desktop.readOdtFile({ target: 'docEditorDocs', relativePath: normRel });
      if (odtData && odtData.ok) {
        hideModal('file-modal');
        await deApplyLoadedOdt(odtData, {
          name: deBasename(normRel),
          subdir: deDirname(normRel) || null,
          target: 'docEditorDocs',
          relPath: normRel,
          storedInDocs: true,
          showLoadedToast: true
        });
      } else {
        showToast('Could not open ODT: ' + ((odtData && odtData.error) || normRel), true);
      }
      return;
    }

    const r = await Desktop.readByPath('docEditorDocs', normRel);
    if (r && r.ok) {
      const inlineState = deExtractStyleBlocks(r.content || '');
      const legacy = await deLoadLegacyManagedDocState(normRel);
      const mergedCss = deMergeCssText(inlineState.cssText, legacy.cssText);
      mdEditor.setValue(inlineState.content || '');
      if (window.DeWordGloss && typeof DeWordGloss.loadFromDocument === 'function') DeWordGloss.loadFromDocument(inlineState.content || '');
      currentDocName = deBasename(normRel);
      currentDocSubdir = deDirname(normRel) || null;
      currentDocStoredInDocs = true;
      currentEditTarget = 'docEditorDocs';
      currentEditRelPath = normRel;
      currentOpenedDiskPath = null;
      const lowerRel = normRel.toLowerCase();
      currentDocType = lowerRel.endsWith('.typ') ? 'typ' : (lowerRel.endsWith('.html') ? 'html' : 'md');
      docModified = false;
      _initialLoadDone = true;
      updateDocIndicator();
      const typeBtn = document.getElementById('btn-doc-type');
      if (typeBtn) {
        typeBtn.textContent = currentDocType.toUpperCase();
        typeBtn.classList.toggle('html-mode', currentDocType === 'html');
        typeBtn.classList.toggle('typ-mode', currentDocType === 'typ');
      }
      if (mdEditor) monaco.editor.setModelLanguage(mdEditor.getModel(), currentDocType === 'html' ? 'html' : (currentDocType === 'typ' ? 'typst' : 'markdown'));
      deUpdateViewSwitcherState();
      hideModal('file-modal');
      currentDocMeta = {};
      deApplyManagedDocState(mergedCss, legacy.pageLayout);
      syncPopupToState();
      applyPageLayoutToPreview();
      renderPreview();
    } else {
      showToast('Could not open document: ' + ((r && r.error) || normRel), true);
    }
  } catch (e) { showToast('Could not load: ' + e.message, true); }
}

function deScrollToSection(section) {
  if (!section || !mdEditor) return;
  try {
    const model = mdEditor.getModel();
    if (!model) return;
    const cleanSec = decodeURIComponent(String(section)).toLowerCase().replace(/^#+/, '').trim();
    if (!cleanSec) return;
    const lineCount = model.getLineCount();
    for (let i = 1; i <= lineCount; i++) {
      const line = model.getLineContent(i).toLowerCase();
      if (line.includes(cleanSec)) {
        mdEditor.revealLineInCenter(i);
        mdEditor.setPosition({ lineNumber: i, column: 1 });
        mdEditor.focus();
        break;
      }
    }
  } catch (_) {}
}

async function openFromQueryParams(forcedParams) {
  const params = forcedParams || _initialSearchParams || new URLSearchParams(window.location.search);
  let target = params.get('editTarget') || params.get('target');
  let relPath = params.get('editRelPath') || params.get('relPath') || params.get('file');
  const absPath = params.get('editAbsPath') || params.get('editFile') || params.get('absPath');
  const section = params.get('section') || params.get('anchor');

  if (params.get('importPending') === 'draft') {
    try {
      const draftStr = sessionStorage.getItem('cmt_doc_editor_draft');
      if (draftStr) {
        sessionStorage.removeItem('cmt_doc_editor_draft');
        const draft = JSON.parse(draftStr);
        if (draft && draft.content) {
          const inlineState = deExtractStyleBlocks(draft.content || '');
          mdEditor.setValue(inlineState.content || '');
          currentDocName = draft.filename || 'export.html';
          currentDocSubdir = null;
          currentEditTarget = null;
          currentEditRelPath = null;
          currentDocStoredInDocs = false;
          currentOpenedDiskPath = null;
          const lower = currentDocName.toLowerCase();
          currentDocType = lower.endsWith('.typ') ? 'typ' : (lower.endsWith('.html') ? 'html' : 'md');
          docModified = false;
          _initialLoadDone = true;
          updateDocIndicator();
          const typeBtn = document.getElementById('btn-doc-type');
          if (typeBtn) {
            typeBtn.textContent = currentDocType.toUpperCase();
            typeBtn.classList.toggle('html-mode', currentDocType === 'html');
            typeBtn.classList.toggle('typ-mode', currentDocType === 'typ');
          }
          if (mdEditor) monaco.editor.setModelLanguage(mdEditor.getModel(), currentDocType === 'html' ? 'html' : (currentDocType === 'typ' ? 'typst' : 'markdown'));
          deUpdateViewSwitcherState();
          currentDocMeta = {};
          deApplyManagedDocState(inlineState.cssText || '', null);
          syncPopupToState && syncPopupToState();
          applyPageLayoutToPreview && applyPageLayoutToPreview();
          renderPreview();
          if (section) deScrollToSection(section);
          return;
        }
      }
    } catch (e) {}
  }

  if (absPath && String(absPath).toLowerCase().endsWith('.odt') && !target && !relPath) {
    await loadExternalDocByAbsPath(absPath);
  } else if (target || relPath) {
    if (!target) target = 'docEditorDocs';
    let normRel = String(relPath || '').replace(/\\/g, '/').trim().replace(/^\/+/, '');
    if (target === 'docEditorDocs') {
      if (normRel.startsWith('docEditorDocs/')) normRel = normRel.slice('docEditorDocs/'.length);
      else if (normRel.startsWith('user/document-editor/docs/')) normRel = normRel.slice('user/document-editor/docs/'.length);
      else if (normRel.startsWith('document-editor/docs/')) normRel = normRel.slice('document-editor/docs/'.length);
      else if (normRel.startsWith('doceditor/')) normRel = normRel.slice('doceditor/'.length);
      await loadDoc(normRel);
    } else if (target === 'user' && (normRel.startsWith('document-editor/docs/') || normRel.startsWith('doceditor/'))) {
      if (normRel.startsWith('document-editor/docs/')) normRel = normRel.slice('document-editor/docs/'.length);
      else normRel = normRel.slice('doceditor/'.length);
      await loadDoc(normRel);
    } else {
      await loadExternalDoc(target, normRel);
    }
  } else if (absPath) {
    await loadExternalDocByAbsPath(absPath);
  }

  _initialLoadDone = true;
  if (typeof window.deSyncEmptyHint === 'function') window.deSyncEmptyHint();
  if (section) {
    setTimeout(() => deScrollToSection(section), 250);
  }
  updateDeDocLinksBadge();
}

async function loadExternalDocByAbsPath(absPath) {
  if (!window.Desktop || !Desktop.isElectron()) return;
  if (typeof Desktop.checkFileOpen === 'function') {
    try {
      const check = await Desktop.checkFileOpen({
        pageFile: 'document-editor.html',
        diskPath: absPath
      });
      if (check && check.isOpen) {
        const msg = (window.t && t('deFileAlreadyOpenToast'))
          ? t('deFileAlreadyOpenToast')
          : 'This document is already open in another window.';
        showToast(msg);
        return;
      }
    } catch (_) {}
  }
  try {
    if (String(absPath).toLowerCase().endsWith('.odt')) {
      const odtData = await Desktop.readOdtFile(absPath);
      if (odtData && odtData.ok) {
        await deApplyLoadedOdt(odtData, {
          name: odtData.name || String(absPath).split(/[\\/]/).pop(),
          diskPath: absPath,
          showLoadedToast: true
        });
        return;
      }
      showToast('Could not open ODT: ' + ((odtData && odtData.error) || absPath), true);
      return;
    }
    const r = await Desktop.readDiskFile(absPath);
    if (r && r.ok) {
      const inlineState = deExtractStyleBlocks(r.content || '');
      mdEditor.setValue(inlineState.content || '');
      const filename = r.name || String(absPath).split(/[\\/]/).pop();
      currentDocName = filename;
      currentDocSubdir = null;
      currentEditTarget = null;
      currentEditRelPath = null;
      currentDocStoredInDocs = false;
      currentOpenedDiskPath = absPath;
      const lower = filename.toLowerCase();
      currentDocType = lower.endsWith('.typ') ? 'typ' : (lower.endsWith('.html') ? 'html' : 'md');
      docModified = false;
      updateDocIndicator();
      const typeBtn2 = document.getElementById('btn-doc-type');
      if (typeBtn2) {
        typeBtn2.textContent = currentDocType.toUpperCase();
        typeBtn2.classList.toggle('html-mode', currentDocType === 'html');
        typeBtn2.classList.toggle('typ-mode', currentDocType === 'typ');
      }
      if (mdEditor) monaco.editor.setModelLanguage(mdEditor.getModel(), currentDocType === 'html' ? 'html' : (currentDocType === 'typ' ? 'typst' : 'markdown'));
      deUpdateViewSwitcherState();
      currentDocMeta = {};
      deApplyManagedDocState(inlineState.cssText || '', null);
      syncPopupToState && syncPopupToState();
      applyPageLayoutToPreview && applyPageLayoutToPreview();
      renderPreview();
    } else {
      showToast('Could not open file: ' + ((r && r.error) || absPath), true);
    }
  } catch (e) {
    showToast('Could not load: ' + e.message, true);
  }
}

async function loadExternalDoc(target, relPath) {
  if (!window.Desktop || !Desktop.isElectron()) return;
  try {
    let normRel = String(relPath || '').replace(/\\/g, '/').trim().replace(/^\/+/, '');
    let effectiveTarget = target;
    if (effectiveTarget === 'docEditorDocs' && normRel.startsWith('docEditorDocs/')) {
      normRel = normRel.slice('docEditorDocs/'.length);
    } else if (effectiveTarget === 'user' && normRel.startsWith('document-editor/docs/')) {
      effectiveTarget = 'docEditorDocs';
      normRel = normRel.slice('document-editor/docs/'.length);
    } else if (effectiveTarget === 'user' && normRel.startsWith('doceditor/')) {
      effectiveTarget = 'docEditorDocs';
      normRel = normRel.slice('doceditor/'.length);
    }

    if (window.Desktop && Desktop.isElectron() && typeof Desktop.checkFileOpen === 'function') {
      try {
        const check = await Desktop.checkFileOpen({
          pageFile: 'document-editor.html',
          target: effectiveTarget,
          relativePath: normRel
        });
        if (check && check.isOpen) {
          const msg = (window.t && t('deFileAlreadyOpenToast'))
            ? t('deFileAlreadyOpenToast')
            : 'This document is already open in another window.';
          showToast(msg);
          return;
        }
      } catch (_) {}
    }

    if (normRel.toLowerCase().endsWith('.odt')) {
      showToast(t('deOpeningOdt') || 'Loading and converting ODT document…');
      const odtData = await Desktop.readOdtFile({ target: effectiveTarget, relativePath: normRel });
      if (odtData && odtData.ok) {
        const lastSlash = normRel.lastIndexOf('/');
        await deApplyLoadedOdt(odtData, {
          name: lastSlash >= 0 ? normRel.slice(lastSlash + 1) : normRel,
          subdir: lastSlash >= 0 ? normRel.slice(0, lastSlash) : null,
          target: effectiveTarget,
          relPath: normRel,
          storedInDocs: effectiveTarget === 'docEditorDocs',
          showLoadedToast: true
        });
      } else {
        showToast('Could not open ODT from ' + effectiveTarget + ': ' + ((odtData && odtData.error) || normRel), true);
      }
      return;
    }

    const r = await Desktop.readByPath(effectiveTarget, normRel);
    if (r && r.ok) {
      const inlineState = deExtractStyleBlocks(r.content || '');
      mdEditor.setValue(inlineState.content || '');
      const lastSlash = normRel.lastIndexOf('/');
      currentDocName = lastSlash >= 0 ? normRel.slice(lastSlash + 1) : normRel;
      currentDocSubdir = lastSlash >= 0 ? normRel.slice(0, lastSlash) : null;
      currentEditTarget = effectiveTarget;
      currentEditRelPath = normRel;
      currentDocStoredInDocs = (effectiveTarget === 'docEditorDocs');
      currentOpenedDiskPath = null;
      const lowerRel = normRel.toLowerCase();
      currentDocType = lowerRel.endsWith('.typ') ? 'typ' : (lowerRel.endsWith('.html') ? 'html' : 'md');
      docModified = false;
      _initialLoadDone = true;
      updateDocIndicator();
      const typeBtn2 = document.getElementById('btn-doc-type');
      if (typeBtn2) {
        typeBtn2.textContent = currentDocType.toUpperCase();
        typeBtn2.classList.toggle('html-mode', currentDocType === 'html');
        typeBtn2.classList.toggle('typ-mode', currentDocType === 'typ');
      }
      if (mdEditor) monaco.editor.setModelLanguage(mdEditor.getModel(), currentDocType === 'html' ? 'html' : (currentDocType === 'typ' ? 'typst' : 'markdown'));
      deUpdateViewSwitcherState();
      currentDocMeta = {};
      deApplyManagedDocState(inlineState.cssText || '', null);
      syncPopupToState();
      applyPageLayoutToPreview();
      renderPreview();
    } else {
      showToast('Could not open file from ' + effectiveTarget + ': ' + normRel, true);
    }
  } catch (e) { showToast('Could not load: ' + e.message, true); }
}

async function saveExternalDoc() {
  if (docSaveInProgress) return;
  docSaveInProgress = true;
  const relPath = currentEditRelPath;
  const lastSlash = relPath.lastIndexOf('/');
  const filename = lastSlash >= 0 ? relPath.slice(lastSlash + 1) : relPath;
  const subdir = lastSlash >= 0 ? relPath.slice(0, lastSlash) : null;
  try {
    if (relPath && relPath.toLowerCase().endsWith('.odt')) {
      showToast(t('deSavingOdt') || 'Saving ODT…');
      const payload = await deBuildOdtExportPayload({
        target: currentEditTarget,
        relativePath: relPath,
        defaultName: filename
      });
      const r = await Desktop.exportOdt(payload);
      if (r && r.ok) {
        cssModified = false; scriptModified = false;
        docModified = false;
        updateDocIndicator();
        showToast('Saved: ' + filename);
      } else {
        showToast('Save failed: ' + ((r && r.error) || ''), true);
      }
      return;
    }
    const content = deBuildPersistedCurrentDocContent();
    const r = await Desktop.saveText(currentEditTarget, filename, content, subdir);
    if (r && r.ok) {
      cssModified = false; scriptModified = false;
      docModified = false;
      updateDocIndicator();
      showToast('Saved: ' + filename);
    } else {
      showToast('Save failed.', true);
    }
  } catch (e) { showToast('Save error: ' + e.message, true); }
  finally { docSaveInProgress = false; }
}

async function saveDiskDoc() {
  if (docSaveInProgress) return;
  docSaveInProgress = true;
  try {
    if (currentOpenedDiskPath && currentOpenedDiskPath.toLowerCase().endsWith('.odt')) {
      showToast(t('deSavingOdt') || 'Saving ODT…');
      const payload = await deBuildOdtExportPayload({
        targetPath: currentOpenedDiskPath,
        defaultName: currentDocName || 'document'
      });
      const r = await Desktop.exportOdt(payload);
      if (r && r.ok) {
        cssModified = false; scriptModified = false;
        docModified = false;
        updateDocIndicator();
        showToast('Saved: ' + (currentDocName || currentOpenedDiskPath));
      } else {
        showToast('Save failed: ' + ((r && r.error) || ''), true);
      }
      return;
    }
    const content = deBuildPersistedCurrentDocContent();
    const r = await Desktop.writeDiskFile(currentOpenedDiskPath, content);
    if (r && r.ok) {
      cssModified = false; scriptModified = false;
      docModified = false;
      updateDocIndicator();
      showToast('Saved: ' + (currentDocName || currentOpenedDiskPath));
    } else {
      showToast('Save failed: ' + ((r && r.error) || ''), true);
    }
  } catch (e) { showToast('Save error: ' + e.message, true); }
  finally { docSaveInProgress = false; }
}

async function saveDoc() {
  if (window.DeDetach && typeof DeDetach.isDetached === 'function' && DeDetach.isDetached()) {
    DeDetach.requestSave();
    return;
  }
  if (!window.Desktop || !Desktop.isElectron()) {
    showToast('File saving requires the Electron app.', true);
    return;
  }
  if (currentEditTarget && currentEditRelPath) {
    await saveExternalDoc();
  } else if (currentOpenedDiskPath) {
    await saveDiskDoc();
  } else if (currentDocName) {
    await doSaveDoc(currentDocName);
  } else {
    const ext = '.' + currentDocType;
    await deOpenFileBrowser({
      title: t('deFileBrowserSaveDocument') || 'Save document',
      target: 'docEditorDocs',
      currentPath: currentDocSubdir || '',
      extensions: ['.md', '.html', '.typ', '.odt'],
      bundleMode: false,
      displayNameFn: deDocBrowserDisplayName,
      rootLabel: t('deFileBrowserDocumentsRoot') || 'Documents',
      mode: 'save',
      placeholder: 'my-document' + ext,
      suggestedName: currentDocName || '',
      confirmOverwrite: true,
      onSave: async (name, folderPath) => {
        let nextName = name;
        if (/\.(md|html|typ)$/i.test(nextName)) setDocType(/\.typ$/i.test(nextName) ? 'typ' : (/\.html$/i.test(nextName) ? 'html' : 'md'));
        else nextName += ext;
        await doSaveDoc(nextName, folderPath);
      }
    });
  }
}

async function saveDocAs() {
  if (!window.Desktop || !Desktop.isElectron()) return;
  const ext = '.' + currentDocType;
  await deOpenFileBrowser({
    title: t('deFileBrowserSaveDocumentAs') || 'Save document as',
    target: 'docEditorDocs',
    currentPath: currentDocSubdir || '',
    extensions: ['.md', '.html', '.typ', '.odt'],
    bundleMode: false,
    displayNameFn: deDocBrowserDisplayName,
    rootLabel: t('deFileBrowserDocumentsRoot') || 'Documents',
    mode: 'save',
    placeholder: 'my-document' + ext,
    suggestedName: currentDocName || '',
    confirmOverwrite: true,
    sourceTabs: deBuildFileModalTabs('docs', 'save'),
    onSave: async (name, folderPath) => {
      let nextName = name;
      if (/\.(md|html|typ)$/i.test(nextName)) setDocType(/\.typ$/i.test(nextName) ? 'typ' : (/\.html$/i.test(nextName) ? 'html' : 'md'));
      else nextName += ext;
      await doSaveDoc(nextName, folderPath);
    }
  });
}

async function renameDoc() {
  if (window.DeDetach && typeof DeDetach.isDetached === 'function' && DeDetach.isDetached()) {
    return;
  }
  if (!window.Desktop || !Desktop.isElectron()) {
    showToast((window.t && t('deRenameElectronRequired')) || 'File renaming requires the Electron app.', true);
    return;
  }
  const hasDiskPath = Boolean(currentOpenedDiskPath);
  const managedTarget = currentEditTarget || (currentDocStoredInDocs ? 'docEditorDocs' : null);
  const managedRelPath = currentEditRelPath || (currentDocStoredInDocs && currentDocName ? deJoinRelPath(currentDocSubdir || '', currentDocName) : null);
  if (!hasDiskPath && (!managedTarget || !managedRelPath)) {
    showToast((window.t && t('deRenameUnsaved')) || 'Save the document first before renaming it.', true);
    return;
  }

  const oldFilename = currentDocName || (hasDiskPath ? deBasename(currentOpenedDiskPath) : deBasename(managedRelPath));
  const promptLabel = (window.t && t('deRenamePrompt')) || 'New file name:';
  const nextInput = await showPrompt(promptLabel, oldFilename);
  if (nextInput === null) return;

  let newFilename = String(nextInput).trim();
  if (!newFilename) {
    showToast((window.t && t('deRenameEmpty')) || 'File name cannot be empty.', true);
    return;
  }
  if (/[\\/:*?"<>|]/.test(newFilename) || newFilename === '.' || newFilename === '..') {
    showToast((window.t && t('deRenameInvalidChars')) || 'File name contains invalid characters (\\ / : * ? " < > |).', true);
    return;
  }
  if (!/\.[a-z0-9]{1,8}$/i.test(newFilename)) {
    const extMatch = oldFilename.match(/(\.[^.]+)$/);
    if (extMatch) newFilename += extMatch[1];
  }
  if (newFilename === oldFilename) return;

  try {
    if (hasDiskPath) {
      const newDiskPath = deNativeSiblingPath(currentOpenedDiskPath, newFilename);
      const isCaseOnly = newDiskPath.toLowerCase() === currentOpenedDiskPath.toLowerCase();
      if (!isCaseOnly && typeof Desktop.statDiskFile === 'function') {
        const st = await Desktop.statDiskFile(newDiskPath);
        if (st && st.exists) {
          showToast((window.t && t('deRenameConflict')) || 'A file with that name already exists.', true);
          return;
        }
      }
      const r = await Desktop.renameDiskFile(currentOpenedDiskPath, newDiskPath);
      if (!r || !r.ok) {
        showToast(((window.t && t('deRenameFailed')) || 'Rename failed:') + ' ' + ((r && r.error) || ''), true);
        return;
      }
      currentOpenedDiskPath = r.path || newDiskPath;
      currentDocName = r.name || newFilename;
    } else {
      const dir = deDirname(managedRelPath);
      const newRelPath = deJoinRelPath(dir, newFilename);
      const isCaseOnly = newRelPath.toLowerCase() === managedRelPath.toLowerCase();
      if (!isCaseOnly && typeof Desktop.statByPath === 'function') {
        const st = await Desktop.statByPath(managedTarget, newRelPath);
        if (st && st.exists) {
          showToast((window.t && t('deRenameConflict')) || 'A file with that name already exists.', true);
          return;
        }
      }
      const r = await Desktop.renameByPath(managedTarget, managedRelPath, newRelPath);
      if (!r || !r.ok) {
        showToast(((window.t && t('deRenameFailed')) || 'Rename failed:') + ' ' + ((r && r.error) || ''), true);
        return;
      }
      const finalRelPath = (r.renamed && r.renamed.newRelativePath) ? r.renamed.newRelativePath : newRelPath;
      currentEditTarget = managedTarget;
      currentEditRelPath = finalRelPath;
      currentDocName = deBasename(finalRelPath);
      currentDocSubdir = deDirname(finalRelPath) || null;
      currentDocStoredInDocs = (managedTarget === 'docEditorDocs');
    }

    const lower = currentDocName.toLowerCase();
    const nextType = lower.endsWith('.typ') ? 'typ' : (lower.endsWith('.html') || lower.endsWith('.htm') ? 'html' : (lower.endsWith('.md') || lower.endsWith('.markdown') ? 'md' : currentDocType));
    if (nextType !== currentDocType) {
      currentDocType = nextType;
      const typeBtn = document.getElementById('btn-doc-type');
      if (typeBtn) {
        typeBtn.textContent = currentDocType.toUpperCase();
        typeBtn.classList.toggle('html-mode', currentDocType === 'html');
        typeBtn.classList.toggle('typ-mode', currentDocType === 'typ');
      }
      if (mdEditor && window.monaco && monaco.editor) {
        monaco.editor.setModelLanguage(mdEditor.getModel(), currentDocType === 'html' ? 'html' : (currentDocType === 'typ' ? 'typst' : 'markdown'));
      }
      if (typeof deUpdateViewSwitcherState === 'function') deUpdateViewSwitcherState();
      if (typeof renderPreview === 'function') renderPreview();
    }

    updateDocIndicator();
    showToast(((window.t && t('deRenamedToast')) || 'Renamed to:') + ' ' + currentDocName);
  } catch (e) {
    showToast(((window.t && t('deRenameFailed')) || 'Rename failed:') + ' ' + e.message, true);
  }
}

async function doSaveDoc(filename, folderPath = null) {
  if (!mdEditor) return;
  if (docSaveInProgress) return;
  docSaveInProgress = true;
  try {
    const targetSubdir = folderPath == null ? (currentDocSubdir || null) : (deNormalizeRelPath(folderPath) || null);
    const r = await deSaveManagedDocSnapshot('docEditorDocs', filename, targetSubdir);
    if (r && r.ok) {
      currentDocName = filename;
      currentDocSubdir = targetSubdir;
      currentDocStoredInDocs = true;
      currentEditTarget = 'docEditorDocs';
      currentEditRelPath = targetSubdir ? (targetSubdir + '/' + filename) : filename;
      currentOpenedDiskPath = null;
      docModified = false;
      updateDocIndicator();
      hideModal('file-modal');
      await deDeleteLegacyManagedArtifacts(filename, targetSubdir);
      showToast('Saved: ' + filename);
      saveHistorySnapshot(filename, deBuildPersistedCurrentDocContent());
    } else {
      showToast('Save failed: ' + (r && r.error ? r.error : 'unknown'), true);
    }
  } catch (e) { showToast('Save error: ' + e.message, true); }
  finally { docSaveInProgress = false; }
}

async function autosaveDoc() {
  if (window.DeDetach && typeof DeDetach.isDetached === 'function' && DeDetach.isDetached()) return;
  if (docSaveInProgress) return;
  if (!window.Desktop || !Desktop.isElectron() || !currentDocName || !mdEditor) return;
  const needsManagedSave = currentDocStoredInDocs && (docModified || cssModified);
  if (!needsManagedSave && !(docModified || cssModified || scriptModified)) return;
  try {
    if (currentDocStoredInDocs) {
      const r = await deSaveManagedDocSnapshot('docEditorDocs', currentDocName, currentDocSubdir || null);
      if (r && r.ok) {
        docModified = false;
        updateDocIndicator();
        await deDeleteLegacyManagedArtifacts(currentDocName, currentDocSubdir || null);
      }
    } else if (currentEditTarget && currentEditRelPath) {
      await saveExternalDoc();
    } else if (currentOpenedDiskPath) {
      await saveDiskDoc();
    }
  } catch (e) { /* silent */ }
}

async function saveAll() {
  if (!window.Desktop || !Desktop.isElectron()) {
    showToast('File saving requires the Electron app.', true);
    return;
  }
  if (currentEditTarget) {
    await saveExternalDoc();
    return;
  }
  if (currentOpenedDiskPath) {
    await saveDiskDoc();
    return;
  }
  if (currentDocName) {
    await doSaveAll(currentDocName);
  } else {
    const ext = '.' + currentDocType;
    await deOpenFileBrowser({
      title: t('deFileBrowserSaveAll') || 'Save all',
      target: 'docEditorDocs',
      currentPath: currentDocSubdir || '',
      extensions: ['.md', '.html'],
      bundleMode: false,
      displayNameFn: deDocBrowserDisplayName,
      rootLabel: t('deFileBrowserDocumentsRoot') || 'Documents',
      mode: 'save',
      placeholder: 'my-document' + ext,
      suggestedName: currentDocName || '',
      confirmOverwrite: true,
      onSave: async (name, folderPath) => {
        let nextName = name;
        if (/\.(md|html)$/i.test(nextName)) setDocType(/\.html$/i.test(nextName) ? 'html' : 'md');
        else nextName += ext;
        await doSaveAll(nextName, folderPath);
      }
    });
  }
}

async function doSaveAll(filename, folderPath = null) {
  if (!mdEditor) return;
  if (docSaveInProgress) return;
  docSaveInProgress = true;
  const targetSubdir = folderPath == null ? (currentDocSubdir || null) : (deNormalizeRelPath(folderPath) || null);
  try {
    const docR = await deSaveManagedDocSnapshot('docEditorDocs', filename, targetSubdir);
    if (docR && docR.ok) {
      currentDocName = filename;
      currentDocSubdir = targetSubdir;
      currentDocStoredInDocs = true;
      currentEditTarget = 'docEditorDocs';
      currentEditRelPath = targetSubdir ? (targetSubdir + '/' + filename) : filename;
      currentOpenedDiskPath = null;
      docModified = false;
      cssModified = false; scriptModified = false;
      updateDocIndicator();
      hideModal('file-modal');
      await deDeleteLegacyManagedArtifacts(filename, targetSubdir);
      document.getElementById('custom-css-style').textContent = deBuildScopedPreviewCss(cssEditor ? cssEditor.getValue() : '', '#preview-content');
      showToast('Saved: ' + filename);
      saveHistorySnapshot(filename, deBuildPersistedCurrentDocContent());
    } else {
      showToast('Save failed', true);
    }
  } catch (e) { showToast('Save error: ' + e.message, true); }
  finally { docSaveInProgress = false; }
}

let _deEmptyDismissed = false;
let _deFallbackRecentDoc = null;
let _deFallbackRecentChecked = false;
let _deFallbackRecentPromise = null;

function getDeLastOpenedDocInfo() {
  try {
    const rawLast = localStorage.getItem('cmt-doceditor-last-open');
    if (!rawLast) return null;
    const last = JSON.parse(rawLast);
    if (last && (last.diskPath || last.relPath || last.name)) return last;
  } catch (_) {}
  return null;
}

function getDeStoredRecentDocs() {
  const results = [];
  try {
    const rawList = localStorage.getItem('cmt-doceditor-recent-docs');
    if (rawList) {
      const parsed = JSON.parse(rawList);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && (item.diskPath || item.relPath || item.name)) results.push(item);
        }
      }
    }
  } catch (_) {}
  const last = getDeLastOpenedDocInfo();
  if (last) results.push(last);
  return results;
}

function getDeRecentDocKey(entry) {
  if (!entry) return '';
  if (entry.diskPath) return 'disk:' + String(entry.diskPath).toLowerCase();
  const target = entry.target || 'docEditorDocs';
  const rel = String(entry.relPath || entry.name || '').replace(/\\/g, '/').toLowerCase();
  return target + ':' + rel;
}

async function getDeTopRecentDocs(limit = 5) {
  const byKey = new Map();
  let diskDocKeys = null;

  if (window.Desktop && Desktop.isElectron()) {
    try {
      const files = await refreshDocList();
      if (Array.isArray(files)) {
        diskDocKeys = new Set();
        for (const f of files) {
          const relPath = String(f.relativePath || f.filename || '').replace(/\\/g, '/').replace(/^\/+/, '');
          if (!relPath) continue;
          const entry = {
            target: 'docEditorDocs',
            relPath,
            name: f.filename || deBasename(relPath),
            ts: Number(f.mtimeMs) || Number(f.createdAt) || Number(f.birthtimeMs) || 0
          };
          const key = getDeRecentDocKey(entry);
          diskDocKeys.add(key);
          byKey.set(key, entry);
        }
      }
    } catch (_) {}
  }

  for (const stored of getDeStoredRecentDocs()) {
    const key = getDeRecentDocKey(stored);
    if (!key) continue;
    const isDocEditorFile = !stored.diskPath && (!stored.target || stored.target === 'docEditorDocs');
    if (isDocEditorFile && diskDocKeys && !diskDocKeys.has(key)) {
      continue;
    }
    const existing = byKey.get(key);
    const storedTs = Number(stored.ts) || 0;
    if (!existing) {
      byKey.set(key, Object.assign({}, stored, { ts: storedTs }));
    } else if (!(Number(existing.ts) > 0) && storedTs > 0) {
      existing.ts = storedTs;
    }
  }

  const sorted = Array.from(byKey.values()).sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  if (sorted.length > 0 && !_deFallbackRecentDoc) {
    _deFallbackRecentDoc = sorted[0];
  }
  _deFallbackRecentChecked = true;
  return sorted.slice(0, limit);
}

async function resolveDeFallbackRecentDoc() {
  if (_deFallbackRecentChecked) return _deFallbackRecentDoc;
  if (_deFallbackRecentPromise) return _deFallbackRecentPromise;
  _deFallbackRecentPromise = (async () => {
    try {
      const list = await getDeTopRecentDocs(1);
      if (list.length > 0) _deFallbackRecentDoc = list[0];
    } catch (_) {
    } finally {
      _deFallbackRecentChecked = true;
      _deFallbackRecentPromise = null;
    }
    return _deFallbackRecentDoc;
  })();
  return _deFallbackRecentPromise;
}

async function openRecentDocEntry(entry) {
  if (!entry) return;
  hideModal('de-recent-docs-modal');
  if (entry.diskPath) {
    await loadExternalDocByAbsPath(entry.diskPath);
  } else if (entry.target && entry.relPath) {
    if (entry.target === 'docEditorDocs') {
      await loadDoc(entry.relPath);
    } else {
      await loadExternalDoc(entry.target, entry.relPath);
    }
  } else if (entry.name) {
    await loadDoc(entry.name);
  }
}

function renderRecentDocsModalList(listEl, docs) {
  if (!listEl) return;
  while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
  if (!docs || docs.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'de-empty-hint';
    empty.style.position = 'static';
    empty.style.pointerEvents = 'auto';
    empty.textContent = (window.t && t('deRecentModalEmpty')) || 'No recent documents found.';
    listEl.appendChild(empty);
    return;
  }

  const locale = (window.i18n && typeof i18n.getLocale === 'function') ? i18n.getLocale() : undefined;
  for (const doc of docs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'de-recent-doc-item';

    const main = document.createElement('div');
    main.className = 'de-recent-doc-main';

    const icon = document.createElement('img');
    icon.src = '../assets/icons/file-text.svg';
    icon.className = 'de-recent-doc-icon';
    icon.alt = '';
    main.appendChild(icon);

    const textWrap = document.createElement('div');
    textWrap.className = 'de-recent-doc-text';

    const nameEl = document.createElement('span');
    nameEl.className = 'de-recent-doc-name';
    const displayName = doc.name || deBasename(doc.relPath || doc.diskPath || '') || 'Document';
    nameEl.textContent = displayName;
    textWrap.appendChild(nameEl);

    const pathText = doc.diskPath || doc.relPath || '';
    if (pathText && pathText !== displayName) {
      const pathEl = document.createElement('span');
      pathEl.className = 'de-recent-doc-path';
      pathEl.textContent = pathText;
      textWrap.appendChild(pathEl);
    }
    main.appendChild(textWrap);
    btn.appendChild(main);

    const meta = document.createElement('div');
    meta.className = 'de-recent-doc-meta';

    if (doc.ts && Number(doc.ts) > 0) {
      const dateEl = document.createElement('span');
      dateEl.className = 'de-recent-doc-date';
      try {
        dateEl.textContent = new Date(Number(doc.ts)).toLocaleDateString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      } catch (_) {
        dateEl.textContent = new Date(Number(doc.ts)).toLocaleDateString();
      }
      meta.appendChild(dateEl);
    }

    const extMatch = String(displayName).match(/\.([a-z0-9]+)$/i);
    if (extMatch) {
      const badge = document.createElement('span');
      badge.className = 'de-recent-doc-badge';
      badge.textContent = extMatch[1].toUpperCase();
      meta.appendChild(badge);
    }

    btn.appendChild(meta);
    btn.addEventListener('click', () => {
      openRecentDocEntry(doc);
    });
    listEl.appendChild(btn);
  }
}

async function openRecentDocsModal() {
  const modal = document.getElementById('de-recent-docs-modal');
  const listEl = document.getElementById('de-recent-docs-list');
  if (!modal || !listEl) return;
  showModal('de-recent-docs-modal');
  const docs = await getDeTopRecentDocs(5);
  renderRecentDocsModalList(listEl, docs);
}

function updateDeRecentBtnUi(recentBtn, hasRecent) {
  if (!recentBtn) return;
  if (hasRecent) {
    recentBtn.style.display = '';
  } else {
    recentBtn.style.display = 'none';
  }
}

window.deSyncEmptyHint = function (resetDismiss) {
  if (resetDismiss) _deEmptyDismissed = false;
  const hint = document.getElementById('de-empty-hint');
  if (!hint) return;
  const hasText = Boolean(typeof mdEditor !== 'undefined' && mdEditor && mdEditor.getValue().trim());
  const nextDisplay = (!hasText && !_deEmptyDismissed) ? 'flex' : 'none';
  if (hint.style.display !== nextDisplay) {
    hint.style.display = nextDisplay;
  }
  const recentBtn = document.getElementById('de-empty-recent-btn');
  if (recentBtn) {
    const hasLocal = Boolean(getDeStoredRecentDocs().length > 0 || _deFallbackRecentDoc);
    updateDeRecentBtnUi(recentBtn, hasLocal);
    if (!hasLocal && !_deFallbackRecentChecked && window.Desktop && Desktop.isElectron()) {
      resolveDeFallbackRecentDoc().then((fallback) => {
        if (fallback) updateDeRecentBtnUi(document.getElementById('de-empty-recent-btn'), true);
      });
    }
  }
};

(function wireDeEmptyHint() {
  function bind() {
    const tplBtn = document.getElementById('de-empty-templates-btn');
    if (tplBtn && !tplBtn.dataset.wired) {
      tplBtn.dataset.wired = '1';
      tplBtn.addEventListener('click', function () {
        if (typeof openTemplateModal === 'function') openTemplateModal();
      });
    }
    const recentBtn = document.getElementById('de-empty-recent-btn');
    if (recentBtn && !recentBtn.dataset.wired) {
      recentBtn.dataset.wired = '1';
      recentBtn.addEventListener('click', function () {
        openRecentDocsModal();
      });
    }
    const recentCloseBtn = document.getElementById('de-recent-docs-close');
    if (recentCloseBtn && !recentCloseBtn.dataset.wired) {
      recentCloseBtn.dataset.wired = '1';
      recentCloseBtn.addEventListener('click', function () {
        hideModal('de-recent-docs-modal');
      });
    }
    const recentModal = document.getElementById('de-recent-docs-modal');
    if (recentModal && !recentModal.dataset.wired) {
      recentModal.dataset.wired = '1';
      recentModal.addEventListener('click', function (ev) {
        if (ev.target === recentModal) hideModal('de-recent-docs-modal');
      });
    }
    const blankBtn = document.getElementById('de-empty-blank-btn');
    if (blankBtn && !blankBtn.dataset.wired) {
      blankBtn.dataset.wired = '1';
      blankBtn.addEventListener('click', function () {
        _deEmptyDismissed = true;
        window.deSyncEmptyHint();
        if (typeof mdEditor !== 'undefined' && mdEditor && typeof mdEditor.focus === 'function') {
          mdEditor.focus();
        }
      });
    }
    window.deSyncEmptyHint();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();

async function newDoc() {
  if (docModified && mdEditor && mdEditor.getValue().trim()) {
    if (!await showConfirm('Discard unsaved changes?')) return;
  }
  _initialLoadDone = true;
  mdEditor && mdEditor.setValue('');
  if (window.DeWordGloss && typeof DeWordGloss.loadFromDocument === 'function') DeWordGloss.loadFromDocument('');
  currentDocName = null;
  currentDocSubdir = null;
  currentEditTarget = null;
  currentEditRelPath = null;
  currentDocStoredInDocs = false;
  currentOpenedDiskPath = null;
  currentDocMeta = {};
  docModified = false;
  updateDocIndicator();
  deApplyManagedDocState('', null);
  syncPopupToState();
  applyPageLayoutToPreview();
  if (typeof window.deSyncEmptyHint === 'function') window.deSyncEmptyHint(true);
}

// ── Version history ──────────────────────────────────────
function makeHistoryFilename(docFilename) {
  const ext = (docFilename.match(/\.(md|html)$/i) || ['.md'])[0];
  const base = docFilename.replace(/\.(md|html)$/i, '');
  const now = new Date();
  const p = n => String(n).padStart(2, '0');
  const ts = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
  return `${base}.v${ts}${ext}`;
}

function formatHistoryDate(filename) {
  const m = String(filename).match(/\.v(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.(md|html)$/i);
  if (!m) return filename;
  const dt = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`);
  return dt.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
    + ' — ' + dt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

async function saveHistorySnapshot(filename, content) {
  if (!window.Desktop || !Desktop.isElectron()) return;
  try {
    const subdir = 'history/' + filename.replace(/\.(md|html)$/i, '');
    await Desktop.saveText('docEditorDocs', makeHistoryFilename(filename), content, subdir);
    const listed = await Desktop.listByPath('docEditorDocs', subdir, { extensions: ['.md', '.html'], recursive: false });
    if (listed && listed.ok && Array.isArray(listed.files) && listed.files.length > 30) {
      const sorted = listed.files.slice().sort((a, b) => (a.mtimeMs || 0) - (b.mtimeMs || 0));
      for (const f of sorted.slice(0, sorted.length - 30)) {
        await Desktop.deleteByPath('docEditorDocs', f.relativePath).catch(() => { });
      }
    }
  } catch (e) { /* silent — history is best-effort */ }
}

async function openHistoryModal() {
  if (!currentDocName) {
    showToast('Save the document first to view its history.', true);
    return;
  }
  const subdir = 'history/' + currentDocName.replace(/\.(md|html)$/i, '');
  document.getElementById('history-modal-title').textContent = 'Version History — ' + currentDocName;
  const body = document.getElementById('history-modal-body');
  body.innerHTML = '<div class="modal-empty">Loading…</div>';
  showModal('history-modal');

  let files = [];
  try {
    const r = await Desktop.listByPath('docEditorDocs', subdir, { extensions: ['.md', '.html'], recursive: false });
    files = (r && r.ok && Array.isArray(r.files)) ? r.files : [];
  } catch (e) { }

  files.sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0));

  if (!files.length) {
    body.innerHTML = '<div class="modal-empty">No saved versions yet.<br>Versions are created on every manual save.</div>';
    return;
  }

  body.innerHTML = '';
  const list = document.createElement('div');
  list.className = 'file-list';

  const preview = document.createElement('pre');
  preview.id = 'hist-preview-pane';

  files.forEach(f => {
    const rp = f.relativePath || '';
    const row = document.createElement('div');
    row.className = 'file-row';

    const label = document.createElement('span');
    label.className = 'file-row-name';
    label.textContent = formatHistoryDate(f.filename || rp);

    const size = document.createElement('span');
    size.style.cssText = 'font-size:.75rem;color:#888;white-space:nowrap;flex-shrink:0;';
    size.textContent = f.size ? (Math.ceil(f.size / 1024) + ' KB') : '';

    const previewBtn = document.createElement('button');
    previewBtn.className = 'file-row-btn file-row-btn-outline';
    previewBtn.textContent = 'Preview';
    previewBtn.onclick = async () => {
      previewBtn.textContent = '…';
      try {
        const r = await Desktop.readByPath('docEditorDocs', rp);
        if (r && r.ok) {
          preview.textContent = r.content || '';
          preview.classList.add('visible');
          preview.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      } catch (e) { }
      previewBtn.textContent = 'Preview';
    };

    const restoreBtn = document.createElement('button');
    restoreBtn.className = 'file-row-btn';
    restoreBtn.textContent = 'Restore';
    restoreBtn.onclick = async () => {
      if (docModified && !await showConfirm('Discard unsaved changes and restore this version?')) return;
      try {
        const r = await Desktop.readByPath('docEditorDocs', rp);
        if (r && r.ok) {
          mdEditor.setValue(r.content || '');
          docModified = true;
          updateDocIndicator();
          hideModal('history-modal');
          showToast('Version restored — save to keep it.');
        }
      } catch (e) { showToast('Could not restore: ' + e.message, true); }
    };

    const delBtn = document.createElement('button');
    delBtn.className = 'file-row-btn file-row-btn-del';
    delBtn.textContent = 'Del';
    delBtn.onclick = async () => {
      if (!await showConfirm('Delete this version?')) return;
      try {
        await Desktop.deleteByPath('docEditorDocs', rp);
        row.remove();
        if (!list.children.length) {
          body.innerHTML = '<div class="modal-empty">No saved versions yet.<br>Versions are created on every manual save.</div>';
        }
      } catch (e) { showToast('Could not delete: ' + e.message, true); }
    };

    row.appendChild(label);
    row.appendChild(size);
    row.appendChild(previewBtn);
    row.appendChild(restoreBtn);
    row.appendChild(delBtn);
    list.appendChild(row);
  });

  body.appendChild(list);
  body.appendChild(preview);
}

// ── Template management ──────────────────────────────────
async function refreshTemplateList() {
  if (!window.Desktop || !Desktop.isElectron()) return [];
  try {
    const r = await Desktop.listByPath('docEditorTemplates', '', { extensions: ['.md', '.html', '.typ'], recursive: true });
    if (!r || !r.ok || !Array.isArray(r.files)) return [];
    return r.files.filter(f => {
      const rp = f.relativePath || '';
      const parts = rp.split('/');
      if (parts.length === 1) return true;
      if (parts.length === 2) return parts[1] === parts[0] + '.md' || parts[1] === parts[0] + '.html' || parts[1] === parts[0] + '.typ';
      return false;
    });
  } catch (e) { return []; }
}

async function openTemplateModal() {
  await deOpenFileBrowser({
    title: t('deFileBrowserTemplatesTitle') || 'Templates',
    target: 'docEditorTemplates',
    currentPath: '',
    extensions: ['.md', '.html', '.typ', '.odt'],
    bundleMode: false,
    displayNameFn: deTemplateBrowserDisplayName,
    rootLabel: t('deFileBrowserTemplatesRoot') || 'Templates',
    openButtonLabel: t('deFileBrowserUse') || 'Use',
    emptyText: t('deFileBrowserNoTemplates') || 'No templates yet.',
    sourceTabs: deBuildFileModalTabs('templates', 'open'),
    toolbarButtons: [{
      label: t('deFileBrowserSaveCurrentTemplate') || '+ Save current doc as template',
      onClick: saveAsTemplate
    }],
    onOpen: async relativePath => {
      await loadTemplate(relativePath);
    },
    onDelete: async entry => {
      await Desktop.deleteByPath('docEditorTemplates', entry.relativePath).catch(() => { });
    }
  });
}

async function loadTemplate(filename) {
  if (!window.Desktop || !Desktop.isElectron()) return;
  if (docModified && mdEditor && mdEditor.getValue().trim()) {
    if (!await showConfirm('Load template? Unsaved changes will be lost.')) return;
  }
  try {
    const r = await Desktop.readByPath('docEditorTemplates', filename);
    if (r && r.ok) {
      const lower = (filename || '').toLowerCase();
      currentDocType = lower.endsWith('.typ') ? 'typ' : (lower.endsWith('.html') ? 'html' : 'md');
      const typeBtn = document.getElementById('btn-doc-type');
      if (typeBtn) {
        typeBtn.textContent = currentDocType.toUpperCase();
        typeBtn.classList.toggle('html-mode', currentDocType === 'html');
        typeBtn.classList.toggle('typ-mode', currentDocType === 'typ');
      }
      if (mdEditor) monaco.editor.setModelLanguage(mdEditor.getModel(), currentDocType === 'html' ? 'html' : (currentDocType === 'typ' ? 'typst' : 'markdown'));
      deUpdateViewSwitcherState();

      const inlineState = deExtractStyleBlocks(r.content || '');
      mdEditor.setValue(inlineState.content || '');
      currentDocName = null;
      currentDocSubdir = null;
      currentEditTarget = null;
      currentEditRelPath = null;
      currentDocStoredInDocs = false;
      docModified = false;
      updateDocIndicator();
      deApplyManagedDocState(inlineState.cssText || '', null);
      hideModal('file-modal');
      syncPopupToState();
      applyPageLayoutToPreview();
      renderPreview();
      showToast('Template loaded');
    }
  } catch (e) { showToast('Could not load template: ' + e.message, true); }
}

async function saveAsTemplate() {
  if (!window.Desktop || !Desktop.isElectron()) return;
  const currentExt = (currentDocType === 'typ') ? '.typ' : ((currentDocType === 'html') ? '.html' : '.md');
  const suggested = currentDocName ? currentDocName.replace(/\.(md|html|typ)$/i, '') + currentExt : ('template' + currentExt);
  await deOpenFileBrowser({
    title: t('deFileBrowserSaveTemplate') || 'Save as template',
    target: 'docEditorTemplates',
    currentPath: '',
    extensions: ['.md', '.html', '.typ', '.odt'],
    bundleMode: false,
    displayNameFn: deTemplateBrowserDisplayName,
    rootLabel: t('deFileBrowserTemplatesRoot') || 'Templates',
    mode: 'save',
    placeholder: 'template-name' + currentExt,
    suggestedName: suggested,
    confirmOverwrite: true,
    sourceTabs: deBuildFileModalTabs('templates', 'save'),
    onSave: async (name, folderPath) => {
      let nextName = String(name || '').trim();
      if (!nextName) {
        showToast(t('deFileBrowserEnterName') || 'Enter a file name.', true);
        return;
      }
      if (!/\.(md|html|typ)$/i.test(nextName)) nextName += currentExt;
      try {
        const r = await Desktop.saveText('docEditorTemplates', nextName, deBuildPersistedCurrentDocContent(), deNormalizeRelPath(folderPath) || null);
        if (r && r.ok) {
          hideModal('file-modal');
          showToast((t('omTemplateSaved') || 'Template saved!').replace('!', '') + ': ' + nextName);
        } else {
          showToast('Save failed', true);
        }
      } catch (e) { showToast('Error: ' + e.message, true); }
    }
  });
}

// ── Stylesheet management ────────────────────────────────

// @docs@<filename> sentinel: a CSS file co-located with its document in docEditorDocs
function parsePairedSS(val) {
  return val && val.startsWith('@docs@') ? val.slice(6) : null;
}

function clearPairedSSOptions() {
  const sel = document.getElementById('stylesheet-select');
  if (!sel) return;
  for (let i = sel.options.length - 1; i >= 0; i--) {
    if (sel.options[i].value.startsWith('@docs@')) sel.remove(i);
  }
}

function injectPairedSSOption(cssFilename) {
  clearPairedSSOptions();
  const sel = document.getElementById('stylesheet-select');
  if (!sel) return;
  const opt = document.createElement('option');
  opt.value = '@docs@' + cssFilename;
  opt.textContent = cssFilename + ' (with doc)';
  // Insert after the "— none —" option
  sel.insertBefore(opt, sel.options[1] || null);
  sel.value = opt.value;
}

async function refreshStylesheetList() {
  deConfigureInlineStylesheetUi();
}

async function onStylesheetChange() {
  deConfigureInlineStylesheetUi();
}

async function loadStylesheet(filename) {
  deConfigureInlineStylesheetUi();
}

async function newStylesheet() {
  showToast('Stylesheets are stored inline in the document.');
}

async function saveStylesheet() {
  if (currentDocStoredInDocs && currentDocName) {
    const r = await deSaveManagedDocSnapshot('docEditorDocs', currentDocName, currentDocSubdir || null);
    if (r && r.ok) {
      cssModified = false; scriptModified = false;
      docModified = false;
      updateDocIndicator();
      showToast('Styles saved in document');
    }
    return;
  }
  showToast('Stylesheets are stored inline in the document.');
}

async function deleteStylesheet() {
  if (!cssEditor) return;
  deSetCssEditorValue(deComposeManagedStylesheet(''), true);
  updatePreviewFooter();
  showToast('Inline stylesheet cleared');
}

// ── CSS Rule Builder ──────────────────────────────────────
function addCssRule() {
  const selector = document.getElementById('rule-selector').value.trim();
  const property = document.getElementById('rule-property').value;
  const value = document.getElementById('rule-value').value.trim();
  if (!selector || !value) {
    showToast('Selector and value are required.', true);
    return;
  }
  const rule = '\n' + selector + ' {\n ' + property + ': ' + value + ';\n}\n';
  if (cssEditor) {
    cssEditor.setValue(cssEditor.getValue() + rule);
  }
  document.getElementById('rule-value').value = '';
  document.getElementById('rule-selector').focus();
  // Open CSS editor if not visible
  if (!cssEditorVisible) toggleCssEditor();
  showToast('Rule added');
}

