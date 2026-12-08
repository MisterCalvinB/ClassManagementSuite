// ================================================================
// GAME: DESCRIBE & GUESS (TABOO-STYLE TEAM WORD GUESSING)
// ================================================================

let describeObj = null;
let describeSelectedDef = '';
let describeMode = 'taboo'; // 'standard' | 'taboo'
let describeCardHidden = false;
let describeRevealed = false;
let describeTabooWords = [];

const DESCRIBE_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'onto', 'upon',
  'about', 'over', 'under', 'after', 'before', 'between', 'through', 'during',
  'have', 'has', 'had', 'having', 'being', 'been', 'were', 'was', 'are', 'is',
  'not', 'but', 'can', 'could', 'will', 'would', 'should', 'may', 'might',
  'one', 'two', 'some', 'any', 'all', 'very', 'more', 'most', 'much', 'many',
  'such', 'like', 'than', 'then', 'when', 'where', 'which', 'what', 'who',
  'whom', 'whose', 'how', 'why', 'used', 'make', 'made', 'something', 'someone',
  'person', 'thing', 'things', 'often', 'usually', 'especially', 'without',
  'within', 'another', 'other', 'others', 'their', 'them', 'they', 'your', 'you'
]);

function _describeBuildTabooWords(item, defText) {
  if (!item) return [];
  const target = String(item.word || '').trim().toLowerCase();
  const seen = new Set([target]);
  const out = [];

  function pushToken(raw) {
    const clean = String(raw || '').trim();
    const low = clean.toLowerCase();
    if (!clean || low.length < 3 || seen.has(low)) return;
    if (target && (low === target || low.includes(target) || target.includes(low))) return;
    seen.add(low);
    out.push(clean);
  }

  const syns = typeof _allVals === 'function' ? _allVals(item.synonyms) : [];
  syns.forEach(s => String(s).split(/[,;/]+/).forEach(pushToken));

  const ants = typeof _allVals === 'function' ? _allVals(item.antonyms) : [];
  ants.forEach(a => String(a).split(/[,;/]+/).forEach(pushToken));

  const defWords = String(defText || '')
    .replace(/[^a-zA-Z\u00C0-\u024F\s-]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 4 && !DESCRIBE_STOPWORDS.has(w.toLowerCase()));

  defWords.forEach(w => {
    if (out.length < 5) pushToken(w);
  });

  return out.slice(0, 4);
}

function describeSetMode(mode) {
  describeMode = (mode === 'standard' || mode === 'mime') ? mode : 'taboo';
  const stdBtn = document.getElementById('describe-mode-standard');
  const tabBtn = document.getElementById('describe-mode-taboo');
  const mimeBtn = document.getElementById('describe-mode-mime');
  if (stdBtn) stdBtn.classList.toggle('active', describeMode === 'standard');
  if (tabBtn) tabBtn.classList.toggle('active', describeMode === 'taboo');
  if (mimeBtn) mimeBtn.classList.toggle('active', describeMode === 'mime');
  renderDescribeCard();
}

function describeToggleHide() {
  describeCardHidden = !describeCardHidden;
  renderDescribeCard();
}

function renderDescribeCard() {
  const card = document.getElementById('describe-card');
  const wordEl = document.getElementById('describe-target-word');
  const metaEl = document.getElementById('describe-meta');
  const defEl = document.getElementById('describe-definition');
  const tabooWrap = document.getElementById('describe-taboo-wrap');
  const tabooList = document.getElementById('describe-taboo-list');
  const mimeBadge = document.getElementById('describe-mime-badge');
  const hideBtn = document.getElementById('describe-hide-btn');
  if (!card || !wordEl) return;

  if (!describeObj) {
    wordEl.textContent = '---';
    if (metaEl) metaEl.textContent = '';
    if (defEl) defEl.textContent = '';
    if (tabooWrap) tabooWrap.classList.add('hidden');
    if (mimeBadge) mimeBadge.classList.add('hidden');
    return;
  }

  if (hideBtn) {
    const labelKey = describeCardHidden ? 'describeShowCard' : 'describeHideCard';
    const fallback = describeCardHidden ? 'Show Card' : 'Hide Card';
    hideBtn.textContent = (typeof t === 'function' && t(labelKey) !== labelKey) ? t(labelKey) : fallback;
  }

  card.classList.toggle('is-masked', describeCardHidden);

  if (describeCardHidden) {
    wordEl.textContent = '• • • • •';
    if (metaEl) metaEl.textContent = '';
    if (defEl) defEl.textContent = (typeof t === 'function' && t('describeHiddenHint') !== 'describeHiddenHint')
      ? t('describeHiddenHint')
      : 'Card hidden — click Show Card for the describer.';
    if (tabooWrap) tabooWrap.classList.add('hidden');
    if (mimeBadge) mimeBadge.classList.add('hidden');
    return;
  }

  wordEl.textContent = String(describeObj.word || '').toUpperCase();
  const metaParts = [];
  if (describeObj.partOfSpeech) metaParts.push(describeObj.partOfSpeech);
  if (describeObj.level) metaParts.push(describeObj.level);
  if (metaEl) metaEl.textContent = metaParts.join(' · ');
  if (defEl) defEl.textContent = describeSelectedDef || '';

  if (mimeBadge) {
    mimeBadge.classList.toggle('hidden', describeMode !== 'mime');
  }

  if (tabooWrap && tabooList) {
    if (describeMode === 'taboo' && describeTabooWords.length > 0) {
      tabooWrap.classList.remove('hidden');
      tabooList.innerHTML = '';
      describeTabooWords.forEach(w => {
        const chip = document.createElement('span');
        chip.className = 'describe-taboo-chip';
        chip.textContent = w;
        tabooList.appendChild(chip);
      });
    } else {
      tabooWrap.classList.add('hidden');
      tabooList.innerHTML = '';
    }
  }
}

function initDescribeGame() {
  const filtered = typeof getFilteredBank === 'function' ? getFilteredBank() : [];
  if (!filtered.length) {
    describeObj = null;
    renderDescribeCard();
    return;
  }
  describeObj = pickUnused(filtered);
  describeSelectedDef = typeof _firstVal === 'function' ? _firstVal(describeObj.definition) : (describeObj.definition || '');
  describeTabooWords = _describeBuildTabooWords(describeObj, describeSelectedDef);
  describeCardHidden = false;
  describeRevealed = false;
  if (typeof setCurrentGameWord === 'function') setCurrentGameWord(describeObj);
  if (typeof trackSeenWord === 'function') trackSeenWord(describeObj, 'describe');
  const fb = document.getElementById('describe-feedback');
  if (fb) fb.classList.add('hidden');
  renderDescribeCard();
}

function describeGuessed() {
  if (!describeObj) return;
  describeRevealed = true;
  if (typeof awardPoints === 'function') awardPoints(typeof POINTS_WIN !== 'undefined' ? POINTS_WIN : 20);
  if (typeof showSuccess === 'function') {
    showSuccess(() => ltAdvanceTurnOrNext(initDescribeGame));
  } else {
    ltAdvanceTurnOrNext(initDescribeGame);
  }
}

function describeSkipFoul() {
  if (!describeObj) return;
  if (typeof awardPoints === 'function') awardPoints(typeof POINTS_WRONG_PENALTY !== 'undefined' ? POINTS_WRONG_PENALTY : -2);
  initDescribeGame();
}

function describeGiveUp() {
  if (!describeObj) return;
  describeRevealed = true;
  if (typeof awardPoints === 'function') awardPoints(typeof POINTS_LOSE !== 'undefined' ? POINTS_LOSE : -10);
  const fb = document.getElementById('describe-feedback');
  if (fb) {
    fb.innerHTML = `${typeof t === 'function' ? t('theWordWas') : 'The word was:'} <strong>${typeof _ltEscHtml === 'function' ? _ltEscHtml(describeObj.word) : describeObj.word}</strong>`;
    fb.className = 'feedback status-wrong';
    fb.classList.remove('hidden');
  }
  if (typeof showExplanationBtn === 'function') showExplanationBtn(describeObj, 'describe-feedback');
  if (typeof showFailure === 'function') {
    showFailure(`${typeof t === 'function' ? t('theWordWas') : 'The word was:'} ${describeObj.word}`, () => ltAdvanceTurnOrNext(initDescribeGame));
  } else {
    ltAdvanceTurnOrNext(initDescribeGame);
  }
}

(function bindDescribeGameEvents() {
  function wire() {
    const menuBtn = document.getElementById('menu-describe-btn');
    if (menuBtn && !menuBtn.dataset.bound) {
      menuBtn.dataset.bound = '1';
      menuBtn.addEventListener('click', () => navTo('describe-game-section'));
    }
    const backBtn = document.getElementById('describe-back-btn');
    if (backBtn && !backBtn.dataset.bound) {
      backBtn.dataset.bound = '1';
      backBtn.addEventListener('click', () => navTo('main-menu'));
    }
    const stdBtn = document.getElementById('describe-mode-standard');
    if (stdBtn && !stdBtn.dataset.bound) {
      stdBtn.dataset.bound = '1';
      stdBtn.addEventListener('click', () => describeSetMode('standard'));
    }
    const tabBtn = document.getElementById('describe-mode-taboo');
    if (tabBtn && !tabBtn.dataset.bound) {
      tabBtn.dataset.bound = '1';
      tabBtn.addEventListener('click', () => describeSetMode('taboo'));
    }
    const mimeBtn = document.getElementById('describe-mode-mime');
    if (mimeBtn && !mimeBtn.dataset.bound) {
      mimeBtn.dataset.bound = '1';
      mimeBtn.addEventListener('click', () => describeSetMode('mime'));
    }
    const hideBtn = document.getElementById('describe-hide-btn');
    if (hideBtn && !hideBtn.dataset.bound) {
      hideBtn.dataset.bound = '1';
      hideBtn.addEventListener('click', describeToggleHide);
    }
    const guessedBtn = document.getElementById('describe-guessed-btn');
    if (guessedBtn && !guessedBtn.dataset.bound) {
      guessedBtn.dataset.bound = '1';
      guessedBtn.addEventListener('click', describeGuessed);
    }
    const skipBtn = document.getElementById('describe-skip-btn');
    if (skipBtn && !skipBtn.dataset.bound) {
      skipBtn.dataset.bound = '1';
      skipBtn.addEventListener('click', describeSkipFoul);
    }
    const giveUpBtn = document.getElementById('describe-giveup-btn');
    if (giveUpBtn && !giveUpBtn.dataset.bound) {
      giveUpBtn.dataset.bound = '1';
      giveUpBtn.addEventListener('click', describeGiveUp);
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }
})();
