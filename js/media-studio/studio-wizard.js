/**
 * js/media-studio/studio-wizard.js
 * Startup guided assistant for Media Studio:
 * helps users choose between Convert Files, Edit Files, and Create Files (Audio / Video Recorder).
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'cmt_media_studio_hide_startup_wizard';

  function tr(key, fallback) {
    try {
      if (global.i18n && typeof global.i18n.t === 'function') {
        var val = global.i18n.t(key);
        if (val && val !== key) return val;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function isStartupWizardDisabled() {
    try {
      return localStorage.getItem(STORAGE_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function setStartupWizardDisabled(disabled) {
    try {
      if (disabled) localStorage.setItem(STORAGE_KEY, '1');
      else localStorage.removeItem(STORAGE_KEY);
    } catch (_) {}
  }

  function hasLaunchOverride() {
    try {
      var params = new URLSearchParams(global.location.search || '');
      if (params.get('input') || params.get('file') || params.get('path') || params.get('mode')) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  function open(forceOpen) {
    if (!global.CmtWizard || typeof global.CmtWizard.open !== 'function') return;
    if (!forceOpen && (isStartupWizardDisabled() || hasLaunchOverride())) return;

    global.CmtWizard.open({
      id: 'ms-startup-wizard',
      title: tr('msWizTitle', 'Welcome to Media Studio'),
      icon: 'media-converter.svg',
      width: '720px',
      initialState: {
        action: 'converter',
        createType: 'video-recorder'
      },
      steps: [
        {
          id: 'action',
          label: tr('msWizStepAction', '1. Choose Activity'),
          render: function (container, st, ctx) {
            container.innerHTML =
              '<h3 class="cmt-wiz-step-heading">' + ctx.escHtml(tr('msWizHeading', 'What would you like to do today?')) + '</h3>' +
              '<p class="cmt-wiz-step-sub">' + ctx.escHtml(tr('msWizSub', 'Choose a workspace below. You can switch modes anytime from the top bar.')) + '</p>';

            ctx.renderCards(container, [
              {
                id: 'converter',
                icon: 'refresh.svg',
                badge: tr('msWizBadgeConvert', 'Convert'),
                title: tr('msWizConvertTitle', 'Convert Files'),
                desc: tr('msWizConvertDesc', 'Batch convert videos or audio, extract MP3/WAV, compress for LMS, or adjust speed & volume.')
              },
              {
                id: 'editor',
                icon: 'scissors.svg',
                badge: tr('msWizBadgeEdit', 'Edit'),
                title: tr('msWizEditTitle', 'Edit Files'),
                desc: tr('msWizEditDesc', 'Open the Timeline Studio to split, trim, reorder clips, add fades, and export a finished movie.')
              },
              {
                id: 'create',
                icon: 'mic.svg',
                badge: tr('msWizBadgeCreate', 'Create'),
                title: tr('msWizCreateTitle', 'Create Files'),
                desc: tr('msWizCreateDesc', 'Record new microphone audio or capture video of any app window or screen.')
              }
            ], st.action, function (item) {
              st.action = item.id;
              if (typeof ctx.refreshFooter === 'function') ctx.refreshFooter();
            });

            // Footer "Don't show on startup" toggle
            var footerLeft = document.querySelector('#ms-startup-wizard .cmt-wiz-footer-left');
            if (footerLeft) {
              footerLeft.innerHTML =
                '<label class="ms-wiz-startup-toggle">' +
                  '<input type="checkbox" id="msWizHideOnStartup"' + (isStartupWizardDisabled() ? ' checked' : '') + ' />' +
                  '<span>' + ctx.escHtml(tr('msWizDontShowAgain', 'Do not show on startup')) + '</span>' +
                '</label>';
              var cb = document.getElementById('msWizHideOnStartup');
              if (cb) {
                cb.addEventListener('change', function () {
                  setStartupWizardDisabled(cb.checked);
                });
              }
            }
          }
        },
        {
          id: 'createType',
          label: tr('msWizStepCreate', '2. Recorder Type'),
          when: function (st) {
            return st.action === 'create';
          },
          render: function (container, st, ctx) {
            container.innerHTML =
              '<h3 class="cmt-wiz-step-heading">' + ctx.escHtml(tr('msWizCreateHeading', 'What do you want to record?')) + '</h3>' +
              '<p class="cmt-wiz-step-sub">' + ctx.escHtml(tr('msWizCreateSub', 'Recordings can be saved directly or sent to the Editor and Converter.')) + '</p>';

            ctx.renderCards(container, [
              {
                id: 'audio-recorder',
                icon: 'mic.svg',
                badge: 'WAV / MP3',
                title: tr('msWizAudioRecTitle', 'Audio Recorder'),
                desc: tr('msWizAudioRecDesc', 'Record voiceovers, listening exercises, or oral feedback with live waveform & VU meter.')
              },
              {
                id: 'video-recorder',
                icon: 'presentation.svg',
                badge: 'MP4 / WebM',
                title: tr('msWizVideoRecTitle', 'Video Recorder'),
                desc: tr('msWizVideoRecDesc', 'Record any Class Management Tools window (Board, Planner, Presentation) or screen with microphone.')
              }
            ], st.createType, function (item) {
              st.createType = item.id;
            });
          }
        }
      ],
      finishLabel: tr('msWizStartBtn', 'Open Workspace'),
      finishIcon: 'arrow-right.svg',
      onFinish: function (st) {
        var targetMode = st.action === 'create' ? (st.createType || 'video-recorder') : st.action;
        if (global.mediaConverter && typeof global.mediaConverter.setMode === 'function') {
          global.mediaConverter.setMode(targetMode);
        }
      }
    });
  }

  global.MediaStudioWizard = {
    open: open,
    openIfNeeded: function () { open(false); },
    isStartupWizardDisabled: isStartupWizardDisabled,
    setStartupWizardDisabled: setStartupWizardDisabled
  };
})(window);
