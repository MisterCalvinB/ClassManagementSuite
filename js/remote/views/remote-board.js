/**
 * js/remote/views/remote-board.js
 * Board view for Multi-App Remote:
 * Page navigation, zoom/fit, mirror/curtain/reveal toggles,
 * node/group focus list, and quick text/photo capture to active Board page.
 */
(function (global) {
  'use strict';

  let rootEl = null;

  function _resizeImageFile(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        const img = new Image();
        img.onload = function () {
          const maxDim = 1280;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) { h = Math.round(h * (maxDim / w)); w = maxDim; }
            else { w = Math.round(w * (maxDim / h)); h = maxDim; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const c2d = canvas.getContext('2d');
          c2d.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function mount(container, ctx) {
    rootEl = container;
    container.innerHTML =
      '<div class="tools-panel">' +
        '<div class="panel-card">' +
          '<div class="panel-title">Pages <span id="bd-page-counter" style="float:right;">1 / 1</span></div>' +
          '<div class="btn-row">' +
            '<button type="button" class="btn-neo-sm" id="bd-prev-btn">Prev Page</button>' +
            '<button type="button" class="btn-neo-sm accent-yellow" id="bd-next-btn">Next Page</button>' +
          '</div>' +
          '<div id="bd-page-list" class="chip-grid" style="margin-top:8px;"></div>' +
        '</div>' +
        '<div class="panel-card">' +
          '<div class="panel-title">Presentation &amp; View</div>' +
          '<div class="btn-row">' +
            '<button type="button" class="btn-neo-sm" id="bd-zoom-in">Zoom +</button>' +
            '<button type="button" class="btn-neo-sm" id="bd-zoom-out">Zoom -</button>' +
            '<button type="button" class="btn-neo-sm" id="bd-zoom-fit">Fit</button>' +
            '<button type="button" class="btn-neo-sm accent-blue" id="bd-mirror-btn">Mirror</button>' +
            '<button type="button" class="btn-neo-sm accent-red" id="bd-curtain-btn">Curtain</button>' +
          '</div>' +
        '</div>' +
        '<div class="panel-card">' +
          '<div class="panel-title">Focus Node or Group</div>' +
          '<div id="bd-focus-list" class="chip-grid"></div>' +
        '</div>' +
        '<div class="panel-card">' +
          '<div class="panel-title">Quick Capture to Board</div>' +
          '<div style="display:flex;gap:6px;margin-bottom:8px;">' +
            '<input id="bd-note-input" type="text" placeholder="Type a quick note or word..." style="flex:1;padding:8px;border:2px solid #333;border-radius:6px;font-family:inherit;">' +
            '<button type="button" class="btn-neo-sm accent-green" id="bd-note-send">Send</button>' +
          '</div>' +
          '<label class="btn-neo-sm" style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">' +
            '<span>Send Photo from Phone</span>' +
            '<input id="bd-photo-input" type="file" accept="image/*" capture="environment" style="display:none;">' +
          '</label>' +
        '</div>' +
      '</div>';

    container.querySelector('#bd-prev-btn').addEventListener('click', function () {
      ctx.sendAction('page_prev').catch(function () {});
    });
    container.querySelector('#bd-next-btn').addEventListener('click', function () {
      ctx.sendAction('page_next').catch(function () {});
    });
    container.querySelector('#bd-zoom-in').addEventListener('click', function () {
      ctx.sendAction('zoom_in').catch(function () {});
    });
    container.querySelector('#bd-zoom-out').addEventListener('click', function () {
      ctx.sendAction('zoom_out').catch(function () {});
    });
    container.querySelector('#bd-zoom-fit').addEventListener('click', function () {
      ctx.sendAction('zoom_fit').catch(function () {});
    });
    container.querySelector('#bd-mirror-btn').addEventListener('click', function () {
      ctx.sendAction('toggle_mirror').catch(function () {});
    });
    container.querySelector('#bd-curtain-btn').addEventListener('click', function () {
      ctx.sendAction('toggle_curtain').catch(function () {});
    });

    const noteInput = container.querySelector('#bd-note-input');
    container.querySelector('#bd-note-send').addEventListener('click', function () {
      const txt = noteInput.value.trim();
      if (!txt) return;
      ctx.sendAction('quick_note', { payload: { text: txt } }).then(function () {
        noteInput.value = '';
        ctx.showToast('Note added to Board');
      }).catch(function () {});
    });

    container.querySelector('#bd-photo-input').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      _resizeImageFile(file).then(function (dataUrl) {
        return ctx.sendAction('quick_photo', { payload: { dataUrl: dataUrl } });
      }).then(function () {
        ctx.showToast('Photo sent to Board');
        e.target.value = '';
      }).catch(function () {
        ctx.showToast('Could not send photo', true);
      });
    });
  }

  function render(st, ctx) {
    if (!rootEl || !st) return;
    const counter = rootEl.querySelector('#bd-page-counter');
    if (counter) {
      const cur = Number(st.currentPageIndex || 0) + 1;
      const total = Math.max(1, Number(st.pageCount || 1));
      counter.textContent = cur + ' / ' + total;
    }

    const mirrorBtn = rootEl.querySelector('#bd-mirror-btn');
    if (mirrorBtn) mirrorBtn.classList.toggle('active', !!st.mirrorOpen);
    const curtainBtn = rootEl.querySelector('#bd-curtain-btn');
    if (curtainBtn) curtainBtn.classList.toggle('active', !!st.curtainActive);

    const pageList = rootEl.querySelector('#bd-page-list');
    if (pageList) {
      pageList.innerHTML = '';
      (st.pages || []).forEach(function (p, idx) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn-neo-sm' + (idx === st.currentPageIndex ? ' active' : '');
        b.textContent = p.title || ('Page ' + (idx + 1));
        b.addEventListener('click', function () {
          ctx.sendAction('page_goto', { payload: { pageIndex: idx } }).catch(function () {});
        });
        pageList.appendChild(b);
      });
    }

    const focusList = rootEl.querySelector('#bd-focus-list');
    if (focusList) {
      focusList.innerHTML = '';
      const groups = st.groups || [];
      const nodes = st.nodes || [];
      if (groups.length === 0 && nodes.length === 0) {
        focusList.innerHTML = '<span style="font-size:0.78rem;color:#64748b;">No nodes on this page.</span>';
      } else {
        groups.forEach(function (g) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn-neo-sm accent-yellow';
          b.textContent = g.title || 'Group';
          b.addEventListener('click', function () {
            ctx.sendAction('focus_group', { payload: { groupId: String(g.id) } }).catch(function () {});
          });
          focusList.appendChild(b);
        });
        nodes.forEach(function (n) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn-neo-sm';
          b.textContent = n.title || 'Node';
          b.addEventListener('click', function () {
            ctx.sendAction('focus_node', { payload: { nodeId: String(n.id) } }).catch(function () {});
          });
          focusList.appendChild(b);
        });
      }
    }
  }

  if (global.RemoteCore) {
    global.RemoteCore.registerView('board', { mount: mount, render: render });
  }
})(window);
