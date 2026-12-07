(() => {
  "use strict";

  const DATA = window.ERROR143_DATA;
  const VOCAB = window.ERROR143_VOCAB;
  if (!DATA || !VOCAB) {
    document.body.innerHTML = "<main style='padding:3rem;font-family:sans-serif'>数据文件加载失败，请确认 data.js 与 vocab.js 和网页在同一目录。</main>";
    return;
  }

  const PAGE_SIZE = 60;
  const SAVE_KEY = "error143-dialogue-lab:saved-words";
  const sectionMap = new Map(DATA.sections.map((section) => [section.id, section]));
  const rowsBySection = new Map();
  for (const row of DATA.dialogue) {
    if (!rowsBySection.has(row.sectionId)) rowsBySection.set(row.sectionId, []);
    rowsBySection.get(row.sectionId).push(row);
  }

  const dayDefinitions = [
    ["all", "全部台词", "ALL"],
    ["day1", "第 1 天", "DAY 1"],
    ["day2", "第 2 天", "DAY 2"],
    ["day3", "第 3 天", "DAY 3"],
    ["day4", "第 4 天", "DAY 4"],
    ["day5", "第 5 天", "DAY 5"],
    ["day6", "第 6 天", "DAY 6"],
    ["day7", "第 7 天", "DAY 7"],
    ["day8", "第 8 天", "DAY 8"],
    ["ending", "结局", "END"],
    ["extra", "特别场景", "EXTRA"],
  ];

  const dayCounts = Object.fromEntries(dayDefinitions.map(([key]) => [key, 0]));
  dayCounts.all = DATA.dialogue.length;
  for (const row of DATA.dialogue) {
    if (dayCounts[row.day] !== undefined) dayCounts[row.day] += 1;
  }

  const savedWords = loadSavedWords();
  const state = {
    day: "all",
    sectionId: null,
    search: "",
    voicedOnly: false,
    levels: { cet4: true, cet6: true },
    wordFilter: null,
    page: 1,
  };

  const elements = {
    dayNav: document.querySelector("#dayNav"),
    sectionSelect: document.querySelector("#sectionSelect"),
    sectionStrip: document.querySelector("#sectionStrip"),
    search: document.querySelector("#searchInput"),
    voicedToggle: document.querySelector("#voicedToggle"),
    resetFilters: document.querySelector("#resetFilters"),
    emptyReset: document.querySelector("#emptyReset"),
    wordFilterBar: document.querySelector("#wordFilterBar"),
    wordFilterText: document.querySelector("#wordFilterText"),
    clearWordFilter: document.querySelector("#clearWordFilter"),
    resultsKicker: document.querySelector("#resultsKicker"),
    resultsTitle: document.querySelector("#resultsTitle"),
    resultsCount: document.querySelector("#resultsCount"),
    resultsHint: document.querySelector("#resultsHint"),
    dialogueList: document.querySelector("#dialogueList"),
    emptyState: document.querySelector("#emptyState"),
    loadMore: document.querySelector("#loadMore"),
    statDialogue: document.querySelector("#statDialogue"),
    statVoiced: document.querySelector("#statVoiced"),
    statVocab: document.querySelector("#statVocab"),
    statSections: document.querySelector("#statSections"),
    savedWordsButton: document.querySelector("#savedWordsButton"),
    savedWordsCount: document.querySelector("#savedWordsCount"),
    levelButtons: [...document.querySelectorAll("[data-level]")],
    audioPlayer: document.querySelector("#audioPlayer"),
    audioProgress: document.querySelector("#audioProgress"),
    playerToggle: document.querySelector("#playerToggle"),
    playerSpeaker: document.querySelector("#playerSpeaker"),
    playerLine: document.querySelector("#playerLine"),
    playerClose: document.querySelector("#playerClose"),
    speedButtons: [...document.querySelectorAll("[data-speed]")],
    drawer: document.querySelector("#vocabDrawer"),
    drawerContent: document.querySelector("#drawerContent"),
    drawerClose: document.querySelector("#drawerClose"),
    drawerScrim: document.querySelector("#drawerScrim"),
  };

  const audio = new Audio();
  audio.preload = "metadata";
  let currentAudio = null;
  let currentRate = 1;
  let searchTimer = 0;

  function loadSavedWords() {
    try {
      const parsed = JSON.parse(localStorage.getItem(SAVE_KEY) || "[]");
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set();
    }
  }

  function persistSavedWords() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify([...savedWords]));
    } catch {
      // The site still works when localStorage is unavailable.
    }
  }

  function escapeHTML(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function escapeAttr(value) {
    return escapeHTML(value).replaceAll("`", "&#096;");
  }

  function levelClass(entry) {
    if (entry.levels.includes("cet4") && entry.levels.includes("cet6")) return "level-both";
    if (entry.levels.includes("cet6")) return "level-cet6";
    return "level-cet4";
  }

  function levelLabel(entry) {
    if (entry.levels.includes("cet4") && entry.levels.includes("cet6")) return "CET-4 · CET-6";
    if (entry.levels.includes("cet6")) return "CET-6";
    return "CET-4";
  }

  function tokenizeEnglish(text) {
    const tokenPattern = /[A-Za-z]+(?:['’][A-Za-z]+)?/g;
    let html = "";
    let cursor = 0;
    for (const match of text.matchAll(tokenPattern)) {
      html += escapeHTML(text.slice(cursor, match.index));
      const token = match[0];
      const lemma = VOCAB.aliases[token.toLowerCase()];
      const entry = lemma ? VOCAB.entries[lemma] : null;
      const showLevel = entry && (state.levels.cet4 || state.levels.cet6) &&
        (entry.levels.some((level) => state.levels[level]));
      if (entry && showLevel) {
        const savedClass = savedWords.has(lemma) ? " is-saved" : "";
        const tooltip = `${levelLabel(entry)} · ${entry.trans.join("；")}`;
        html += `<button type="button" class="v-word ${levelClass(entry)}${savedClass}" data-word="${escapeAttr(lemma)}" title="${escapeAttr(tooltip)}">${escapeHTML(token)}</button>`;
      } else {
        html += escapeHTML(token);
      }
      cursor = match.index + token.length;
    }
    html += escapeHTML(text.slice(cursor));
    return html;
  }

  function rowContainsWord(row, lemma) {
    const pattern = /[A-Za-z]+(?:['’][A-Za-z]+)?/g;
    for (const match of row.english.matchAll(pattern)) {
      if (VOCAB.aliases[match[0].toLowerCase()] === lemma) return true;
    }
    return false;
  }

  function normalizeSearch(value) {
    return value.trim().toLocaleLowerCase();
  }

  function rowsForCurrentFilters() {
    const search = normalizeSearch(state.search);
    return DATA.dialogue.filter((row) => {
      if (state.day !== "all" && row.day !== state.day) return false;
      if (state.sectionId && row.sectionId !== state.sectionId) return false;
      if (state.voicedOnly && !row.audio) return false;
      if (state.wordFilter && !rowContainsWord(row, state.wordFilter)) return false;
      if (search) {
        const haystack = `${row.english}\n${row.chinese}\n${row.speaker}\n${row.speakerEn}`.toLocaleLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    });
  }

  function renderDayNav() {
    const fragment = document.createDocumentFragment();
    for (const [key, label] of dayDefinitions) {
      if (dayCounts[key] === 0 && key !== "all") continue;
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.day = key;
      button.classList.toggle("is-active", state.day === key);
      button.innerHTML = `<span>${escapeHTML(label)}</span><small>${dayCounts[key]}</small>`;
      fragment.append(button);
    }
    elements.dayNav.replaceChildren(fragment);
  }

  function availableSections() {
    return DATA.sections.filter((section) => state.day === "all" || section.day === state.day);
  }

  function renderSectionControls() {
    const sections = availableSections();
    const selectFragment = document.createDocumentFragment();
    const allOption = document.createElement("option");
    allOption.value = "";
    allOption.textContent = state.day === "all" ? "全部剧情段落" : "本日全部段落";
    selectFragment.append(allOption);
    for (const section of sections) {
      const option = document.createElement("option");
      option.value = section.id;
      option.textContent = section.title;
      selectFragment.append(option);
    }
    elements.sectionSelect.replaceChildren(selectFragment);
    elements.sectionSelect.value = state.sectionId || "";

    const stripFragment = document.createDocumentFragment();
    const allButton = document.createElement("button");
    allButton.type = "button";
    allButton.dataset.section = "";
    allButton.textContent = `全部 ${sections.reduce((sum, section) => sum + (rowsBySection.get(section.id)?.length || 0), 0)}`;
    allButton.classList.toggle("is-active", !state.sectionId);
    stripFragment.append(allButton);
    for (const section of sections) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.section = section.id;
      button.textContent = `${section.title} · ${rowsBySection.get(section.id)?.length || 0}`;
      button.classList.toggle("is-active", state.sectionId === section.id);
      stripFragment.append(button);
    }
    elements.sectionStrip.replaceChildren(stripFragment);
  }

  function cardHTML(row) {
    const section = sectionMap.get(row.sectionId);
    const isChoice = row.kind === "choice";
    const speaker = isChoice ? "CHOICE · 选项" : row.speaker;
    const speakerClass = isChoice
      ? "is-choice"
      : row.speakerEn.includes("Micah") ? "is-micah" : "";
    const location = `${section.dayLabel.toUpperCase()} / ${section.title} / L${row.line}`;
    const audioButton = row.audio
      ? `<button type="button" class="audio-button" data-audio="${escapeAttr(row.audio)}" data-row-id="${row.id}" aria-label="播放这句原声">▶ 原声</button>`
      : "";
    const levelTags = vocabularyTagsInText(row.english);
    return `
      <article class="dialogue-card${isChoice ? " is-choice" : ""}" id="line-${row.id}">
        <div class="card-topline">
          <span class="speaker-pill ${speakerClass}">${escapeHTML(speaker)}</span>
          <span class="card-location">${escapeHTML(location)}</span>
          ${levelTags}
          ${audioButton}
          <span class="card-id">#${String(row.id).padStart(4, "0")}</span>
        </div>
        <div class="card-body">
          <div class="line-language">
            <span class="language-label">ENGLISH</span>
            <p class="line-english${isChoice ? " is-choice" : ""}">${tokenizeEnglish(row.english)}</p>
          </div>
          <div class="line-language">
            <span class="language-label">简体中文</span>
            <p class="line-chinese">${escapeHTML(row.chinese)}</p>
          </div>
        </div>
      </article>`;
  }

  function vocabularyTagsInText(text) {
    const seen = new Map();
    const pattern = /[A-Za-z]+(?:['’][A-Za-z]+)?/g;
    for (const match of text.matchAll(pattern)) {
      const lemma = VOCAB.aliases[match[0].toLowerCase()];
      if (lemma && (VOCAB.entries[lemma].levels.some((level) => state.levels[level]))) {
        seen.set(lemma, VOCAB.entries[lemma]);
      }
    }
    if (!seen.size) return "";
    const labels = [...seen.values()].slice(0, 3).map((entry) => {
      const short = entry.levels.length === 2 ? "4·6" : entry.levels.includes("cet6") ? "6" : "4";
      return `<span class="level-badge ${levelClass(entry).replace("level-", "")}">${short}</span>`;
    }).join("");
    const more = seen.size > 3 ? `<span class="level-badge">+${seen.size - 3}</span>` : "";
    return `<span class="level-badges" aria-label="本句四六级词汇">${labels}${more}</span>`;
  }

  function updateHeading(rows) {
    const day = dayDefinitions.find(([key]) => key === state.day)?.[1] || "全部台词";
    const section = state.sectionId ? sectionMap.get(Number(state.sectionId)) : null;
    elements.resultsKicker.textContent = section ? section.titleEn.toUpperCase() : day.toUpperCase().replace(" ", "_");
    elements.resultsTitle.textContent = section ? section.title : day;
    const voicedCount = rows.filter((row) => row.audio).length;
    elements.resultsCount.textContent = `${rows.length} 条 · ${voicedCount} 条有配音`;
    elements.resultsHint.textContent = state.wordFilter
      ? "当前仅显示包含所选单词的台词"
      : "点击带点线的单词查看释义";
  }

  function render({ scroll = false } = {}) {
    renderDayNav();
    renderSectionControls();
    const rows = rowsForCurrentFilters();
    const pageRows = rows.slice(0, state.page * PAGE_SIZE);
    updateHeading(rows);
    elements.dialogueList.innerHTML = pageRows.map(cardHTML).join("");
    elements.emptyState.hidden = rows.length > 0;
    elements.dialogueList.hidden = rows.length === 0;
    elements.loadMore.hidden = pageRows.length >= rows.length || rows.length === 0;
    elements.loadMore.textContent = `继续加载 · 还有 ${rows.length - pageRows.length} 条`;
    elements.wordFilterBar.hidden = !state.wordFilter;
    elements.wordFilterText.textContent = state.wordFilter || "";
    elements.voicedToggle.classList.toggle("is-active", state.voicedOnly);
    elements.voicedToggle.setAttribute("aria-pressed", String(state.voicedOnly));
    elements.savedWordsCount.textContent = String(savedWords.size);
    if (scroll) {
      elements.dialogueList.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }

  function resetPage() {
    state.page = 1;
  }

  function setDay(day) {
    state.day = day;
    state.sectionId = null;
    resetPage();
    render();
  }

  function findRow(id) {
    return DATA.dialogue.find((row) => row.id === Number(id));
  }

  function playAudioButton(button) {
    const row = findRow(button.dataset.rowId);
    if (!row || !row.audio) return;
    const isSame = currentAudio === row.audio;
    if (isSame && !audio.paused) {
      audio.pause();
      return;
    }
    if (!isSame) {
      audio.src = row.audio;
      audio.currentTime = 0;
      audio.playbackRate = currentRate;
      currentAudio = row.audio;
    }
    elements.audioPlayer.hidden = false;
    elements.playerSpeaker.textContent = row.speakerEn.toUpperCase();
    elements.playerLine.textContent = row.english;
    audio.play().catch(() => {
      button.textContent = "无法播放";
    });
  }

  function syncAudioButtons() {
    document.querySelectorAll(".audio-button").forEach((button) => {
      const active = currentAudio && button.dataset.audio === currentAudio && !audio.paused;
      button.classList.toggle("is-playing", active);
      button.textContent = active ? "Ⅱ 播放中" : "▶ 原声";
    });
    elements.playerToggle.textContent = audio.paused ? "▶" : "Ⅱ";
    elements.playerToggle.setAttribute("aria-label", audio.paused ? "播放" : "暂停");
  }

  function openDrawer() {
    elements.drawer.classList.add("is-open");
    elements.drawer.setAttribute("aria-hidden", "false");
    elements.drawerScrim.hidden = false;
  }

  function closeDrawer() {
    elements.drawer.classList.remove("is-open");
    elements.drawer.setAttribute("aria-hidden", "true");
    elements.drawerScrim.hidden = true;
  }

  function openVocab(word) {
    const entry = VOCAB.entries[word];
    if (!entry) return;
    const badges = entry.levels.map((level) => {
      const label = level === "cet4" ? "CET-4 四级" : "CET-6 六级";
      return `<span class="level-badge ${level}">${label}</span>`;
    }).join("");
    const saved = savedWords.has(word);
    elements.drawerContent.innerHTML = `
      <div class="drawer-kicker">VOCABULARY ENTRY</div>
      <h2 class="vocab-word">${escapeHTML(entry.word)}</h2>
      <div class="level-badges">${badges}</div>
      <div class="phone-grid">
        <div class="phone-card"><span>US / 美音</span><strong>/${escapeHTML(entry.us || "—")}/</strong></div>
        <div class="phone-card"><span>UK / 英音</span><strong>/${escapeHTML(entry.uk || "—")}/</strong></div>
      </div>
      <div class="meaning-block">
        <h3>MEANING / 中文释义</h3>
        <div class="meaning-list">${entry.trans.map((meaning) => `<p>${escapeHTML(meaning)}</p>`).join("")}</div>
      </div>
      <div class="occurrence-note">在已收录台词的英文原文中出现约 <strong>${entry.occurrences}</strong> 次。词形匹配包含常见屈折变化，仍可能有少量不规则形式未被识别。</div>
      <div class="drawer-actions">
        <button type="button" data-filter-word="${escapeAttr(word)}">只看这个词</button>
        <button type="button" data-save-word="${escapeAttr(word)}">${saved ? "取消收藏" : "加入生词本"}</button>
      </div>`;
    openDrawer();
  }

  function openSavedWords() {
    const items = [...savedWords].sort().map((word) => {
      const entry = VOCAB.entries[word];
      return `<button type="button" class="saved-word-item" data-saved-word="${escapeAttr(word)}">
        <span>${escapeHTML(word)}</span>
        <small>${entry ? levelLabel(entry) : ""}</small>
      </button>`;
    }).join("");
    elements.drawerContent.innerHTML = `
      <div class="drawer-kicker">MY WORD LIST</div>
      <h2 class="vocab-word">生词本</h2>
      <p style="color:var(--muted);font-size:12px;line-height:1.8;margin:0">${savedWords.size ? "点击词条查看音标和释义。生词会保存在当前浏览器中。" : "还没有收藏单词。点击台词中的四六级词汇，再选择“加入生词本”。"}</p>
      <div class="saved-word-list">${items}</div>`;
    openDrawer();
  }

  function filterByWord(word) {
    state.wordFilter = word;
    state.sectionId = null;
    resetPage();
    closeDrawer();
    render({ scroll: true });
  }

  function resetAllFilters() {
    state.day = "all";
    state.sectionId = null;
    state.search = "";
    state.voicedOnly = false;
    state.wordFilter = null;
    state.page = 1;
    state.levels.cet4 = true;
    state.levels.cet6 = true;
    elements.search.value = "";
    elements.levelButtons.forEach((button) => {
      button.classList.add("is-on");
      button.setAttribute("aria-pressed", "true");
    });
    audio.pause();
    elements.audioPlayer.hidden = true;
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function initializeStats() {
    elements.statDialogue.textContent = DATA.meta.dialogue.toLocaleString("zh-CN");
    elements.statVoiced.textContent = DATA.meta.voiced.toLocaleString("zh-CN");
    elements.statVocab.textContent = DATA.meta.vocabulary.toLocaleString("zh-CN");
    elements.statSections.textContent = DATA.meta.sections.toLocaleString("zh-CN");
    elements.savedWordsCount.textContent = String(savedWords.size);
  }

  elements.dayNav.addEventListener("click", (event) => {
    const button = event.target.closest("[data-day]");
    if (button) setDay(button.dataset.day);
  });

  elements.sectionStrip.addEventListener("click", (event) => {
    const button = event.target.closest("[data-section]");
    if (!button) return;
    state.sectionId = button.dataset.section ? Number(button.dataset.section) : null;
    resetPage();
    render();
  });

  elements.sectionSelect.addEventListener("change", () => {
    state.sectionId = elements.sectionSelect.value ? Number(elements.sectionSelect.value) : null;
    resetPage();
    render();
  });

  elements.search.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      state.search = elements.search.value;
      state.sectionId = null;
      resetPage();
      render();
    }, 120);
  });

  elements.voicedToggle.addEventListener("click", () => {
    state.voicedOnly = !state.voicedOnly;
    resetPage();
    render();
  });

  elements.levelButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const level = button.dataset.level;
      state.levels[level] = !state.levels[level];
      button.classList.toggle("is-on", state.levels[level]);
      button.setAttribute("aria-pressed", String(state.levels[level]));
      render();
    });
  });

  elements.loadMore.addEventListener("click", () => {
    state.page += 1;
    render();
  });

  elements.resetFilters.addEventListener("click", resetAllFilters);
  elements.emptyReset.addEventListener("click", resetAllFilters);
  elements.clearWordFilter.addEventListener("click", () => {
    state.wordFilter = null;
    resetPage();
    render();
  });

  elements.dialogueList.addEventListener("click", (event) => {
    const wordButton = event.target.closest("[data-word]");
    if (wordButton) {
      openVocab(wordButton.dataset.word);
      return;
    }
    const audioButton = event.target.closest("[data-audio]");
    if (audioButton) playAudioButton(audioButton);
  });

  elements.playerToggle.addEventListener("click", () => {
    if (!currentAudio) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  });

  elements.playerClose.addEventListener("click", () => {
    audio.pause();
    elements.audioPlayer.hidden = true;
  });

  elements.speedButtons.forEach((button) => {
    button.addEventListener("click", () => {
      currentRate = Number(button.dataset.speed);
      audio.playbackRate = currentRate;
      elements.speedButtons.forEach((item) => item.classList.toggle("is-active", item === button));
    });
  });

  audio.addEventListener("play", syncAudioButtons);
  audio.addEventListener("pause", syncAudioButtons);
  audio.addEventListener("ended", () => {
    syncAudioButtons();
    elements.audioProgress.style.width = "0%";
  });
  audio.addEventListener("timeupdate", () => {
    const percent = audio.duration ? (audio.currentTime / audio.duration) * 100 : 0;
    elements.audioProgress.style.width = `${percent}%`;
  });

  elements.drawerClose.addEventListener("click", closeDrawer);
  elements.drawerScrim.addEventListener("click", closeDrawer);
  elements.savedWordsButton.addEventListener("click", openSavedWords);

  elements.drawerContent.addEventListener("click", (event) => {
    const filterButton = event.target.closest("[data-filter-word]");
    if (filterButton) {
      filterByWord(filterButton.dataset.filterWord);
      return;
    }
    const saveButton = event.target.closest("[data-save-word]");
    if (saveButton) {
      const word = saveButton.dataset.saveWord;
      if (savedWords.has(word)) savedWords.delete(word);
      else savedWords.add(word);
      persistSavedWords();
      openVocab(word);
      render();
      return;
    }
    const savedButton = event.target.closest("[data-saved-word]");
    if (savedButton) openVocab(savedButton.dataset.savedWord);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
      event.preventDefault();
      elements.search.focus();
    }
    if (event.key === "Escape") {
      if (elements.drawer.classList.contains("is-open")) closeDrawer();
      else if (!elements.audioPlayer.hidden) {
        audio.pause();
        elements.audioPlayer.hidden = true;
      }
    }
  });

  initializeStats();
  render();
})();
