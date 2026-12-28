// Standalone Playable Games — Offline Student Runtime JS
(function (global) {
  'use strict';

  function getStandaloneGameRuntimeJs() {
    return `(function () {
  'use strict';
  var PACK = window.SG_PACK || { games: [], banks: {} };
  var I18N = window.SG_I18N || {};
  var lang = PACK.defaultLang || 'en';
  var progressKey = 'sg_progress_' + (PACK.packId || 'default');
  var progress = { best: {}, plays: {} };
  var activeCleanup = null;
  var rewardCounter = 0;

  function showRewardToast(streakCount) {
    var stack = document.getElementById('sg-toast-stack');
    if (!stack) {
      stack = el('div', 'sg-toast-stack');
      stack.id = 'sg-toast-stack';
      document.body.appendChild(stack);
    }
    var rewards = [t('reward1'), t('reward2'), t('reward3')];
    var isStreak = typeof streakCount === 'number' && streakCount >= 3;
    var msg = isStreak
      ? (t('rewardStreak') + streakCount + '!')
      : rewards[(rewardCounter++) % rewards.length];
    var toast = el('div', 'sg-toast' + (isStreak ? ' sg-toast-streak' : ''), '+1  ' + msg);
    stack.appendChild(toast);
    setTimeout(function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 1500);
  }

  function loadProgress() {
    if (!PACK.saveProgress) return;
    try {
      var raw = localStorage.getItem(progressKey);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          progress.best = parsed.best || {};
          progress.plays = parsed.plays || {};
        }
      }
    } catch (e) {}
  }

  function saveProgress() {
    if (!PACK.saveProgress) return;
    try { localStorage.setItem(progressKey, JSON.stringify(progress)); } catch (e) {}
  }

  function recordScore(gameId, score) {
    progress.plays[gameId] = (progress.plays[gameId] || 0) + 1;
    if (typeof progress.best[gameId] !== 'number' || score > progress.best[gameId]) {
      progress.best[gameId] = score;
    }
    saveProgress();
  }

  function t(key) {
    var dict = I18N[lang] || I18N.en || {};
    return dict[key] || (I18N.en && I18N.en[key]) || key;
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function shuffle(arr) {
    var copy = arr.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function normText(s) {
    return String(s || '').trim().toLowerCase().replace(/\\s+/g, ' ');
  }

  function getRoot() {
    return document.getElementById('sg-app');
  }

  function clearActive() {
    if (typeof activeCleanup === 'function') {
      try { activeCleanup(); } catch (e) {}
      activeCleanup = null;
    }
  }

  function renderHeader(currentView) {
    var hdr = el('header', 'sg-header');
    var brand = el('div', 'sg-brand');
    brand.appendChild(el('h1', 'sg-title', PACK.title || 'Learning Pack'));
    if (PACK.subtitle) brand.appendChild(el('p', 'sg-subtitle', PACK.subtitle));
    hdr.appendChild(brand);

    var actions = el('div', 'sg-header-actions');
    if (currentView !== 'home') {
      var homeBtn = el('button', 'sg-btn sg-btn-sm sg-btn-primary', t('home'));
      homeBtn.type = 'button';
      homeBtn.addEventListener('click', function () { renderHome(); });
      actions.appendChild(homeBtn);
    }
    if (PACK.includeBankViewer && currentView !== 'bank') {
      var bankBtn = el('button', 'sg-btn sg-btn-sm sg-btn-amber', t('studyBank'));
      bankBtn.type = 'button';
      bankBtn.addEventListener('click', function () { renderBankViewer(); });
      actions.appendChild(bankBtn);
    }
    if (PACK.allowLangSwitch) {
      var sel = el('select', 'sg-select');
      ['en', 'fr', 'de', 'it'].forEach(function (code) {
        var opt = el('option', '', code.toUpperCase());
        opt.value = code;
        if (code === lang) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener('change', function () {
        lang = sel.value;
        if (currentView === 'home') renderHome();
        else if (currentView === 'bank') renderBankViewer();
        else launchGame(currentView);
      });
      actions.appendChild(sel);
    }
    hdr.appendChild(actions);
    return hdr;
  }

  function getCategoryBadgeClass(cat) {
    if (cat === 'quiz') return 'sg-badge sg-badge-quiz';
    if (cat === 'grammar') return 'sg-badge sg-badge-grammar';
    if (cat === 'sentence') return 'sg-badge sg-badge-sentence';
    if (cat === 'text') return 'sg-badge sg-badge-text';
    return 'sg-badge sg-badge-vocab';
  }

  function getCategoryLabel(cat) {
    if (cat === 'quiz') return t('catQuiz');
    if (cat === 'grammar') return t('catGrammar');
    if (cat === 'sentence') return t('catSentence');
    if (cat === 'text') return t('catText');
    return t('catVocab');
  }

  function renderHome() {
    clearActive();
    var root = getRoot();
    root.innerHTML = '';
    root.appendChild(renderHeader('home'));

    var grid = el('div', 'sg-grid');
    (PACK.games || []).forEach(function (g) {
      var card = el('div', 'sg-card sg-card-clickable');
      var top = el('div', 'sg-card-top');
      top.appendChild(el('h2', 'sg-card-title', t('g_' + g.id)));
      top.appendChild(el('span', getCategoryBadgeClass(g.category), getCategoryLabel(g.category)));
      card.appendChild(top);

      var items = getGameItems(g.id, g.typeKey);
      var meta = el('div', 'sg-card-meta');
      meta.appendChild(el('span', '', items.length + ' ' + t('itemsCount')));
      var bestTxt = (PACK.saveProgress && typeof progress.best[g.id] === 'number')
        ? (t('bestScore') + ': ' + progress.best[g.id])
        : t('play');
      meta.appendChild(el('span', '', bestTxt));
      card.appendChild(meta);

      card.addEventListener('click', function () { launchGame(g.id); });
      grid.appendChild(card);
    });
    root.appendChild(grid);

    if (PACK.saveProgress) {
      var footer = el('div', 'sg-header-actions');
      footer.style.marginTop = '18px';
      var resetBtn = el('button', 'sg-btn sg-btn-sm', t('resetProgress'));
      resetBtn.type = 'button';
      resetBtn.addEventListener('click', function () {
        if (confirm(t('resetConfirm'))) {
          progress = { best: {}, plays: {} };
          saveProgress();
          renderHome();
        }
      });
      footer.appendChild(resetBtn);
      root.appendChild(footer);
    }
  }

  function getGameItems(gameId, typeKey) {
    var bank = (PACK.banks && PACK.banks[typeKey]) || [];
    if (typeKey !== 'wordbanks') return bank;
    if (gameId === 'flashcards' || gameId === 'defmatch') {
      return bank.filter(function (r) { return r.word && (r.definition.length || r.english || r.french || r.german || r.italian); });
    }
    if (gameId === 'hangman') {
      return bank.filter(function (r) { return r.word && r.word.replace(/[^a-zA-Z\\u00C0-\\u024F]/g, '').length >= 2; });
    }
    if (gameId === 'scramble') {
      return bank.filter(function (r) { return r.word && r.word.trim().length >= 3; });
    }
    if (gameId === 'wordquest') {
      return bank.filter(function (r) { return r.word && (r.definition.length || r.exampleSentence.length); });
    }
    if (gameId === 'ipa') {
      return bank.filter(function (r) { return r.word && r.ipa; });
    }
    if (gameId === 'synant') {
      return bank.filter(function (r) { return r.word && (r.synonyms.length || r.antonyms.length); });
    }
    if (gameId === 'wordsearch') {
      return bank.filter(function (r) { return r.word && /^[a-zA-Z\\u00C0-\\u024F]{3,14}$/.test(r.word.trim()); });
    }
    if (gameId === 'sentencebuilder') {
      return bank.filter(function (r) { return r.word && r.exampleSentence.length > 0; });
    }
    return bank;
  }

  function renderBankViewer() {
    clearActive();
    var root = getRoot();
    root.innerHTML = '';
    root.appendChild(renderHeader('bank'));

    var panel = el('div', 'sg-panel');
    var bankKeys = Object.keys(PACK.banks || {}).filter(function (k) {
      return Array.isArray(PACK.banks[k]) && PACK.banks[k].length > 0;
    });
    var activeBank = bankKeys[0] || '';
    var searchTerm = '';

    var tabs = el('div', 'sg-tabs');
    var listWrap = el('div', 'sg-bank-list');

    function drawTabs() {
      tabs.innerHTML = '';
      bankKeys.forEach(function (k) {
        var btn = el('button', 'sg-btn sg-btn-sm' + (k === activeBank ? ' sg-btn-primary' : ''), k.toUpperCase() + ' (' + PACK.banks[k].length + ')');
        btn.type = 'button';
        btn.addEventListener('click', function () {
          activeBank = k;
          drawTabs();
          drawList();
        });
        tabs.appendChild(btn);
      });
    }

    var searchInput = el('input', 'sg-input');
    searchInput.type = 'search';
    searchInput.placeholder = t('searchPlaceholder');
    searchInput.style.marginBottom = '14px';
    searchInput.addEventListener('input', function () {
      searchTerm = normText(searchInput.value);
      drawList();
    });

    function drawList() {
      listWrap.innerHTML = '';
      var rows = (PACK.banks && PACK.banks[activeBank]) || [];
      var filtered = rows.filter(function (r) {
        if (!searchTerm) return true;
        return normText(JSON.stringify(r)).indexOf(searchTerm) !== -1;
      });
      if (!filtered.length) {
        listWrap.appendChild(el('p', '', t('noResults')));
        return;
      }
      filtered.forEach(function (r) {
        var card = el('div', 'sg-bank-item');
        if (activeBank === 'wordbanks') {
          var head = el('div', 'sg-bank-head');
          head.appendChild(el('h4', 'sg-bank-word', r.word));
          if (r.ipa) head.appendChild(el('span', 'sg-bank-ipa', r.ipa));
          card.appendChild(head);

          var metaVals = [r.partOfSpeech, r.level, r.theme].filter(Boolean);
          if (metaVals.length) {
            var tags = el('div', 'sg-bank-tags');
            metaVals.forEach(function (mv) { tags.appendChild(el('span', 'sg-bank-tag', mv)); });
            card.appendChild(tags);
          }
          if (r.definition.length) {
            card.appendChild(el('p', 'sg-bank-def', r.definition.join('; ')));
          }
          var trList = [
            r.english && ['EN', r.english],
            r.french && ['FR', r.french],
            r.german && ['DE', r.german],
            r.italian && ['IT', r.italian]
          ].filter(Boolean);
          if (trList.length) {
            var trWrap = el('div', 'sg-bank-trans');
            trList.forEach(function (pair) {
              var chip = el('span', 'sg-trans-chip');
              var lbl = el('strong', '', pair[0]);
              chip.appendChild(lbl);
              chip.appendChild(document.createTextNode(pair[1]));
              trWrap.appendChild(chip);
            });
            card.appendChild(trWrap);
          }
          if (r.exampleSentence.length) {
            card.appendChild(el('p', 'sg-bank-ex', '"' + r.exampleSentence[0] + '"'));
          }
        } else if (activeBank === 'quizzes') {
          card.appendChild(el('h4', '', r.question));
          var ans = el('p', 'sg-hidden', r.answers[r.correctIndex] || '');
          var rev = el('button', 'sg-btn sg-btn-sm', t('reveal'));
          rev.type = 'button';
          rev.addEventListener('click', function () { ans.classList.toggle('sg-hidden'); });
          card.appendChild(rev);
          card.appendChild(ans);
        } else if (activeBank === 'gapfillbanks') {
          card.appendChild(el('h4', '', r.sentence));
          card.appendChild(el('p', '', r.removedWord + (r.grammarType ? ' (' + r.grammarType + ')' : '')));
        } else if (activeBank === 'errorbanks') {
          card.appendChild(el('h4', '', r.erroneous));
          card.appendChild(el('p', '', '-> ' + r.correct));
          if (r.explanation) card.appendChild(el('p', '', r.explanation));
        } else if (activeBank === 'sentencebanks') {
          card.appendChild(el('h4', '', r.title || 'Sentence Set'));
          (r.parts || []).forEach(function (p, idx) {
            card.appendChild(el('p', '', (idx + 1) + '. ' + p));
          });
        } else if (activeBank === 'quotebanks') {
          card.appendChild(el('h4', '', '"' + r.quote + '"'));
          if (r.author) card.appendChild(el('p', '', '- ' + r.author));
          if (r.explanation) card.appendChild(el('p', '', r.explanation));
        } else if (activeBank === 'storybanks') {
          card.appendChild(el('h4', '', r.title));
          if (r.synopsis) card.appendChild(el('p', '', r.synopsis));
        } else if (activeBank === 'dictations') {
          card.appendChild(el('h4', '', r.title || 'Dictation'));
          card.appendChild(el('p', '', r.text));
        }
        listWrap.appendChild(card);
      });
    }

    drawTabs();
    drawList();
    panel.appendChild(tabs);
    panel.appendChild(searchInput);
    panel.appendChild(listWrap);
    root.appendChild(panel);
  }

  function makeGameShell(gameId) {
    clearActive();
    var root = getRoot();
    root.innerHTML = '';
    root.appendChild(renderHeader(gameId));
    var panel = el('div', 'sg-panel');
    var bar = el('div', 'sg-game-bar');
    bar.appendChild(el('h2', 'sg-card-title', t('g_' + gameId)));
    var rightWrap = el('div', 'sg-stats-row');
    var stats = el('div', 'sg-stats-row');
    var usedItems = [];
    var usedOpen = false;
    var usedBtn = el('button', 'sg-btn sg-btn-sm', t('usedWords') + ' (0)');
    usedBtn.type = 'button';
    rightWrap.appendChild(stats);
    rightWrap.appendChild(usedBtn);
    bar.appendChild(rightWrap);
    panel.appendChild(bar);

    var usedPanel = el('div', 'sg-used-panel sg-hidden');
    var usedTitle = el('div', 'sg-used-title', t('usedWords'));
    var usedList = el('div', 'sg-used-list');
    usedPanel.appendChild(usedTitle);
    usedPanel.appendChild(usedList);
    panel.appendChild(usedPanel);

    function renderUsedList() {
      usedBtn.textContent = t('usedWords') + ' (' + usedItems.length + ')';
      usedList.innerHTML = '';
      if (!usedItems.length) {
        usedList.appendChild(el('span', 'sg-subtitle', t('noUsedWords')));
        return;
      }
      usedItems.forEach(function (u) {
        var cls = 'sg-used-chip' + (u.ok === true ? ' sg-used-chip-ok' : (u.ok === false ? ' sg-used-chip-err' : ''));
        usedList.appendChild(el('span', cls, u.label));
      });
    }

    usedBtn.addEventListener('click', function () {
      usedOpen = !usedOpen;
      usedPanel.classList.toggle('sg-hidden', !usedOpen);
      if (usedOpen) renderUsedList();
    });

    function markUsed(label, ok) {
      if (!label) return;
      usedItems.push({ label: String(label), ok: ok });
      renderUsedList();
    }

    renderUsedList();
    var body = el('div', '');
    panel.appendChild(body);
    root.appendChild(panel);
    return { panel: panel, stats: stats, body: body, markUsed: markUsed };
  }

  function renderEndScreen(body, gameId, score, total) {
    recordScore(gameId, score);
    body.innerHTML = '';
    var box = el('div', 'sg-prompt-box');
    box.appendChild(el('h3', 'sg-prompt-title', t('completed')));
    box.appendChild(el('p', '', t('score') + ': ' + score + (total ? (' / ' + total) : '')));
    body.appendChild(box);
    var row = el('div', 'sg-header-actions');
    var again = el('button', 'sg-btn sg-btn-sage', t('playAgain'));
    again.type = 'button';
    again.addEventListener('click', function () { launchGame(gameId); });
    var back = el('button', 'sg-btn sg-btn-primary', t('backHome'));
    back.type = 'button';
    back.addEventListener('click', function () { renderHome(); });
    row.appendChild(again);
    row.appendChild(back);
    body.appendChild(row);
  }

  function launchGame(gameId) {
    var gameMeta = (PACK.games || []).find(function (g) { return g.id === gameId; });
    if (!gameMeta) return renderHome();
    var items = getGameItems(gameId, gameMeta.typeKey);
    var shell = makeGameShell(gameId);

    if (gameId === 'flashcards') return runFlashcards(shell, items);
    if (gameId === 'defmatch') return runDefMatch(shell, items);
    if (gameId === 'hangman') return runHangman(shell, items);
    if (gameId === 'scramble') return runScramble(shell, items);
    if (gameId === 'wordquest') return runWordQuest(shell, items);
    if (gameId === 'ipa') return runIpa(shell, items);
    if (gameId === 'synant') return runSynAnt(shell, items);
    if (gameId === 'wordsearch') return runWordSearch(shell, items);
    if (gameId === 'sentencebuilder') return runSentenceBuilder(shell, items);
    if (gameId === 'quiz') return runQuiz(shell, items);
    if (gameId === 'gapfill') return runGapFill(shell, items);
    if (gameId === 'finderror') return runFindError(shell, items);
    if (gameId === 'ordersentences') return runOrderSentences(shell, items);
    if (gameId === 'grammar') return runGrammar(shell, items);
    if (gameId === 'quote') return runQuote(shell, items);
    if (gameId === 'story') return runStory(shell, items);
    if (gameId === 'dictation') return runDictation(shell, items);
  }

  // 1. Flash Cards
  function runFlashcards(shell, items) {
    var deck = shuffle(items);
    var reviewSet = new Set();
    var onlyReview = false;
    var idx = 0;
    var flipped = false;

    function getDeck() {
      if (!onlyReview) return deck;
      var sub = deck.filter(function (w) { return reviewSet.has(w.word); });
      return sub.length ? sub : deck;
    }

    function draw() {
      var curDeck = getDeck();
      if (idx >= curDeck.length) idx = 0;
      var item = curDeck[idx];
      shell.stats.innerHTML = '';
      shell.stats.appendChild(el('span', 'sg-stat-pill', (idx + 1) + ' / ' + curDeck.length));
      var filterBtn = el('button', 'sg-btn sg-btn-sm' + (onlyReview ? ' sg-btn-amber' : ''), onlyReview ? t('needsReviewOnly') : t('allCards'));
      filterBtn.type = 'button';
      filterBtn.disabled = reviewSet.size === 0;
      filterBtn.addEventListener('click', function () { onlyReview = !onlyReview; idx = 0; flipped = false; draw(); });
      shell.stats.appendChild(filterBtn);

      shell.body.innerHTML = '';
      var card = el('div', 'sg-flashcard');
      if (!flipped) {
        card.appendChild(el('div', 'sg-flashcard-main', item.word));
        if (item.ipa) card.appendChild(el('div', 'sg-flashcard-sub', item.ipa));
        card.appendChild(el('div', 'sg-flashcard-sub', t('tapToFlip')));
      } else {
        var defs = item.definition.length ? item.definition.join('; ') : '';
        if (defs) card.appendChild(el('div', 'sg-flashcard-main', defs));
        var tr = [item.english && ('EN: ' + item.english), item.french && ('FR: ' + item.french), item.german && ('DE: ' + item.german), item.italian && ('IT: ' + item.italian)].filter(Boolean).join(' | ');
        if (tr) card.appendChild(el('div', 'sg-flashcard-sub', tr));
        if (item.exampleSentence.length) card.appendChild(el('div', 'sg-flashcard-sub', '"' + item.exampleSentence[0] + '"'));
      }
      card.addEventListener('click', function () { flipped = !flipped; draw(); });
      shell.body.appendChild(card);

      var row = el('div', 'sg-header-actions');
      var revBtn = el('button', 'sg-btn sg-btn-amber', t('reviewAgain'));
      revBtn.type = 'button';
      revBtn.addEventListener('click', function () { reviewSet.add(item.word); shell.markUsed(item.word, false); idx++; flipped = false; draw(); });
      var okBtn = el('button', 'sg-btn sg-btn-sage', t('knewIt'));
      okBtn.type = 'button';
      okBtn.addEventListener('click', function () { reviewSet.delete(item.word); shell.markUsed(item.word, true); showRewardToast(); idx++; flipped = false; recordScore('flashcards', deck.length - reviewSet.size); draw(); });
      row.appendChild(revBtn);
      row.appendChild(okBtn);
      shell.body.appendChild(row);
    }
    draw();
  }

  // 2. Definition Match
  function runDefMatch(shell, items) {
    var deck = shuffle(items).slice(0, 15);
    var idx = 0, score = 0, streak = 0;

    function getPromptText(item) {
      if (item.definition.length) return item.definition[0];
      return item.french || item.english || item.german || item.italian || item.word;
    }

    function draw() {
      if (idx >= deck.length) return renderEndScreen(shell.body, 'defmatch', score, deck.length);
      var item = deck[idx];
      shell.stats.innerHTML = '';
      shell.stats.appendChild(el('span', 'sg-stat-pill', t('question') + ' ' + (idx + 1) + '/' + deck.length));
      shell.stats.appendChild(el('span', 'sg-stat-pill', t('score') + ': ' + score));
      shell.stats.appendChild(el('span', 'sg-stat-pill', t('streak') + ': ' + streak));

      shell.body.innerHTML = '';
      var box = el('div', 'sg-prompt-box');
      box.appendChild(el('p', 'sg-prompt-title', getPromptText(item)));
      if (item.partOfSpeech) box.appendChild(el('span', 'sg-badge', item.partOfSpeech));
      shell.body.appendChild(box);

      var distractors = shuffle(items.filter(function (w) { return w.word !== item.word; })).slice(0, 3);
      var choices = shuffle([item].concat(distractors));
      var grid = el('div', 'sg-choices');
      var locked = false;

      choices.forEach(function (c) {
        var btn = el('button', 'sg-btn sg-choice-btn', c.word);
        btn.type = 'button';
        btn.addEventListener('click', function () {
          if (locked) return;
          locked = true;
          if (c.word === item.word) {
            btn.classList.add('sg-choice-correct');
            score++; streak++;
            showRewardToast(streak);
            shell.markUsed(item.word, true);
          } else {
            btn.classList.add('sg-choice-wrong');
            streak = 0;
            shell.markUsed(item.word, false);
          }
          setTimeout(function () { idx++; draw(); }, 750);
        });
        grid.appendChild(btn);
      });
      shell.body.appendChild(grid);
    }
    draw();
  }

  // 3. Hangman
  function runHangman(shell, items) {
    var deck = shuffle(items);
    var idx = 0, score = 0;

    function drawRound() {
      if (idx >= deck.length) return renderEndScreen(shell.body, 'hangman', score, deck.length);
      var item = deck[idx];
      var target = item.word.trim().toUpperCase();
      var guessed = new Set();
      var tries = 7;
      var hintShown = false;

      function isWon() {
        for (var i = 0; i < target.length; i++) {
          var ch = target[i];
          if (/[A-Z\\u00C0-\\u024F]/.test(ch) && !guessed.has(ch)) return false;
        }
        return true;
      }

      function render() {
        shell.stats.innerHTML = '';
        shell.stats.appendChild(el('span', 'sg-stat-pill', (idx + 1) + '/' + deck.length));
        shell.stats.appendChild(el('span', 'sg-stat-pill', t('triesLeft') + ': ' + tries));
        shell.stats.appendChild(el('span', 'sg-stat-pill', t('score') + ': ' + score));

        shell.body.innerHTML = '';
        var wordRow = el('div', 'sg-hangman-word');
        for (var i = 0; i < target.length; i++) {
          var ch = target[i];
          var show = !/[A-Z\\u00C0-\\u024F]/.test(ch) || guessed.has(ch) || tries <= 0;
          wordRow.appendChild(el('span', 'sg-letter-slot', show ? ch : ''));
        }
        shell.body.appendChild(wordRow);

        if (hintShown && item.definition.length) {
          shell.body.appendChild(el('div', 'sg-feedback sg-feedback-info', item.definition[0]));
        }

        var won = isWon();
        if (won || tries <= 0) {
          if (won) { score++; showRewardToast(); }
          shell.markUsed(target, won);
          var fb = el('div', 'sg-feedback ' + (won ? 'sg-feedback-ok' : 'sg-feedback-err'), won ? t('correct') : (t('wrong') + ' ' + target));
          shell.body.appendChild(fb);
          var nextBtn = el('button', 'sg-btn sg-btn-primary', t('next'));
          nextBtn.type = 'button';
          nextBtn.style.marginTop = '12px';
          nextBtn.addEventListener('click', function () { idx++; drawRound(); });
          shell.body.appendChild(nextBtn);
          return;
        }

        var kb = el('div', 'sg-kb-grid');
        'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(function (letter) {
          var btn = el('button', 'sg-btn sg-kb-key', letter);
          btn.type = 'button';
          btn.disabled = guessed.has(letter);
          btn.addEventListener('click', function () {
            if (guessed.has(letter)) return;
            guessed.add(letter);
            if (target.indexOf(letter) === -1) tries--;
            render();
          });
          kb.appendChild(btn);
        });
        shell.body.appendChild(kb);

        var hRow = el('div', 'sg-input-row');
        var hInp = el('input', 'sg-input');
        hInp.placeholder = t('typeAnswer');
        var hChk = el('button', 'sg-btn sg-btn-sage', t('check'));
        hChk.type = 'button';
        function submitHangmanInput() {
          var val = hInp.value.trim().toUpperCase();
          if (!val) return;
          if (val.length === 1) {
            if (!guessed.has(val)) {
              guessed.add(val);
              if (target.indexOf(val) === -1) tries--;
            }
          } else if (normText(val) === normText(target)) {
            for (var j = 0; j < target.length; j++) guessed.add(target[j]);
          } else {
            tries--;
          }
          render();
        }
        hChk.addEventListener('click', submitHangmanInput);
        hInp.addEventListener('keydown', function (e) { if (e.key === 'Enter') submitHangmanInput(); });
        hRow.appendChild(hInp);
        hRow.appendChild(hChk);
        shell.body.appendChild(hRow);

        var row = el('div', 'sg-header-actions');
        row.style.marginTop = '12px';
        var hBtn = el('button', 'sg-btn sg-btn-sm sg-btn-amber', t('hint'));
        hBtn.type = 'button';
        hBtn.disabled = hintShown || !item.definition.length;
        hBtn.addEventListener('click', function () { hintShown = true; render(); });
        row.appendChild(hBtn);
        shell.body.appendChild(row);
      }
      render();
    }
    drawRound();
  }

  // 4. Scrambled Word
  function runScramble(shell, items) {
    var deck = shuffle(items);
    var idx = 0, score = 0;

    function drawRound() {
      if (idx >= deck.length) return renderEndScreen(shell.body, 'scramble', score, deck.length);
      var item = deck[idx];
      var target = item.word.trim();
      var letters = shuffle(target.split('').map(function (c, i) { return { c: c, i: i }; }));
      var picked = [];

      function render() {
        shell.stats.innerHTML = '';
        shell.stats.appendChild(el('span', 'sg-stat-pill', (idx + 1) + '/' + deck.length));
        shell.stats.appendChild(el('span', 'sg-stat-pill', t('score') + ': ' + score));

        shell.body.innerHTML = '';
        if (item.definition.length) {
          var box = el('div', 'sg-prompt-box');
          box.appendChild(el('p', 'sg-prompt-title', item.definition[0]));
          shell.body.appendChild(box);
        }
        var tray = el('div', 'sg-tile-tray');
        picked.forEach(function (p, pos) {
          var tile = el('button', 'sg-tile', p.c);
          tile.type = 'button';
          tile.addEventListener('click', function () { picked.splice(pos, 1); render(); });
          tray.appendChild(tile);
        });
        shell.body.appendChild(tray);

        var pool = el('div', 'sg-tile-tray');
        letters.forEach(function (l) {
          var used = picked.some(function (p) { return p.i === l.i; });
          var tile = el('button', 'sg-tile' + (used ? ' sg-tile-used' : ''), l.c);
          tile.type = 'button';
          tile.disabled = used;
          tile.addEventListener('click', function () { picked.push(l); render(); });
          pool.appendChild(tile);
        });
        shell.body.appendChild(pool);

        var sRow = el('div', 'sg-input-row');
        var sInp = el('input', 'sg-input');
        sInp.placeholder = t('typeAnswer');
        sRow.appendChild(sInp);
        shell.body.appendChild(sRow);

        var row = el('div', 'sg-header-actions');
        row.style.marginTop = '10px';
        var clr = el('button', 'sg-btn sg-btn-sm', t('clear'));
        clr.type = 'button';
        clr.addEventListener('click', function () { picked = []; sInp.value = ''; render(); });
        var chk = el('button', 'sg-btn sg-btn-sage', t('check'));
        chk.type = 'button';
        function checkScramble() {
          var typed = sInp.value.trim();
          var guess = typed || picked.map(function (p) { return p.c; }).join('');
          if (normText(guess) === normText(target)) {
            score++;
            showRewardToast();
            shell.markUsed(target, true);
            idx++;
            drawRound();
          } else {
            shell.body.appendChild(el('div', 'sg-feedback sg-feedback-err', t('wrong') + ' ' + target));
          }
        }
        chk.addEventListener('click', checkScramble);
        sInp.addEventListener('keydown', function (e) { if (e.key === 'Enter') checkScramble(); });
        var skipBtn = el('button', 'sg-btn sg-btn-sm', t('skip'));
        skipBtn.type = 'button';
        skipBtn.addEventListener('click', function () { shell.markUsed(target, false); idx++; drawRound(); });
        row.appendChild(clr);
        row.appendChild(chk);
        row.appendChild(skipBtn);
        shell.body.appendChild(row);
      }
      render();
    }
    drawRound();
  }

  // 5. Word Quest
  function runWordQuest(shell, items) {
    var deck = shuffle(items);
    var idx = 0, score = 0;

    function drawRound() {
      if (idx >= deck.length) return renderEndScreen(shell.body, 'wordquest', score, deck.length * 3);
      var item = deck[idx];
      var clues = [];
      if (item.partOfSpeech) clues.push('POS: ' + item.partOfSpeech);
      clues.push('Length: ' + item.word.length + ' (' + item.word[0] + '...)');
      if (item.definition.length) clues.push(item.definition[0]);
      if (item.exampleSentence.length) clues.push(item.exampleSentence[0].replace(new RegExp(item.word, 'gi'), '____'));
      var revealed = 1;

      function render() {
        shell.stats.innerHTML = '';
        shell.stats.appendChild(el('span', 'sg-stat-pill', (idx + 1) + '/' + deck.length));
        shell.stats.appendChild(el('span', 'sg-stat-pill', t('score') + ': ' + score));

        shell.body.innerHTML = '';
        var box = el('div', 'sg-prompt-box');
        clues.slice(0, revealed).forEach(function (c) { box.appendChild(el('p', '', c)); });
        shell.body.appendChild(box);

        var iRow = el('div', 'sg-input-row');
        var inp = el('input', 'sg-input');
        inp.placeholder = t('typeAnswer');
        var chk = el('button', 'sg-btn sg-btn-sage', t('check'));
        chk.type = 'button';
        chk.addEventListener('click', function () {
          if (normText(inp.value) === normText(item.word)) {
            score += Math.max(1, 4 - revealed);
            showRewardToast();
            shell.markUsed(item.word, true);
            idx++;
            drawRound();
          } else {
            shell.markUsed(item.word, false);
            shell.body.appendChild(el('div', 'sg-feedback sg-feedback-err', t('wrong') + ' ' + item.word));
            setTimeout(function () { idx++; drawRound(); }, 1000);
          }
        });
        var hBtn = el('button', 'sg-btn sg-btn-amber', t('hint'));
        hBtn.type = 'button';
        hBtn.disabled = revealed >= clues.length;
        hBtn.addEventListener('click', function () { revealed++; render(); });
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') chk.click(); });
      iRow.appendChild(inp);
        iRow.appendChild(chk);
        iRow.appendChild(hBtn);
        shell.body.appendChild(iRow);
      }
      render();
    }
    drawRound();
  }

  // 6. Phonetic Guess (IPA)
  function runIpa(shell, items) {
    var deck = shuffle(items);
    var idx = 0, score = 0;
    function draw() {
      if (idx >= deck.length) return renderEndScreen(shell.body, 'ipa', score, deck.length);
      var item = deck[idx];
      shell.stats.innerHTML = '';
      shell.stats.appendChild(el('span', 'sg-stat-pill', (idx + 1) + '/' + deck.length));
      shell.stats.appendChild(el('span', 'sg-stat-pill', t('score') + ': ' + score));
      shell.body.innerHTML = '';
      var box = el('div', 'sg-prompt-box');
      box.appendChild(el('p', 'sg-prompt-title', item.ipa));
      shell.body.appendChild(box);

      var distractors = shuffle(items.filter(function (w) { return w.word !== item.word; })).slice(0, 3);
      var choices = shuffle([item].concat(distractors));
      var grid = el('div', 'sg-choices');
      choices.forEach(function (c) {
        var btn = el('button', 'sg-btn sg-choice-btn', c.word);
        btn.type = 'button';
        btn.addEventListener('click', function () {
          if (c.word === item.word) { btn.classList.add('sg-choice-correct'); score++; showRewardToast(); shell.markUsed(item.word, true); }
          else { btn.classList.add('sg-choice-wrong'); shell.markUsed(item.word, false); }
          setTimeout(function () { idx++; draw(); }, 700);
        });
        grid.appendChild(btn);
      });
      shell.body.appendChild(grid);
    }
    draw();
  }

  // 7. Synonyms & Antonyms
  function runSynAnt(shell, items) {
    var deck = shuffle(items);
    var idx = 0, score = 0;
    function draw() {
      if (idx >= deck.length) return renderEndScreen(shell.body, 'synant', score, deck.length);
      var item = deck[idx];
      var useSyn = item.synonyms.length > 0;
      var targetAns = useSyn ? item.synonyms[0] : item.antonyms[0];
      shell.stats.innerHTML = '';
      shell.stats.appendChild(el('span', 'sg-stat-pill', (idx + 1) + '/' + deck.length));
      shell.stats.appendChild(el('span', 'sg-stat-pill', t('score') + ': ' + score));
      shell.body.innerHTML = '';
      var box = el('div', 'sg-prompt-box');
      box.appendChild(el('span', 'sg-badge', useSyn ? 'SYNONYM' : 'ANTONYM'));
      box.appendChild(el('p', 'sg-prompt-title', item.word));
      shell.body.appendChild(box);

      var pool = shuffle(items.filter(function (w) { return w.word !== item.word; })).slice(0, 3).map(function (w) {
        return (w.synonyms[0] || w.antonyms[0] || w.word);
      });
      var choices = shuffle([targetAns].concat(pool));
      var grid = el('div', 'sg-choices');
      choices.forEach(function (c) {
        var btn = el('button', 'sg-btn sg-choice-btn', c);
        btn.type = 'button';
        btn.addEventListener('click', function () {
          if (c === targetAns) { btn.classList.add('sg-choice-correct'); score++; showRewardToast(); shell.markUsed(item.word, true); }
          else { btn.classList.add('sg-choice-wrong'); shell.markUsed(item.word, false); }
          setTimeout(function () { idx++; draw(); }, 700);
        });
        grid.appendChild(btn);
      });
      shell.body.appendChild(grid);
    }
    draw();
  }

  // 8. Word Search (tap start & end cell)
  function runWordSearch(shell, items) {
    var chosen = shuffle(items).slice(0, 8).map(function (w) { return w.word.trim().toUpperCase(); });
    var size = 11;
    var grid = [];
    for (var r = 0; r < size; r++) {
      grid[r] = [];
      for (var c = 0; c < size; c++) grid[r][c] = '';
    }
    var placed = [];
    var dirs = [[0, 1], [1, 0], [1, 1]];

    chosen.forEach(function (word) {
      if (word.length > size) return;
      for (var attempt = 0; attempt < 40; attempt++) {
        var d = dirs[Math.floor(Math.random() * dirs.length)];
        var sr = Math.floor(Math.random() * size);
        var sc = Math.floor(Math.random() * size);
        var er = sr + d[0] * (word.length - 1);
        var ec = sc + d[1] * (word.length - 1);
        if (er < 0 || er >= size || ec < 0 || ec >= size) continue;
        var ok = true;
        for (var k = 0; k < word.length; k++) {
          var existing = grid[sr + d[0] * k][sc + d[1] * k];
          if (existing && existing !== word[k]) { ok = false; break; }
        }
        if (ok) {
          var coords = [];
          for (var k2 = 0; k2 < word.length; k2++) {
            var rr = sr + d[0] * k2, cc = sc + d[1] * k2;
            grid[rr][cc] = word[k2];
            coords.push(rr + ',' + cc);
          }
          placed.push({ word: word, coords: coords, found: false });
          break;
        }
      }
    });

    var alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (var r2 = 0; r2 < size; r2++) {
      for (var c2 = 0; c2 < size; c2++) {
        if (!grid[r2][c2]) grid[r2][c2] = alpha[Math.floor(Math.random() * alpha.length)];
      }
    }

    var startCell = null;
    var foundCells = new Set();

    function render() {
      var foundCount = placed.filter(function (p) { return p.found; }).length;
      shell.stats.innerHTML = '';
      shell.stats.appendChild(el('span', 'sg-stat-pill', t('foundWords') + ': ' + foundCount + '/' + placed.length));
      if (foundCount === placed.length && placed.length > 0) {
        return renderEndScreen(shell.body, 'wordsearch', foundCount, placed.length);
      }

      shell.body.innerHTML = '';
      shell.body.appendChild(el('p', 'sg-subtitle', t('tapStartEnd')));
      var wsGrid = el('div', 'sg-ws-grid');
      wsGrid.style.gridTemplateColumns = 'repeat(' + size + ', 1fr)';

      for (var rr = 0; rr < size; rr++) {
        for (var cc = 0; cc < size; cc++) {
          (function (rIdx, cIdx) {
            var key = rIdx + ',' + cIdx;
            var cls = 'sg-ws-cell';
            if (foundCells.has(key)) cls += ' sg-ws-cell-found';
            else if (startCell && startCell.r === rIdx && startCell.c === cIdx) cls += ' sg-ws-cell-sel';
            var cell = el('button', cls, grid[rIdx][cIdx]);
            cell.type = 'button';
            cell.addEventListener('click', function () {
              if (!startCell) { startCell = { r: rIdx, c: cIdx }; render(); return; }
              var dr = rIdx - startCell.r, dc = cIdx - startCell.c;
              var steps = Math.max(Math.abs(dr), Math.abs(dc));
              if (steps === 0 || (dr !== 0 && dc !== 0 && Math.abs(dr) !== Math.abs(dc))) {
                startCell = { r: rIdx, c: cIdx };
                render();
                return;
              }
              var sr = dr === 0 ? 0 : dr / Math.abs(dr);
              var sc = dc === 0 ? 0 : dc / Math.abs(dc);
              var line = [];
              var str = '';
              for (var s = 0; s <= steps; s++) {
                var nr = startCell.r + sr * s, nc = startCell.c + sc * s;
                line.push(nr + ',' + nc);
                str += grid[nr][nc];
              }
              var rev = str.split('').reverse().join('');
              placed.forEach(function (p) {
                if (!p.found && (p.word === str || p.word === rev)) {
                  p.found = true;
                  p.coords.forEach(function (k3) { foundCells.add(k3); });
                  showRewardToast();
                  shell.markUsed(p.word, true);
                }
              });
              startCell = null;
              render();
            });
            wsGrid.appendChild(cell);
          })(rr, cc);
        }
      }
      shell.body.appendChild(wsGrid);

      var wordList = el('div', 'sg-ws-words');
      placed.forEach(function (p) {
        wordList.appendChild(el('span', 'sg-badge' + (p.found ? ' sg-ws-word-found' : ''), p.word));
      });
      shell.body.appendChild(wordList);
    }
    render();
  }

  // 9. Sentence Builder
  function runSentenceBuilder(shell, items) {
    var deck = shuffle(items);
    var idx = 0, score = 0;

    function drawRound() {
      if (idx >= deck.length) return renderEndScreen(shell.body, 'sentencebuilder', score, deck.length);
      var item = deck[idx];
      var target = item.exampleSentence[0].replace(/[.!?]+$/, '').trim();
      var tokens = target.split(/\\s+/);
      var pool = shuffle(tokens.map(function (w, i) { return { w: w, i: i }; }));
      var picked = [];

      function render() {
        shell.stats.innerHTML = '';
        shell.stats.appendChild(el('span', 'sg-stat-pill', (idx + 1) + '/' + deck.length));
        shell.stats.appendChild(el('span', 'sg-stat-pill', t('score') + ': ' + score));
        shell.body.innerHTML = '';

        var box = el('div', 'sg-prompt-box');
        box.appendChild(el('p', 'sg-prompt-title', item.word));
        if (item.definition.length) box.appendChild(el('p', '', item.definition[0]));
        shell.body.appendChild(box);

        var tray = el('div', 'sg-tile-tray');
        picked.forEach(function (p, pos) {
          var tile = el('button', 'sg-tile', p.w);
          tile.type = 'button';
          tile.addEventListener('click', function () { picked.splice(pos, 1); render(); });
          tray.appendChild(tile);
        });
        shell.body.appendChild(tray);

        var poolTray = el('div', 'sg-tile-tray');
        pool.forEach(function (tItem) {
          var used = picked.some(function (p) { return p.i === tItem.i; });
          var tile = el('button', 'sg-tile' + (used ? ' sg-tile-used' : ''), tItem.w);
          tile.type = 'button';
          tile.disabled = used;
          tile.addEventListener('click', function () { picked.push(tItem); render(); });
          poolTray.appendChild(tile);
        });
        shell.body.appendChild(poolTray);

        var sbRow = el('div', 'sg-input-row');
        var sbInp = el('input', 'sg-input');
        sbInp.placeholder = t('typeAnswer');
        sbRow.appendChild(sbInp);
        shell.body.appendChild(sbRow);

        var row = el('div', 'sg-header-actions');
        row.style.marginTop = '10px';
        var clr = el('button', 'sg-btn sg-btn-sm', t('clear'));
        clr.type = 'button';
        clr.addEventListener('click', function () { picked = []; sbInp.value = ''; render(); });
        var chk = el('button', 'sg-btn sg-btn-sage', t('check'));
        chk.type = 'button';
        function checkSentenceBuilder() {
          var typed = sbInp.value.trim();
          var guess = typed || picked.map(function (p) { return p.w; }).join(' ');
          if (normText(guess) === normText(target)) { score++; showRewardToast(); shell.markUsed(item.word, true); idx++; drawRound(); }
          else shell.body.appendChild(el('div', 'sg-feedback sg-feedback-err', t('wrong') + ' ' + target));
        }
        chk.addEventListener('click', checkSentenceBuilder);
        sbInp.addEventListener('keydown', function (e) { if (e.key === 'Enter') checkSentenceBuilder(); });
        var skipBtn = el('button', 'sg-btn sg-btn-sm', t('skip'));
        skipBtn.type = 'button';
        skipBtn.addEventListener('click', function () { shell.markUsed(item.word, false); idx++; drawRound(); });
        row.appendChild(clr);
        row.appendChild(chk);
        row.appendChild(skipBtn);
        shell.body.appendChild(row);
      }
      render();
    }
    drawRound();
  }

  // 10. Quiz
  function runQuiz(shell, items) {
    var deck = shuffle(items);
    var idx = 0, score = 0;

    function draw() {
      if (idx >= deck.length) return renderEndScreen(shell.body, 'quiz', score, deck.length);
      var q = deck[idx];
      shell.stats.innerHTML = '';
      shell.stats.appendChild(el('span', 'sg-stat-pill', t('question') + ' ' + (idx + 1) + '/' + deck.length));
      shell.stats.appendChild(el('span', 'sg-stat-pill', t('score') + ': ' + score));

      shell.body.innerHTML = '';
      var box = el('div', 'sg-prompt-box');
      box.appendChild(el('p', 'sg-prompt-title', q.question));
      if (q.theme) box.appendChild(el('span', 'sg-badge', q.theme));
      shell.body.appendChild(box);

      var grid = el('div', 'sg-choices');
      var locked = false;
      (q.answers || []).forEach(function (ans, aIdx) {
        var btn = el('button', 'sg-btn sg-choice-btn', ans);
        btn.type = 'button';
        btn.addEventListener('click', function () {
          if (locked) return;
          locked = true;
          if (aIdx === q.correctIndex) { btn.classList.add('sg-choice-correct'); score++; showRewardToast(); shell.markUsed(q.question, true); }
          else { btn.classList.add('sg-choice-wrong'); shell.markUsed(q.question, false); }
          setTimeout(function () { idx++; draw(); }, 750);
        });
        grid.appendChild(btn);
      });
      shell.body.appendChild(grid);
    }
    draw();
  }

  // 11. Gap Fill
  function runGapFill(shell, items) {
    var deck = shuffle(items);
    var idx = 0, score = 0;

    function draw() {
      if (idx >= deck.length) return renderEndScreen(shell.body, 'gapfill', score, deck.length);
      var item = deck[idx];
      shell.stats.innerHTML = '';
      shell.stats.appendChild(el('span', 'sg-stat-pill', (idx + 1) + '/' + deck.length));
      shell.stats.appendChild(el('span', 'sg-stat-pill', t('score') + ': ' + score));
      shell.body.innerHTML = '';

      var blanked = item.sentence.replace(new RegExp(item.removedWord.replace(/[.*+?^$\{}()|[\\]\\\\]/g, '\\\\$&'), 'i'), '______');
      var box = el('div', 'sg-prompt-box');
      box.appendChild(el('p', 'sg-prompt-title', blanked));
      var meta = [item.infinitive && ('(' + item.infinitive + ')'), item.grammarType, item.level].filter(Boolean).join(' | ');
      if (meta) box.appendChild(el('p', '', meta));
      shell.body.appendChild(box);

      var iRow = el('div', 'sg-input-row');
      var inp = el('input', 'sg-input');
      inp.placeholder = t('typeAnswer');
      var chk = el('button', 'sg-btn sg-btn-sage', t('check'));
      chk.type = 'button';
      var accepted = [item.removedWord];
      var pushExtra = function (val) {
        if (!val) return;
        if (Array.isArray(val)) val.forEach(pushExtra);
        else if (typeof val === 'string') val.split(/[,;/|]+/).forEach(function (p) { if (p.trim()) accepted.push(p.trim()); });
      };
      pushExtra(item.acceptedAnswers);
      pushExtra(item.answers);
      var seenAns = Object.create(null);
      accepted = accepted.filter(function (a) {
        var s = String(a || '').trim();
        var k = normText(s);
        if (!s || !k || seenAns[k]) return false;
        seenAns[k] = true;
        return true;
      });
      var allAnsText = accepted.join(' / ');

      var locked = false;
      chk.addEventListener('click', function () {
        if (locked) return;
        locked = true;
        var valNorm = normText(inp.value);
        if (valNorm && accepted.some(function (a) { return normText(a) === valNorm; })) {
          score++; showRewardToast(); shell.markUsed(item.removedWord, true);
          if (accepted.length > 1) {
            shell.body.appendChild(el('div', 'sg-feedback sg-feedback-ok', allAnsText));
            setTimeout(function () { idx++; draw(); }, 900);
          } else {
            idx++; draw();
          }
        } else {
          shell.markUsed(item.removedWord, false);
          shell.body.appendChild(el('div', 'sg-feedback sg-feedback-err', t('wrong') + ' ' + allAnsText));
          setTimeout(function () { idx++; draw(); }, 1000);
        }
      });
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') chk.click(); });
      iRow.appendChild(inp);
      iRow.appendChild(chk);
      shell.body.appendChild(iRow);
    }
    draw();
  }

  // 12. Find the Error
  function runFindError(shell, items) {
    var deck = shuffle(items);
    var idx = 0, score = 0;

    function draw() {
      if (idx >= deck.length) return renderEndScreen(shell.body, 'finderror', score, deck.length);
      var item = deck[idx];
      shell.stats.innerHTML = '';
      shell.stats.appendChild(el('span', 'sg-stat-pill', (idx + 1) + '/' + deck.length));
      shell.stats.appendChild(el('span', 'sg-stat-pill', t('score') + ': ' + score));
      shell.body.innerHTML = '';

      var box = el('div', 'sg-prompt-box');
      box.appendChild(el('p', 'sg-prompt-title', item.erroneous));
      if (item.category) box.appendChild(el('span', 'sg-badge', item.category));
      shell.body.appendChild(box);

      var iRow = el('div', 'sg-input-row');
      var inp = el('input', 'sg-input');
      inp.value = item.erroneous;
      var chk = el('button', 'sg-btn sg-btn-sage', t('check'));
      chk.type = 'button';
      chk.addEventListener('click', function () {
        var ok = normText(inp.value) === normText(item.correct);
        if (ok) { score++; showRewardToast(); }
        shell.markUsed(item.correct, ok);
        var fb = el('div', 'sg-feedback ' + (ok ? 'sg-feedback-ok' : 'sg-feedback-err'), (ok ? t('correct') : (t('wrong') + ' ' + item.correct)) + (item.explanation ? ' — ' + item.explanation : ''));
        shell.body.appendChild(fb);
        var nextBtn = el('button', 'sg-btn sg-btn-primary', t('next'));
        nextBtn.type = 'button';
        nextBtn.style.marginTop = '10px';
        nextBtn.addEventListener('click', function () { shell.markUsed(item.topic || item.category || 'Grammar', true); idx++; draw(); });
        shell.body.appendChild(nextBtn);
      });
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') chk.click(); });
      iRow.appendChild(inp);
      iRow.appendChild(chk);
      shell.body.appendChild(iRow);
    }
    draw();
  }

  // 13. Order Sentences
  function runOrderSentences(shell, items) {
    var deck = shuffle(items);
    var idx = 0, score = 0;

    function drawRound() {
      if (idx >= deck.length) return renderEndScreen(shell.body, 'ordersentences', score, deck.length);
      var item = deck[idx];
      var correctParts = item.parts || [];
      var current = shuffle(correctParts.map(function (text, i) { return { text: text, i: i }; }));

      function render() {
        shell.stats.innerHTML = '';
        shell.stats.appendChild(el('span', 'sg-stat-pill', (idx + 1) + '/' + deck.length));
        shell.stats.appendChild(el('span', 'sg-stat-pill', t('score') + ': ' + score));
        shell.body.innerHTML = '';
        if (item.title) shell.body.appendChild(el('h3', 'sg-prompt-title', item.title));

        var list = el('div', 'sg-order-list');
        current.forEach(function (part, pos) {
          var row = el('div', 'sg-order-item');
          row.appendChild(el('span', '', part.text));
          var btns = el('div', 'sg-order-btns');
          var up = el('button', 'sg-btn sg-btn-sm', t('moveUp'));
          up.type = 'button';
          up.disabled = pos === 0;
          up.addEventListener('click', function () {
            var tmp = current[pos - 1]; current[pos - 1] = current[pos]; current[pos] = tmp; render();
          });
          var dn = el('button', 'sg-btn sg-btn-sm', t('moveDown'));
          dn.type = 'button';
          dn.disabled = pos === current.length - 1;
          dn.addEventListener('click', function () {
            var tmp = current[pos + 1]; current[pos + 1] = current[pos]; current[pos] = tmp; render();
          });
          btns.appendChild(up);
          btns.appendChild(dn);
          row.appendChild(btns);
          list.appendChild(row);
        });
        shell.body.appendChild(list);

        var chk = el('button', 'sg-btn sg-btn-sage', t('check'));
        chk.type = 'button';
        chk.addEventListener('click', function () {
          var ok = current.every(function (p, pos) { return p.i === pos; });
          if (ok) { score++; showRewardToast(); shell.markUsed(item.title || (correctParts[0] || '').slice(0, 32), true); idx++; drawRound(); }
          else shell.body.appendChild(el('div', 'sg-feedback sg-feedback-err', t('wrong') + ' 1.. ' + correctParts.length));
        });
        shell.body.appendChild(chk);
      }
      render();
    }
    drawRound();
  }

  // 14. Grammar Practice
  function runGrammar(shell, items) {
    var deck = shuffle(items);
    var idx = 0;
    function draw() {
      if (idx >= deck.length) return renderEndScreen(shell.body, 'grammar', deck.length, deck.length);
      var item = deck[idx];
      shell.stats.innerHTML = '';
      shell.stats.appendChild(el('span', 'sg-stat-pill', (idx + 1) + '/' + deck.length));
      shell.body.innerHTML = '';
      var box = el('div', 'sg-prompt-box');
      box.appendChild(el('p', 'sg-prompt-title', item.topic || item.category || 'Grammar'));
      if (item.level) box.appendChild(el('span', 'sg-badge', item.level));
      if (item.common_mistake) box.appendChild(el('p', '', item.common_mistake));
      if (item.syntax) {
        var synText = typeof item.syntax === 'string' ? item.syntax : JSON.stringify(item.syntax);
        var revBox = el('p', 'sg-hidden', synText);
        var revBtn = el('button', 'sg-btn sg-btn-sm sg-btn-amber', t('reveal'));
        revBtn.type = 'button';
        revBtn.addEventListener('click', function () { revBox.classList.toggle('sg-hidden'); });
        box.appendChild(revBtn);
        box.appendChild(revBox);
      }
      shell.body.appendChild(box);
      var nextBtn = el('button', 'sg-btn sg-btn-primary', t('next'));
      nextBtn.type = 'button';
      nextBtn.addEventListener('click', function () { shell.markUsed(item.topic || item.category || 'Grammar', true); idx++; draw(); });
      shell.body.appendChild(nextBtn);
    }
    draw();
  }

  // 15. Quote Analyser
  function runQuote(shell, items) {
    var deck = shuffle(items);
    var idx = 0, score = 0;
    function draw() {
      if (idx >= deck.length) return renderEndScreen(shell.body, 'quote', score, deck.length);
      var item = deck[idx];
      shell.stats.innerHTML = '';
      shell.stats.appendChild(el('span', 'sg-stat-pill', (idx + 1) + '/' + deck.length));
      shell.stats.appendChild(el('span', 'sg-stat-pill', t('score') + ': ' + score));
      shell.body.innerHTML = '';
      var box = el('div', 'sg-prompt-box');
      box.appendChild(el('p', 'sg-prompt-title', '"' + item.quote + '"'));
      shell.body.appendChild(box);

      var authors = Array.from(new Set(items.map(function (q) { return q.author; }).filter(Boolean)));
      if (item.author && authors.length >= 2) {
        var distractors = shuffle(authors.filter(function (a) { return a !== item.author; })).slice(0, 3);
        var choices = shuffle([item.author].concat(distractors));
        var grid = el('div', 'sg-choices');
        choices.forEach(function (a) {
          var btn = el('button', 'sg-btn sg-choice-btn', a);
          btn.type = 'button';
          btn.addEventListener('click', function () {
            if (a === item.author) { btn.classList.add('sg-choice-correct'); score++; showRewardToast(); shell.markUsed(item.author, true); }
            else { btn.classList.add('sg-choice-wrong'); shell.markUsed(item.author, false); }
            setTimeout(function () { idx++; draw(); }, 750);
          });
          grid.appendChild(btn);
        });
        shell.body.appendChild(grid);
      } else {
        if (item.explanation) shell.body.appendChild(el('p', '', item.explanation));
        var nextBtn = el('button', 'sg-btn sg-btn-primary', t('next'));
        nextBtn.type = 'button';
        nextBtn.addEventListener('click', function () { score++; idx++; draw(); });
        shell.body.appendChild(nextBtn);
      }
    }
    draw();
  }

  // 16. Choose Your Story
  function runStory(shell, items) {
    var story = items[0];
    if (!story || !story.stages) return;
    var keys = Object.keys(story.stages);
    var curKey = story.stages.start ? 'start' : keys[0];

    function draw() {
      var stage = story.stages[curKey] || {};
      shell.body.innerHTML = '';
      var box = el('div', 'sg-prompt-box');
      box.appendChild(el('h3', 'sg-prompt-title', story.title));
      box.appendChild(el('p', '', stage.text || stage.content || ''));
      shell.body.appendChild(box);

      var choices = Array.isArray(stage.choices) ? stage.choices : [];
      if (!choices.length) {
        var rst = el('button', 'sg-btn sg-btn-amber', t('storyEnd'));
        rst.type = 'button';
        rst.addEventListener('click', function () { curKey = story.stages.start ? 'start' : keys[0]; draw(); });
        shell.body.appendChild(rst);
        return;
      }
      var grid = el('div', 'sg-choices');
      choices.forEach(function (ch) {
        var btn = el('button', 'sg-btn sg-choice-btn', ch.label || ch.text || ch.next);
        btn.type = 'button';
        btn.addEventListener('click', function () { curKey = ch.next || ch.target; draw(); });
        grid.appendChild(btn);
      });
      shell.body.appendChild(grid);
    }
    draw();
  }

  // 17. Dictation
  function runDictation(shell, items) {
    var deck = shuffle(items);
    var idx = 0, score = 0;

    var TTS_LANG_MAP = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', it: 'it-IT', es: 'es-ES', pt: 'pt-PT' };
    function speakText(text, rate, lang) {
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      var rawLang = String(lang || '').trim().toLowerCase();
      var code = rawLang.slice(0, 2);
      var bcp = TTS_LANG_MAP[code] || rawLang || '';
      if (bcp) {
        u.lang = bcp;
        try {
          var voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
          var exact = voices.find(function (v) { return String(v.lang || '').toLowerCase().replace('_', '-') === bcp.toLowerCase(); });
          var prefix = exact || voices.find(function (v) { return String(v.lang || '').toLowerCase().indexOf(code) === 0; });
          if (prefix) u.voice = prefix;
        } catch (_) {}
      }
      u.rate = rate;
      window.speechSynthesis.speak(u);
    }

    activeCleanup = function () {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };

    function draw() {
      if (idx >= deck.length) return renderEndScreen(shell.body, 'dictation', score, deck.length);
      var item = deck[idx];
      shell.stats.innerHTML = '';
      shell.stats.appendChild(el('span', 'sg-stat-pill', (idx + 1) + '/' + deck.length));
      shell.stats.appendChild(el('span', 'sg-stat-pill', t('score') + ': ' + score));
      shell.body.innerHTML = '';

      if (item.title) shell.body.appendChild(el('h3', 'sg-prompt-title', item.title));
      if (!('speechSynthesis' in window)) {
        shell.body.appendChild(el('div', 'sg-feedback sg-feedback-info', t('noTtsWarning')));
      } else {
        var row = el('div', 'sg-header-actions');
        var p1 = el('button', 'sg-btn sg-btn-amber', t('speak'));
        p1.type = 'button';
        p1.addEventListener('click', function () { speakText(item.text, 1.0, item.sourceLanguage || ''); });
        var p2 = el('button', 'sg-btn sg-btn-sm', t('slowSpeak'));
        p2.type = 'button';
        p2.addEventListener('click', function () { speakText(item.text, 0.75, item.sourceLanguage || ''); });
        row.appendChild(p1);
        row.appendChild(p2);
        shell.body.appendChild(row);
      }

      var iRow = el('div', 'sg-input-row');
      var inp = el('input', 'sg-input');
      inp.placeholder = t('typeAnswer');
      var chk = el('button', 'sg-btn sg-btn-sage', t('check'));
      chk.type = 'button';
      chk.addEventListener('click', function () {
        var ok = normText(inp.value) === normText(item.text);
        if (ok) { score++; showRewardToast(); }
        shell.markUsed(item.title || item.text.slice(0, 28), ok);
        shell.body.appendChild(el('div', 'sg-feedback ' + (ok ? 'sg-feedback-ok' : 'sg-feedback-err'), ok ? t('correct') : (t('wrong') + ' ' + item.text)));
        var nextBtn = el('button', 'sg-btn sg-btn-primary', t('next'));
        nextBtn.type = 'button';
        nextBtn.style.marginTop = '10px';
        nextBtn.addEventListener('click', function () { shell.markUsed(item.topic || item.category || 'Grammar', true); idx++; draw(); });
        shell.body.appendChild(nextBtn);
      });
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') chk.click(); });
      iRow.appendChild(inp);
      iRow.appendChild(chk);
      shell.body.appendChild(iRow);
    }
    draw();
  }

  loadProgress();
  renderHome();
})();`;
  }

  global.StandaloneGameRuntime = { getStandaloneGameRuntimeJs };
})(window);
