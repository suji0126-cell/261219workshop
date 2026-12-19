(() => {
  'use strict';

  const DATA = window.APP_DATA;
  const VALUES = DATA.values;

  /**
   * 모든 상태는 메모리(변수)에만 보관합니다.
   * 이름, 서명, 진행 상황은 어디에도 저장하거나 전송하지 않습니다.
   */
  const state = {
    currentScreen: 'start',
    currentValueId: VALUES[0].id,
    collected: new Set(),
    checkedPromises: {}, // { [valueId]: Set<promiseId> }
    typedPromises: {}, // { [valueId]: { [promiseId]: string } }
    studentGrade: '',
    studentClass: '',
    studentName: '',
    hasSignature: false,
    slotTimerIds: [],
    comicTimerId: null,
    comicIndex: 0,
    comicReturnTo: 'explain',
    lastEarnedId: null,
  };

  function getValue(id) {
    return VALUES.find((v) => v.id === id) || VALUES[0];
  }

  function applyTheme(value) {
    const root = document.documentElement;
    root.style.setProperty('--active-color', value.color);
    root.style.setProperty('--active-accent', value.accent);
    root.style.setProperty('--active-text-accent', value.textAccent || value.accent);
    root.style.setProperty('--active-soft', value.soft);
  }

  function clearSlotTimers() {
    state.slotTimerIds.forEach((id) => window.clearTimeout(id));
    state.slotTimerIds = [];
  }

  function clearComicTimer() {
    if (state.comicTimerId !== null) {
      window.clearTimeout(state.comicTimerId);
      state.comicTimerId = null;
    }
  }

  function formatKoreanDate(d) {
    return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
  }

  /** 배지 내용물: 그림이 있으면 상대 경로 이미지, 없으면 회색 자리 + 이름만 표시 */
  function createBadgeInnerHtml(value, earned) {
    if (value.badgeImage) {
      return `<img src="${value.badgeImage}" alt="${value.name} 배지" />`;
    }
    return `<span class="badge-gray-text">${value.name}</span>`;
  }

  /** 교표 자리: 그림이 있으면 상대 경로 이미지, 없으면 회색 자리 + '교표' */
  function renderEmblemSlot(elId) {
    const el = document.getElementById(elId);
    if (!el) return;
    if (DATA.emblemImage) {
      el.innerHTML = `<img src="${DATA.emblemImage}" alt="${DATA.schoolName} 교표" />`;
      if (DATA.emblemIsAi && !el.nextElementSibling?.classList?.contains('ai-caption')) {
        const cap = document.createElement('p');
        cap.className = 'ai-caption';
        cap.textContent = '생성형 AI로 제작';
        el.insertAdjacentElement('afterend', cap);
      }
    } else {
      el.textContent = '교표';
    }
  }

  /** 가치별 활성 단계 목록 (만화 → 설명 → 미션 → 약속 순서, 빈 단계는 자동 건너뜀) */
  function getActiveSteps(value) {
    const steps = [];
    if (Array.isArray(value.comics) && value.comics.length > 0) steps.push('comic');
    steps.push('explain');
    if (value.mission) steps.push('mission');
    steps.push('pledge');
    return steps;
  }

  function renderStepDots(containerId, currentScreen, value) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const steps = getActiveSteps(value);
    const currentIdx = Math.max(0, steps.indexOf(currentScreen));
    el.innerHTML = '';
    steps.forEach((step, idx) => {
      const dot = document.createElement('span');
      dot.className = 'step-dot';
      if (idx < currentIdx) dot.classList.add('done');
      if (idx === currentIdx) dot.classList.add('current');
      el.appendChild(dot);
    });
  }

  function updateHeaderProgress() {
    const el = document.getElementById('header-progress');
    if (state.currentScreen === 'start') {
      el.textContent = `${DATA.schoolName} · ${DATA.pledgeTitle}`;
      return;
    }
    if (state.currentScreen === 'certificate') {
      el.textContent = `${DATA.schoolName} · 다짐서 완성`;
      return;
    }
    if (state.currentScreen === 'stickers') {
      el.textContent = `${DATA.schoolName} · 스티커 인쇄`;
      return;
    }
    if (state.currentScreen === 'comic-library') {
      el.textContent = `${DATA.schoolName} · 만화 모아보기`;
      return;
    }
    const v = getValue(state.currentValueId);
    const labelMap = {
      comic: '만화',
      explain: '설명',
      mission: '미션',
      pledge: '약속 체크',
      badge: '배지 획득',
    };
    el.textContent = `${v.order}. ${v.name} · ${labelMap[state.currentScreen] || ''}`;
  }

  /** 고정 하단 클레이 선반 (5칸) 렌더링 */
  function renderShelf() {
    const countEl = document.getElementById('shelf-count');
    const slotsEl = document.getElementById('shelf-slots');
    const certBtn = document.getElementById('btn-shelf-cert');

    const total = state.collected.size;
    countEl.textContent = `${total} / ${VALUES.length}`;
    certBtn.disabled = total < VALUES.length;

    slotsEl.innerHTML = '';
    VALUES.forEach((v) => {
      const earned = state.collected.has(v.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shelf-slot';
      if (earned) btn.classList.add('earned');
      if (state.lastEarnedId === v.id) btn.classList.add('pop');
      btn.style.setProperty('--slot-color', v.color);
      btn.setAttribute('aria-label', `${v.name} ${earned ? '배지 획득 완료' : '배지 미획득'} - 이동하기`);
      btn.innerHTML = `
        <span class="slot-well">${createBadgeInnerHtml(v, earned)}</span>
        <span class="slot-name">${v.name}</span>
      `;
      btn.addEventListener('click', () => startValueFlow(v.id));
      slotsEl.appendChild(btn);
    });
    state.lastEarnedId = null;
  }

  /** 1. 시작 화면 자판기 캡슐 렌더링 */
  function renderStartScreen() {
    document.getElementById('start-source-banner').textContent = DATA.sourceBanner;
    document.getElementById('start-school-name').textContent = DATA.schoolName;
    document.getElementById('start-hero-title').innerHTML = `${DATA.pledgeTitle}<br />약속 뽑기 자판기`;
    renderEmblemSlot('start-emblem-slot');

    const grid = document.getElementById('capsule-grid');
    grid.innerHTML = '';

    VALUES.forEach((v) => {
      const earned = state.collected.has(v.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `capsule-btn${earned ? ' collected' : ''}`;
      btn.style.setProperty('--cap-top', earned ? v.capsuleTop : '#D1D5DB');
      btn.style.setProperty('--cap-bot', earned ? v.capsuleBottom : '#F3F4F6');
      btn.innerHTML = `
        <span class="capsule-orb">
          ${createBadgeInnerHtml(v, earned)}
          ${earned ? '<span class="capsule-check" aria-hidden="true">✓</span>' : ''}
        </span>
        <span class="capsule-label">${v.name}</span>
        <span class="capsule-state">${earned ? '획득 완료' : '눌러서 시작'}</span>
      `;
      btn.addEventListener('click', () => {
        startValueFlow(v.id);
      });
      grid.appendChild(btn);
    });

    const nextMissing = VALUES.find((v) => !state.collected.has(v.id));
    const startBtn = document.getElementById('btn-start-next');
    const heroCertBtn = document.getElementById('btn-go-cert-hero');

    if (nextMissing) {
      startBtn.hidden = false;
      startBtn.textContent =
        state.collected.size === 0 ? '첫 캡슐 뽑기' : `${nextMissing.name} 캡슐 뽑기`;
      heroCertBtn.hidden = true;
    } else {
      startBtn.hidden = true;
      heroCertBtn.hidden = false;
    }
  }

  /** 2. 4컷 만화 화면 렌더링 (한 번에 한 컷, 6초 자동 전환, 건너뛰기 불가) */
  const COMIC_PANEL_MS = 6000;

  function renderComicPanel(value, index) {
    clearComicTimer();
    const comics = Array.isArray(value.comics) ? value.comics : [];
    if (comics.length === 0) {
      showScreen('explain');
      return;
    }

    state.comicIndex = index;
    const panel = comics[index];
    document.getElementById('comic-title').textContent = value.name;

    const stage = document.getElementById('comic-stage');
    const posClass = panel.bubblePos ? `pos-${panel.bubblePos}` : 'pos-top-left';
    const tailClass = panel.tailPos ? `tail-${panel.tailPos}` : 'tail-center';
    const speakerLabel = panel.speaker ? `${panel.speaker}: ` : '';
    stage.innerHTML = `
      <div class="comic-frame">
        <img src="${panel.src}" alt="${speakerLabel}${panel.text || ''}" />
        ${
          panel.text
            ? `<div class="comic-bubble ${posClass} ${tailClass}">${panel.text}</div>`
            : ''
        }
      </div>
      <p class="comic-ai-credit">그림: 생성형 AI로 제작</p>
    `;

    const progress = document.getElementById('comic-progress');
    progress.style.gridTemplateColumns = `repeat(${comics.length}, minmax(0, 1fr))`;
    progress.innerHTML = '';
    comics.forEach((_item, idx) => {
      const seg = document.createElement('span');
      seg.className = 'comic-prog-seg';
      if (idx < index) seg.classList.add('done');
      const fill = document.createElement('span');
      fill.className = 'comic-prog-fill';
      seg.appendChild(fill);
      progress.appendChild(seg);
    });

    // 다음 프레임에 진행 바 애니메이션 시작 (6초)
    const activeSeg = progress.children[index];
    if (activeSeg) {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          if (state.currentScreen === 'comic' && state.comicIndex === index) {
            activeSeg.classList.add('active');
          }
        });
      });
    }

    state.comicTimerId = window.setTimeout(() => {
      if (state.currentScreen !== 'comic' || state.currentValueId !== value.id) return;
      if (index + 1 < comics.length) {
        renderComicPanel(value, index + 1);
      } else {
        const nextScreen = state.comicReturnTo === 'comic-library' ? 'comic-library' : 'explain';
        state.comicReturnTo = 'explain';
        showScreen(nextScreen);
      }
    }, COMIC_PANEL_MS);
  }

  function renderComicScreen(value) {
    renderComicPanel(value, 0);
  }

  /** 3. 핵심 가치 설명 화면 렌더링 */
  function renderExplainScreen(value) {
    const steps = getActiveSteps(value);
    const stepNum = steps.indexOf('explain') + 1;
    document.getElementById('explain-meta').textContent = `${value.name} · ${stepNum} / ${steps.length}단계`;
    document.getElementById('explain-title').textContent = `${value.name} 알아보기`;
    renderStepDots('explain-dots', 'explain', value);

    const badgeStage = document.getElementById('explain-badge-stage');
    const earned = state.collected.has(value.id);
    badgeStage.innerHTML = `
      <div class="explain-orb">
        ${createBadgeInnerHtml(value, earned)}
      </div>
      ${value.badgeImage && value.badgeIsAi ? '<p class="ai-caption">배지 그림: 생성형 AI로 제작</p>' : ''}
      <span class="explain-orb-label">${value.order}. ${value.name}</span>
    `;

    document.getElementById('explain-quote').textContent = value.description;
    document.getElementById('explain-source').textContent = '';

    const stageList = document.getElementById('explain-stage-list');
    stageList.innerHTML = '';
    value.promises.forEach((p, idx) => {
      const li = document.createElement('li');
      li.innerHTML = `<strong>약속 ${idx + 1}.</strong> ${p.text}`;
      stageList.appendChild(li);
    });

    const hasComic = Array.isArray(value.comics) && value.comics.length > 0;
    const prevBtn = document.getElementById('btn-explain-prev');
    prevBtn.textContent = hasComic ? '만화 다시 보기' : '자판기로';
    document.getElementById('btn-explain-next').textContent = value.mission ? '미션 보기' : '약속 체크하기';
  }

  /** 4. 상황 미션 화면 렌더링 (data.js에 mission을 넣으면 자동으로 표시됩니다) */
  function renderMissionScreen(value) {
    const steps = getActiveSteps(value);
    const stepNum = steps.indexOf('mission') + 1;
    document.getElementById('mission-meta').textContent = `${value.name} · ${stepNum} / ${steps.length}단계`;
    document.getElementById('mission-title').textContent = `${value.name} 상황 미션`;
    renderStepDots('mission-dots', 'mission', value);

    document.getElementById('mission-icon-wrap').innerHTML = createBadgeInnerHtml(value, true);
    document.getElementById('mission-desc').textContent =
      (value.mission && value.mission.prompt) || '(미션 자리)';
  }

  /** 5. 약속 자판 입력 화면 렌더링 (띄어쓰기·마침표 포함 정확히 입력해야 통과) */
  function normalizeExactText(str) {
    return (str || '').normalize('NFC');
  }

  function findFirstMismatchIndex(typed, target) {
    const len = Math.min(typed.length, target.length);
    for (let i = 0; i < len; i += 1) {
      if (typed[i] !== target[i]) return i;
    }
    return typed.length > target.length ? target.length : -1;
  }

  function renderPledgeScreen(value) {
    const steps = getActiveSteps(value);
    const stepNum = steps.indexOf('pledge') + 1;
    document.getElementById('pledge-meta').textContent = `${value.name} · ${stepNum} / ${steps.length}단계`;
    document.getElementById('pledge-title').textContent = '약속하고 배지 받기';

    if (!state.typedPromises[value.id]) {
      state.typedPromises[value.id] = {};
    }
    const typedMap = state.typedPromises[value.id];
    const listEl = document.getElementById('pledge-list');
    listEl.innerHTML = '';

    const nextBtn = document.getElementById('btn-pledge-next');
    const hint = document.getElementById('pledge-hint');
    const counter = document.getElementById('pledge-counter');

    function refreshSummary() {
      const exactCount = value.promises.filter(
        (pr) => normalizeExactText(typedMap[pr.id]) === normalizeExactText(pr.text)
      ).length;
      counter.textContent = `${exactCount} / ${value.promises.length} 완료`;
      const allExact = exactCount === value.promises.length;
      nextBtn.disabled = !allExact;
      hint.textContent = allExact
        ? '모두 정확하게 입력했습니다! 반짝 슬롯에서 배지를 뽑아 보세요.'
        : '3가지 약속을 띄어쓰기와 마침표까지 그대로 입력해 주세요.';
    }

    function updateRowState(rowEl, statusEl, p, isComposing) {
      const typed = normalizeExactText(typedMap[p.id]);
      const target = normalizeExactText(p.text);
      rowEl.classList.remove('checked', 'typo');

      if (!typed) {
        statusEl.textContent = '위 문장을 그대로 입력해 주세요.';
        return;
      }

      if (typed === target) {
        rowEl.classList.add('checked');
        statusEl.textContent = '정확하게 입력했어요!';
        return;
      }

      const checkStr = isComposing ? typed.slice(0, -1) : typed;
      if (checkStr.length > 0 && !target.startsWith(checkStr)) {
        const diffIdx = findFirstMismatchIndex(checkStr, target);
        rowEl.classList.add('typo');
        statusEl.textContent =
          diffIdx >= 0
            ? `${diffIdx + 1}번째 글자나 띄어쓰기·마침표를 확인해 주세요.`
            : '오타나 띄어쓰기·마침표를 확인해 주세요.';
        return;
      }

      statusEl.textContent = '이어서 입력해 주세요.';
    }

    value.promises.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'pledge-item';

      const checkbox = document.createElement('span');
      checkbox.className = 'pledge-checkbox';
      checkbox.setAttribute('aria-hidden', 'true');
      checkbox.textContent = '✓';

      const wrap = document.createElement('div');
      wrap.className = 'pledge-text-wrap';

      const topRow = document.createElement('div');
      topRow.className = 'pledge-top-row';

      const labelEl = document.createElement('label');
      labelEl.className = 'pledge-text';
      labelEl.htmlFor = `pledge-input-${p.id}`;
      labelEl.textContent = `${idx + 1}. ${p.text}`;
      topRow.appendChild(labelEl);

      if (p.source) {
        const cite = document.createElement('span');
        cite.className = 'pledge-cite';
        cite.textContent = p.source;
        topRow.appendChild(cite);
      }

      const input = document.createElement('input');
      input.type = 'text';
      input.id = `pledge-input-${p.id}`;
      input.className = 'pledge-input';
      input.placeholder = '위 약속을 자판으로 그대로 입력하세요';
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.value = typedMap[p.id] || '';

      const status = document.createElement('p');
      status.className = 'pledge-status';

      let composing = false;
      input.addEventListener('compositionstart', () => {
        composing = true;
      });
      input.addEventListener('compositionend', () => {
        composing = false;
        typedMap[p.id] = input.value;
        updateRowState(row, status, p, false);
        refreshSummary();
      });
      input.addEventListener('input', (ev) => {
        typedMap[p.id] = input.value;
        const isComp = Boolean(ev.isComposing || composing);
        updateRowState(row, status, p, isComp);
        refreshSummary();
      });
      input.addEventListener('paste', (ev) => ev.preventDefault());
      input.addEventListener('drop', (ev) => ev.preventDefault());

      updateRowState(row, status, p, false);

      wrap.appendChild(topRow);
      wrap.appendChild(input);
      wrap.appendChild(status);
      row.appendChild(checkbox);
      row.appendChild(wrap);
      listEl.appendChild(row);
    });

    document.getElementById('btn-pledge-prev').textContent = value.mission ? '미션 다시 보기' : '설명 다시 보기';
    refreshSummary();
  }

  /** 6. 배지 획득 화면: 반짝 슬롯 연출 */
  function playBadgeSlotAnimation(value) {
    clearSlotTimers();

    const bulbs = Array.from(document.querySelectorAll('#slot-lights .slot-bulb'));
    const slotWindow = document.getElementById('slot-window');
    const revealIcon = document.getElementById('reveal-badge-icon');
    const revealAiCaption = document.getElementById('reveal-ai-caption');
    const kicker = document.getElementById('reveal-kicker');
    const title = document.getElementById('reveal-title');
    const sub = document.getElementById('reveal-sub');
    const actions = document.getElementById('badge-actions');
    const continueBtn = document.getElementById('btn-badge-continue');

    const bulbColors = VALUES.map((v) => v.color);
    bulbs.forEach((b, idx) => {
      b.classList.remove('lit');
      b.style.setProperty('--bulb-color', bulbColors[idx]);
    });

    slotWindow.classList.remove('revealed');
    slotWindow.classList.add('spinning');
    actions.classList.remove('ready');
    revealIcon.innerHTML = createBadgeInnerHtml(value, true);
    if (revealAiCaption) {
      revealAiCaption.hidden = !(value.badgeImage && value.badgeIsAi);
    }
    kicker.textContent = '반짝 슬롯 돌아가는 중...';
    title.textContent = `${value.name} 캡슐이 내려와요!`;
    sub.textContent = '잠시만 기다려 주세요.';

    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const totalSteps = prefersReduced ? 1 : 9;
    const stepMs = prefersReduced ? 10 : 120;

    for (let s = 0; s < totalSteps; s += 1) {
      const tid = window.setTimeout(() => {
        bulbs.forEach((b) => b.classList.remove('lit'));
        bulbs[s % bulbs.length].classList.add('lit');
      }, s * stepMs);
      state.slotTimerIds.push(tid);
    }

    const doneId = window.setTimeout(() => {
      bulbs.forEach((b) => b.classList.add('lit'));
      slotWindow.classList.remove('spinning');
      slotWindow.classList.add('revealed');

      const alreadyHad = state.collected.has(value.id);
      if (!alreadyHad) {
        state.collected.add(value.id);
        state.lastEarnedId = value.id;
        renderShelf();
      }

      const remaining = VALUES.find((v) => !state.collected.has(v.id));
      kicker.textContent = `${value.order}번째 캡슐 배지 획득!`;
      title.textContent = `${value.name} 배지를 얻었어요!`;
      sub.textContent = remaining
        ? `하단 선반에 저장되었어요. 남은 배지 ${VALUES.length - state.collected.size}개!`
        : '배지 5개를 모두 모았어요! 이제 다짐서를 완성해 보세요.';

      continueBtn.textContent = remaining ? `${remaining.name} 도전하기` : '다짐서 만들기';
      actions.classList.add('ready');
    }, totalSteps * stepMs + (prefersReduced ? 20 : 160));

    state.slotTimerIds.push(doneId);
  }

  /** 7. 다짐서 화면 렌더링 (영수증 + 포토카드) */
  function renderCertificateScreen() {
    document.getElementById('receipt-statement').textContent = `"${DATA.pledgeStatement}"`;
    document.getElementById('receipt-source-foot').textContent = `출처 · ${DATA.sourceShort}`;

    const groupsEl = document.getElementById('receipt-groups');
    groupsEl.innerHTML = '';

    VALUES.forEach((v) => {
      const group = document.createElement('div');
      group.className = 'receipt-group';
      group.style.setProperty('--rg-soft', v.soft);
      group.style.setProperty('--rg-accent', v.textAccent || v.accent);

      const itemsHtml = v.promises
        .map((p, idx) => `<li>${idx + 1}. ${p.text}</li>`)
        .join('');

      group.innerHTML = `
        <div class="rg-head">
          <span class="rg-name">${v.order}. ${v.name}</span>
        </div>
        <ul class="rg-list">${itemsHtml}</ul>
      `;
      groupsEl.appendChild(group);
    });

    document.getElementById('pc-school-name').textContent = DATA.schoolName;
    document.getElementById('pc-title').textContent = DATA.pledgeTitle;
    document.getElementById('pc-date').textContent = formatKoreanDate(new Date());
    renderEmblemSlot('pc-emblem-slot');

    const badgesEl = document.getElementById('pc-badges');
    badgesEl.innerHTML = '';
    VALUES.forEach((v) => {
      const earned = state.collected.has(v.id);
      const item = document.createElement('div');
      item.className = 'pc-badge-item';
      item.innerHTML = `
        <div class="pc-badge-orb" style="${earned ? '' : 'filter: grayscale(100%); opacity: 0.65;'}">
          ${createBadgeInnerHtml(v, earned)}
        </div>
        <span class="pc-badge-name">${v.name}</span>
      `;
      badgesEl.appendChild(item);
    });

    const gradeInput = document.getElementById('input-student-grade');
    const classInput = document.getElementById('input-student-class');
    const nameInput = document.getElementById('input-student-name');
    gradeInput.value = state.studentGrade;
    classInput.value = state.studentClass;
    nameInput.value = state.studentName;
    document.getElementById('download-feedback').textContent = '';

    // 화면 표시 직후 서명 캔버스 해상도 맞춤
    window.requestAnimationFrame(() => resizeSignatureCanvas());
  }

  /** 화면 전환 컨트롤러 */
  function showScreen(screenName) {
    clearSlotTimers();
    clearComicTimer();
    state.currentScreen = screenName;
    document.body.dataset.screen = screenName;

    document.querySelectorAll('.screen').forEach((sec) => {
      sec.classList.toggle('active', sec.dataset.screen === screenName);
    });

    const activeVal = getValue(state.currentValueId);
    if (screenName !== 'start' && screenName !== 'certificate') {
      applyTheme(activeVal);
    } else {
      applyTheme(VALUES[0]);
    }

    if (screenName === 'start') renderStartScreen();
    if (screenName === 'comic') renderComicScreen(activeVal);
    if (screenName === 'explain') renderExplainScreen(activeVal);
    if (screenName === 'mission') renderMissionScreen(activeVal);
    if (screenName === 'pledge') renderPledgeScreen(activeVal);
    if (screenName === 'badge') playBadgeSlotAnimation(activeVal);
    if (screenName === 'certificate') renderCertificateScreen();
    if (screenName === 'stickers') renderStickersScreen();
    if (screenName === 'comic-library') renderComicLibraryScreen();

    renderShelf();
    updateHeaderProgress();
  }

  function startValueFlow(valueId) {
    state.comicReturnTo = 'explain';
    state.currentValueId = valueId;
    const value = getValue(valueId);
    const steps = getActiveSteps(value);
    showScreen(steps[0]);
  }

  function openComicFromLibrary(valueId) {
    state.comicReturnTo = 'comic-library';
    state.currentValueId = valueId;
    showScreen('comic');
  }

  /** 만화 모아보기 화면 렌더링 (학생 진행/배지에는 영향 없음) */
  function renderComicLibraryScreen() {
    const grid = document.getElementById('comic-lib-grid');
    if (!grid) return;
    grid.innerHTML = '';

    VALUES.forEach((v) => {
      if (!Array.isArray(v.comics) || v.comics.length === 0) return;
      const thumbSrc = v.comics[0].src;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'comic-lib-card';
      btn.style.setProperty('--lib-color', v.color);
      btn.style.setProperty('--lib-soft', v.soft);
      btn.style.setProperty('--lib-text-accent', v.textAccent || v.accent);
      btn.setAttribute('aria-label', `${v.name} 4컷 만화 보기`);
      btn.innerHTML = `
        <span class="comic-lib-thumb">
          <img src="${thumbSrc}" alt="${v.name} 만화 대표 그림" />
        </span>
        <span class="comic-lib-label">${v.name}</span>
      `;
      btn.addEventListener('click', () => openComicFromLibrary(v.id));
      grid.appendChild(btn);
    });
  }

  function resetAll() {
    clearSlotTimers();
    clearComicTimer();
    state.currentValueId = VALUES[0].id;
    state.collected.clear();
    state.checkedPromises = {};
    state.typedPromises = {};
    state.studentGrade = '';
    state.studentClass = '';
    state.studentName = '';
    state.hasSignature = false;
    state.lastEarnedId = null;
    clearSignatureCanvas();
    showScreen('start');
  }

  /* =====================================================
     서명 캔버스 (마우스 · 터치 · 펜 지원, 외부 전송 없음)
  ===================================================== */
  const sigCanvas = document.getElementById('sig-canvas');
  const sigCtx = sigCanvas.getContext('2d');
  const sigPlaceholder = document.getElementById('sig-placeholder');
  let isDrawing = false;
  let lastPoint = null;

  function resizeSignatureCanvas() {
    const rect = sigCanvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    const snapshot = state.hasSignature ? sigCanvas.toDataURL('image/png') : null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    sigCanvas.width = Math.round(rect.width * dpr);
    sigCanvas.height = Math.round(rect.height * dpr);
    sigCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sigCtx.lineCap = 'round';
    sigCtx.lineJoin = 'round';
    sigCtx.lineWidth = 3.2;
    sigCtx.strokeStyle = '#3B3340';

    if (snapshot) {
      const img = new Image();
      img.onload = () => {
        sigCtx.drawImage(img, 0, 0, rect.width, rect.height);
      };
      img.src = snapshot;
    }
  }

  function getCanvasPos(ev) {
    const rect = sigCanvas.getBoundingClientRect();
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top,
    };
  }

  function clearSignatureCanvas() {
    const rect = sigCanvas.getBoundingClientRect();
    sigCtx.clearRect(0, 0, rect.width || sigCanvas.width, rect.height || sigCanvas.height);
    state.hasSignature = false;
    sigPlaceholder.classList.remove('hidden');
  }

  sigCanvas.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    sigCanvas.setPointerCapture(ev.pointerId);
    isDrawing = true;
    lastPoint = getCanvasPos(ev);
    sigPlaceholder.classList.add('hidden');
    state.hasSignature = true;

    sigCtx.beginPath();
    sigCtx.arc(lastPoint.x, lastPoint.y, 1.5, 0, Math.PI * 2);
    sigCtx.fillStyle = '#3B3340';
    sigCtx.fill();
  });

  sigCanvas.addEventListener('pointermove', (ev) => {
    if (!isDrawing || !lastPoint) return;
    ev.preventDefault();
    const pos = getCanvasPos(ev);
    sigCtx.beginPath();
    sigCtx.moveTo(lastPoint.x, lastPoint.y);
    sigCtx.lineTo(pos.x, pos.y);
    sigCtx.stroke();
    lastPoint = pos;
  });

  function stopDrawing(ev) {
    if (!isDrawing) return;
    isDrawing = false;
    lastPoint = null;
    if (ev && sigCanvas.hasPointerCapture && sigCanvas.hasPointerCapture(ev.pointerId)) {
      sigCanvas.releasePointerCapture(ev.pointerId);
    }
  }

  sigCanvas.addEventListener('pointerup', stopDrawing);
  sigCanvas.addEventListener('pointercancel', stopDrawing);
  window.addEventListener('resize', () => {
    if (state.currentScreen === 'certificate') {
      resizeSignatureCanvas();
    }
  });

  /* =====================================================
     다짐서 16:9 고해상도 PNG (1920 x 1080) 직접 렌더링
  ===================================================== */
  function roundRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxWidth) {
    const words = text.split(' ');
    const lines = [];
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function drawBadgeEmblemCanvas(ctx, iconType, accent, cx, cy, r) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = accent;
    ctx.fillStyle = '#FFFDFB';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const s = r / 32;
    if (iconType === 'compass') {
      ctx.lineWidth = 4.2 * s;
      ctx.beginPath();
      ctx.arc(0, 0, 21 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(0, -14 * s);
      ctx.lineTo(7 * s, 2 * s);
      ctx.lineTo(0, -1 * s);
      ctx.lineTo(-7 * s, 2 * s);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FFE58F';
      ctx.beginPath();
      ctx.moveTo(0, 14 * s);
      ctx.lineTo(7 * s, -2 * s);
      ctx.lineTo(0, 1 * s);
      ctx.lineTo(-7 * s, -2 * s);
      ctx.closePath();
      ctx.fill();
    } else if (iconType === 'target') {
      ctx.lineWidth = 4.2 * s;
      ctx.beginPath();
      ctx.arc(0, 0, 20 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFE58F';
      ctx.lineWidth = 3.5 * s;
      ctx.beginPath();
      ctx.arc(0, 0, 11 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(0, 0, 4.5 * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (iconType === 'heart') {
      ctx.lineWidth = 4.2 * s;
      ctx.beginPath();
      ctx.moveTo(0, 18 * s);
      ctx.bezierCurveTo(-24 * s, 2 * s, -20 * s, -18 * s, -8 * s, -18 * s);
      ctx.bezierCurveTo(-2 * s, -18 * s, 0, -12 * s, 0, -12 * s);
      ctx.bezierCurveTo(0, -12 * s, 2 * s, -18 * s, 8 * s, -18 * s);
      ctx.bezierCurveTo(20 * s, -18 * s, 24 * s, 2 * s, 0, 18 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(-6.5 * s, -4 * s, 2.8 * s, 0, Math.PI * 2);
      ctx.arc(6.5 * s, -4 * s, 2.8 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3.2 * s;
      ctx.beginPath();
      ctx.arc(0, 1.5 * s, 6 * s, 0.2 * Math.PI, 0.8 * Math.PI);
      ctx.stroke();
    } else if (iconType === 'shield') {
      ctx.lineWidth = 4.2 * s;
      ctx.beginPath();
      ctx.moveTo(0, -21 * s);
      ctx.lineTo(17 * s, -14 * s);
      ctx.lineTo(17 * s, -1 * s);
      ctx.quadraticCurveTo(17 * s, 13 * s, 0, 21 * s);
      ctx.quadraticCurveTo(-17 * s, 13 * s, -17 * s, -1 * s);
      ctx.lineTo(-17 * s, -14 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.lineWidth = 4.5 * s;
      ctx.beginPath();
      ctx.moveTo(-8 * s, 0);
      ctx.lineTo(-2 * s, 6.5 * s);
      ctx.lineTo(9 * s, -6 * s);
      ctx.stroke();
    } else {
      ctx.lineWidth = 4.2 * s;
      ctx.beginPath();
      ctx.moveTo(-21 * s, 0);
      ctx.quadraticCurveTo(0, -20 * s, 21 * s, 0);
      ctx.quadraticCurveTo(0, 20 * s, -21 * s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#C8B6FF';
      ctx.lineWidth = 3.4 * s;
      ctx.beginPath();
      ctx.arc(0, 0, 8.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(3 * s, -3 * s, 2.8 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function loadImage(src) {
    return new Promise((resolve) => {
      if (!src) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  async function downloadCertificatePng() {
    const feedback = document.getElementById('download-feedback');
    const gradeInput = document.getElementById('input-student-grade');
    const classInput = document.getElementById('input-student-class');
    const nameInput = document.getElementById('input-student-name');
    state.studentGrade = gradeInput.value.trim();
    state.studentClass = classInput.value.trim();
    state.studentName = nameInput.value.trim();

    if (!state.studentGrade || !state.studentClass || !state.studentName) {
      feedback.style.color = '#D95D7A';
      feedback.textContent = '학년, 반, 이름을 모두 입력한 뒤 PNG로 내려받아 주세요.';
      if (!state.studentGrade) gradeInput.focus();
      else if (!state.studentClass) classInput.focus();
      else nameInput.focus();
      return;
    }

    if (document.fonts && document.fonts.ready) {
      try {
        await document.fonts.ready;
      } catch (_err) {
        // 폰트 대기 실패 시 기본 폰트로 계속 진행
      }
    }

    const [emblemImg, ...badgeImgs] = await Promise.all([
      loadImage(DATA.emblemImage),
      ...VALUES.map((v) => loadImage(v.badgeImage)),
    ]);

    const W = 1920;
    const H = 1080;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // 배경 크림 화이트 + 부드러운 파스텔 글로우
    ctx.fillStyle = '#FFF7F2';
    ctx.fillRect(0, 0, W, H);

    const glows = [
      { x: 180, y: 150, r: 340, color: 'rgba(255, 174, 192, 0.28)' },
      { x: 1740, y: 920, r: 360, color: 'rgba(152, 226, 208, 0.28)' },
      { x: 1620, y: 160, r: 280, color: 'rgba(255, 229, 143, 0.26)' },
      { x: 240, y: 960, r: 280, color: 'rgba(200, 182, 255, 0.24)' },
    ];
    glows.forEach((g) => {
      const grad = ctx.createRadialGradient(g.x, g.y, 10, g.x, g.y, g.r);
      grad.addColorStop(0, g.color);
      grad.addColorStop(1, 'rgba(255, 247, 242, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    });

    // 왼쪽 약속 영수증 카드
    const rx = 56;
    const ry = 54;
    const rw = 1066;
    const rh = 972;

    ctx.save();
    ctx.shadowColor = 'rgba(99, 72, 88, 0.16)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = '#FFFEFC';
    roundRectPath(ctx, rx, ry, rw, rh, 38);
    ctx.fill();
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#D95D7A';
    ctx.font = '700 22px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText('AI·에듀테크 활용 약속 영수증', rx + rw / 2, ry + 54);

    ctx.fillStyle = '#3B3340';
    ctx.font = '400 44px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText('나의 15가지 약속', rx + rw / 2, ry + 108);

    ctx.fillStyle = '#6E6277';
    ctx.font = '600 20px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    const stmtLines = wrapLines(ctx, `"${DATA.pledgeStatement}"`, rw - 92);
    stmtLines.forEach((line, idx) => {
      ctx.fillText(line, rx + rw / 2, ry + 146 + idx * 28);
    });

    // 점선 구분선
    const divY = ry + 146 + stmtLines.length * 28 + 10;
    ctx.save();
    ctx.strokeStyle = '#E7D8E0';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(rx + 40, divY);
    ctx.lineTo(rx + rw - 40, divY);
    ctx.stroke();
    ctx.restore();

    // 5대 핵심 가치 × 3가지 약속 = 15개 전체
    const listTop = divY + 20;
    const listBottom = ry + rh - 54;
    const groupGap = 14;
    const groupH = (listBottom - listTop - groupGap * 4) / 5;

    ctx.textAlign = 'left';
    VALUES.forEach((v, idx) => {
      const gy = listTop + idx * (groupH + groupGap);
      ctx.fillStyle = v.soft;
      roundRectPath(ctx, rx + 34, gy, rw - 68, groupH, 20);
      ctx.fill();

      ctx.fillStyle = v.textAccent || v.accent;
      ctx.font = '400 23px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
      ctx.fillText(`${v.order}. ${v.name}`, rx + 56, gy + 29);

      ctx.fillStyle = '#3B3340';
      const innerMaxW = rw - 112;
      const baseFont = '600 16.5px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
      const wrapFont = '600 14.5px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
      const rowStart = gy + 54;
      const lineStep = (groupH - 42) / 3;

      v.promises.forEach((p, pIdx) => {
        const pyRow = rowStart + pIdx * lineStep;
        const lineText = `${pIdx + 1}. ${p.text}`;
        ctx.font = baseFont;
        const wrapped = wrapLines(ctx, lineText, innerMaxW);
        if (wrapped.length === 1) {
          ctx.fillText(wrapped[0], rx + 56, pyRow);
        } else {
          ctx.font = wrapFont;
          const wrappedSmall = wrapLines(ctx, lineText, innerMaxW);
          if (wrappedSmall.length === 1) {
            ctx.fillText(wrappedSmall[0], rx + 56, pyRow);
          } else {
            ctx.fillText(wrappedSmall[0], rx + 56, pyRow - 6);
            ctx.fillText(wrappedSmall.slice(1).join(' '), rx + 68, pyRow + 11);
          }
        }
      });
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = '#8C7F96';
    ctx.font = '600 17px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText(`출처 · ${DATA.sourceShort}`, rx + rw / 2, ry + rh - 22);

    // 오른쪽 기념 포토카드
    const px = 1156;
    const py = 54;
    const pw = 708;
    const ph = 972;

    ctx.save();
    ctx.shadowColor = 'rgba(99, 72, 88, 0.16)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    const pcGrad = ctx.createLinearGradient(px, py, px, py + ph);
    pcGrad.addColorStop(0, '#FFF6F8');
    pcGrad.addColorStop(0.45, '#FFFDFB');
    pcGrad.addColorStop(1, '#F2FCF9');
    ctx.fillStyle = pcGrad;
    roundRectPath(ctx, px, py, pw, ph, 42);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 8;
    roundRectPath(ctx, px + 4, py + 4, pw - 8, ph - 8, 38);
    ctx.stroke();

    // 교표 + 학교명
    const embX = px + pw / 2 - 78;
    const embY = py + 72;
    const embR = 26;
    if (emblemImg) {
      ctx.save();
      ctx.shadowColor = 'rgba(99, 72, 88, 0.22)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(embX, embY, embR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(embX, embY, embR - 1, 0, Math.PI * 2);
      ctx.clip();
      const scale = Math.max((embR * 2) / emblemImg.width, (embR * 2) / emblemImg.height);
      const dw = emblemImg.width * scale;
      const dh = emblemImg.height * scale;
      ctx.drawImage(emblemImg, embX - dw / 2, embY - dh / 2, dw, dh);
      ctx.restore();
    } else {
      ctx.fillStyle = '#E5E7EB';
      ctx.beginPath();
      ctx.arc(embX, embY, embR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5B6069';
      ctx.font = '400 15px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('교표', embX, embY + 5);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#2D947E';
    ctx.font = '700 24px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText(DATA.schoolName, px + pw / 2 - 42, py + 80);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#3B3340';
    ctx.font = '400 44px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText(DATA.pledgeTitle, px + pw / 2, py + 142);

    ctx.fillStyle = '#6E6277';
    ctx.font = '700 24px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText(formatKoreanDate(new Date()), px + pw / 2, py + 190);

    // 모은 배지 5개 박스 (실제 배지 스티커 이미지)
    const bx = px + 44;
    const by = py + 232;
    const bw = pw - 88;
    const bh = 186;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    roundRectPath(ctx, bx, by, bw, bh, 28);
    ctx.fill();

    VALUES.forEach((v, idx) => {
      const colW = bw / 5;
      const cx = bx + colW * idx + colW / 2;
      const cy = by + 76;
      const earned = state.collected.has(v.id);
      const bImg = badgeImgs[idx];

      if (bImg) {
        const maxW = 92;
        const maxH = 108;
        const ratio = Math.min(maxW / bImg.width, maxH / bImg.height);
        const dw = bImg.width * ratio;
        const dh = bImg.height * ratio;
        ctx.save();
        ctx.shadowColor = 'rgba(72, 52, 66, 0.22)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;
        if (!earned) {
          ctx.filter = 'grayscale(100%)';
          ctx.globalAlpha = 0.65;
        }
        ctx.drawImage(bImg, cx - dw / 2, cy - dh / 2, dw, dh);
        ctx.restore();
      } else {
        const orbGrad = ctx.createLinearGradient(cx, cy - 42, cx, cy + 42);
        if (earned) {
          orbGrad.addColorStop(0, v.color);
          orbGrad.addColorStop(1, '#FFFFFF');
        } else {
          orbGrad.addColorStop(0, '#D1D5DB');
          orbGrad.addColorStop(1, '#F3F4F6');
        }
        ctx.save();
        ctx.shadowColor = 'rgba(99, 72, 88, 0.2)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 6;
        ctx.fillStyle = orbGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, 44, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = earned ? '#3B3340' : '#6B7280';
        ctx.font = '400 18px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(v.name, cx, cy + 7);
      }

      ctx.fillStyle = earned ? '#3B3340' : '#6E6277';
      ctx.font = '400 19px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(v.name, cx, by + 158);
    });

    if (VALUES.some((v) => v.badgeImage && v.badgeIsAi)) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#8F939A';
      ctx.font = '500 15px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
      ctx.fillText('배지 그림: 생성형 AI로 제작', bx + bw / 2, by + bh + 22);
    }

    // 이름 칸
    const fx = px + 52;
    const fw = pw - 104;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#3B3340';
    ctx.font = '400 26px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText('다짐한 사람', fx, py + 492);

    ctx.fillStyle = '#FFFFFF';
    roundRectPath(ctx, fx, py + 510, fw, 78, 22);
    ctx.fill();

    ctx.fillStyle = '#3B3340';
    ctx.font = '700 30px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText(
      `${state.studentGrade}학년 ${state.studentClass}반 ${state.studentName}`,
      fx + 26,
      py + 559
    );

    // 서명 칸
    ctx.fillStyle = '#3B3340';
    ctx.font = '400 26px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText('서명', fx, py + 644);

    ctx.fillStyle = '#FFFFFF';
    roundRectPath(ctx, fx, py + 662, fw, 198, 26);
    ctx.fill();

    if (state.hasSignature) {
      ctx.drawImage(sigCanvas, fx + 18, py + 676, fw - 36, 170);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#8C7F96';
    ctx.font = '600 20px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText(`${DATA.schoolName} · ${DATA.pledgeTitle}`, px + pw / 2, py + ph - 48);

    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `AI에듀테크_활용약속_다짐서.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    feedback.style.color = '#2D947E';
    feedback.textContent = '다짐서 PNG 파일을 내려받았습니다!';
  }

  /* =====================================================
     인쇄용 스티커 2종 (화면 미리보기 = PNG 저장 = A4 인쇄 동일 렌더링)
  ===================================================== */
  let stickerAssetsPromise = null;

  function ensureStickerAssets() {
    if (!stickerAssetsPromise) {
      stickerAssetsPromise = (async () => {
        if (document.fonts && document.fonts.ready) {
          try {
            await document.fonts.ready;
          } catch (_err) {
            // 폰트 대기 실패 시 기본 폰트로 계속 진행
          }
        }
        const [emblemImg, ...badgeImgs] = await Promise.all([
          loadImage(DATA.emblemImage),
          ...VALUES.map((v) => loadImage(v.badgeImage)),
        ]);
        return { emblemImg, badgeImgs };
      })();
    }
    return stickerAssetsPromise;
  }

  function drawNametagCanvas(canvas, assets) {
    const W = 1600;
    const H = 520;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const { emblemImg, badgeImgs } = assets;

    // 바깥 흰 바탕
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);

    // 스티커 본체 카드
    const sx = 16;
    const sy = 16;
    const sw = W - 32;
    const sh = H - 32;
    ctx.save();
    ctx.fillStyle = '#FFFDFB';
    roundRectPath(ctx, sx, sy, sw, sh, 34);
    ctx.fill();
    ctx.clip();

    // 위 줄 연한 파스텔 띠
    ctx.fillStyle = '#FFF5F0';
    ctx.fillRect(sx, sy, sw, 152);

    // 위 줄: 교표 + 학교명 + 약속 이름 + 손으로 쓸 빈칸
    const rowY = 92;
    const embX = 94;
    const embR = 36;
    if (emblemImg) {
      ctx.save();
      ctx.shadowColor = 'rgba(99, 72, 88, 0.2)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(embX, rowY, embR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(embX, rowY, embR - 1, 0, Math.PI * 2);
      ctx.clip();
      const sc = Math.max((embR * 2) / emblemImg.width, (embR * 2) / emblemImg.height);
      ctx.drawImage(
        emblemImg,
        embX - (emblemImg.width * sc) / 2,
        rowY - (emblemImg.height * sc) / 2,
        emblemImg.width * sc,
        emblemImg.height * sc
      );
      ctx.restore();
    } else {
      ctx.fillStyle = '#E5E7EB';
      ctx.beginPath();
      ctx.arc(embX, rowY, embR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5B6069';
      ctx.font = '400 20px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('교표', embX, rowY + 1);
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let curX = 148;

    ctx.fillStyle = '#D9436A';
    ctx.font = '400 34px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText(DATA.schoolName, curX, rowY + 1);
    curX += ctx.measureText(DATA.schoolName).width + 12;

    ctx.fillStyle = '#C9B7C2';
    ctx.font = '700 28px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText('·', curX, rowY);
    curX += ctx.measureText('·').width + 12;

    ctx.fillStyle = '#3B3340';
    ctx.font = '400 32px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText(DATA.pledgeTitle, curX, rowY + 1);

    // 손으로 쓸 빈칸 박스 (__학년 __반 __번 이름______)
    const boxX = 762;
    const boxW = 790;
    const boxH = 80;
    const boxY = rowY - boxH / 2;
    ctx.fillStyle = '#FFFFFF';
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 20);
    ctx.fill();
    ctx.strokeStyle = '#E4D4DD';
    ctx.lineWidth = 3;
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 20);
    ctx.stroke();

    const blanks = [
      { lineW: 66, label: '학년', gap: 18 },
      { lineW: 66, label: '반', gap: 18 },
      { lineW: 66, label: '번', gap: 28 },
    ];
    ctx.font = '400 28px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillStyle = '#3B3340';
    ctx.strokeStyle = '#8C7F96';
    ctx.lineWidth = 2.6;
    const nameLabel = '이름';
    const nameLineW = 248;
    const totalBlankW =
      blanks.reduce((acc, b) => acc + b.lineW + 8 + ctx.measureText(b.label).width + b.gap, 0) +
      ctx.measureText(nameLabel).width +
      10 +
      nameLineW;
    let bx = boxX + (boxW - totalBlankW) / 2;
    const lineY = rowY + 16;

    blanks.forEach((b) => {
      ctx.beginPath();
      ctx.moveTo(bx, lineY);
      ctx.lineTo(bx + b.lineW, lineY);
      ctx.stroke();
      bx += b.lineW + 8;
      ctx.fillText(b.label, bx, rowY + 2);
      bx += ctx.measureText(b.label).width + b.gap;
    });

    ctx.fillText(nameLabel, bx, rowY + 2);
    bx += ctx.measureText(nameLabel).width + 10;
    ctx.beginPath();
    ctx.moveTo(bx, lineY);
    ctx.lineTo(bx + nameLineW, lineY);
    ctx.stroke();

    // 위/아래 점선 구분선
    ctx.save();
    ctx.strokeStyle = '#E6D6DF';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(sx + 32, 168);
    ctx.lineTo(sx + sw - 32, 168);
    ctx.stroke();
    ctx.restore();

    // 아래 줄: 배지 5개 + 가치 이름
    const areaX = 68;
    const areaW = W - 136;
    const colW = areaW / VALUES.length;
    const badgeCy = 290;

    VALUES.forEach((v, idx) => {
      const cx = areaX + colW * idx + colW / 2;
      const bImg = badgeImgs[idx];
      if (bImg) {
        const maxW = 196;
        const maxH = 216;
        const ratio = Math.min(maxW / bImg.width, maxH / bImg.height);
        const dw = bImg.width * ratio;
        const dh = bImg.height * ratio;
        ctx.save();
        ctx.shadowColor = 'rgba(72, 52, 66, 0.2)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;
        ctx.drawImage(bImg, cx - dw / 2, badgeCy - dh / 2, dw, dh);
        ctx.restore();
      } else {
        ctx.fillStyle = '#E5E7EB';
        ctx.beginPath();
        ctx.arc(cx, badgeCy, 64, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = v.textAccent || v.accent;
      ctx.font = '400 34px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
      ctx.fillText(v.name, cx, 434);
    });

    // 배지 AI 제작 표시
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8F939A';
    ctx.font = '500 18px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText('배지 그림: 생성형 AI로 제작', W / 2, 476);

    ctx.restore();

    // 스티커 바깥 테두리
    ctx.strokeStyle = '#DFCED8';
    ctx.lineWidth = 4;
    roundRectPath(ctx, sx, sy, sw, sh, 34);
    ctx.stroke();
  }

  function drawPracticeSheetCanvas(canvas, assets) {
    const W = 1654;
    const H = 2339;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const { badgeImgs } = assets;

    // 흰 칼선이 선명하게 보이도록 그림자 없는 연한 회색 단색 바탕
    ctx.fillStyle = '#E5E9EE';
    ctx.fillRect(0, 0, W, H);

    const cols = VALUES.length;
    const rows = 6;
    const padX = 58;
    const padTop = 76;
    const gapX = 24;
    const gapY = 24;
    const colW = (W - padX * 2 - gapX * (cols - 1)) / cols;
    const cellH = 330;

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const bImg = badgeImgs[c];
        const cx = padX + c * (colW + gapX) + colW / 2;
        const cy = padTop + r * (cellH + gapY) + cellH / 2;

        if (bImg) {
          const maxW = colW - 4;
          const maxH = cellH - 4;
          const ratio = Math.min(maxW / bImg.width, maxH / bImg.height);
          const dw = bImg.width * ratio;
          const dh = bImg.height * ratio;
          ctx.drawImage(bImg, cx - dw / 2, cy - dh / 2, dw, dh);
        } else {
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(cx, cy, 110, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 시트 맨 아래 작은 회색 글씨
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#6D737C';
    ctx.font = '500 28px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText('배지 그림: 생성형 AI로 제작', W / 2, H - 72);
  }

  async function renderStickersScreen() {
    const feedback = document.getElementById('stickers-feedback');
    const nametagCanvas = document.getElementById('canvas-nametag');
    const practiceCanvas = document.getElementById('canvas-practice');
    if (!nametagCanvas || !practiceCanvas) return;

    feedback.style.color = '#6E6277';
    feedback.textContent = '스티커 미리보기를 준비하고 있어요...';

    const assets = await ensureStickerAssets();
    drawNametagCanvas(nametagCanvas, assets);
    drawPracticeSheetCanvas(practiceCanvas, assets);

    feedback.style.color = '#6E6277';
    feedback.textContent = '인쇄하면 1쪽 이름표 4장, 2쪽 실천 점검용 스티커 1장으로 출력됩니다.';
  }

  async function printStickers() {
    const feedback = document.getElementById('stickers-feedback');
    const nametagCanvas = document.getElementById('canvas-nametag');
    const practiceCanvas = document.getElementById('canvas-practice');
    const printArea = document.getElementById('print-area');

    const assets = await ensureStickerAssets();
    drawNametagCanvas(nametagCanvas, assets);
    drawPracticeSheetCanvas(practiceCanvas, assets);

    const nametagUrl = nametagCanvas.toDataURL('image/png');
    const practiceUrl = practiceCanvas.toDataURL('image/png');

    printArea.innerHTML = '';

    // 1쪽: 디벗 부착용 이름표 4장 + 점선 절취선
    const page1 = document.createElement('div');
    page1.className = 'print-page print-nametag-page';
    for (let i = 0; i < 4; i += 1) {
      const img = document.createElement('img');
      img.className = 'print-nametag-img';
      img.alt = '디벗 부착용 이름표 스티커';
      img.src = nametagUrl;
      page1.appendChild(img);
      if (i < 3) {
        const line = document.createElement('div');
        line.className = 'print-cut-line';
        page1.appendChild(line);
      }
    }
    printArea.appendChild(page1);

    // 2쪽: 실천 점검용 스티커 A4 한 장
    const page2 = document.createElement('div');
    page2.className = 'print-page';
    const practiceImg = document.createElement('img');
    practiceImg.className = 'print-practice-img';
    practiceImg.alt = '실천 점검용 스티커 A4 시트';
    practiceImg.src = practiceUrl;
    page2.appendChild(practiceImg);
    printArea.appendChild(page2);

    const imgs = Array.from(printArea.querySelectorAll('img'));
    await Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise((resolve) => {
              img.onload = resolve;
              img.onerror = resolve;
            })
      )
    );

    feedback.style.color = '#2D947E';
    feedback.textContent = '인쇄 창에서 용지 A4(세로), 배경 그래픽 포함으로 인쇄해 주세요.';
    window.print();
  }

  function triggerPngDownload(dataUrl, filename) {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  async function saveStickersPng() {
    const feedback = document.getElementById('stickers-feedback');
    const nametagCanvas = document.getElementById('canvas-nametag');
    const practiceCanvas = document.getElementById('canvas-practice');

    const assets = await ensureStickerAssets();
    drawNametagCanvas(nametagCanvas, assets);
    drawPracticeSheetCanvas(practiceCanvas, assets);

    triggerPngDownload(nametagCanvas.toDataURL('image/png'), `${DATA.schoolName}_디벗_이름표_스티커.png`);
    window.setTimeout(() => {
      triggerPngDownload(practiceCanvas.toDataURL('image/png'), `${DATA.schoolName}_실천점검_스티커_A4.png`);
    }, 350);

    feedback.style.color = '#2D947E';
    feedback.textContent = '스티커 2종 PNG 파일을 각각 내려받았습니다!';
  }

  /* =====================================================
     이벤트 연결
  ===================================================== */
  document.getElementById('btn-home-brand').addEventListener('click', () => showScreen('start'));
  document.getElementById('btn-top-action').addEventListener('click', resetAll);
  document.getElementById('btn-open-stickers').addEventListener('click', () => showScreen('stickers'));
  document.getElementById('btn-open-comic-library').addEventListener('click', () => showScreen('comic-library'));
  document.getElementById('btn-print-stickers').addEventListener('click', printStickers);
  document.getElementById('btn-save-stickers-png').addEventListener('click', saveStickersPng);

  document.getElementById('btn-start-next').addEventListener('click', () => {
    const nextMissing = VALUES.find((v) => !state.collected.has(v.id)) || VALUES[0];
    startValueFlow(nextMissing.id);
  });

  document.getElementById('btn-go-cert-hero').addEventListener('click', () => {
    showScreen('certificate');
  });

  document.querySelectorAll('[data-nav="start"]').forEach((btn) => {
    btn.addEventListener('click', () => showScreen('start'));
  });

  document.getElementById('btn-explain-prev').addEventListener('click', () => {
    const v = getValue(state.currentValueId);
    const hasComic = Array.isArray(v.comics) && v.comics.length > 0;
    showScreen(hasComic ? 'comic' : 'start');
  });
  document.getElementById('btn-explain-next').addEventListener('click', () => {
    const v = getValue(state.currentValueId);
    showScreen(v.mission ? 'mission' : 'pledge');
  });
  document.getElementById('btn-mission-prev').addEventListener('click', () => showScreen('explain'));
  document.getElementById('btn-mission-next').addEventListener('click', () => showScreen('pledge'));
  document.getElementById('btn-pledge-prev').addEventListener('click', () => {
    const v = getValue(state.currentValueId);
    showScreen(v.mission ? 'mission' : 'explain');
  });
  document.getElementById('btn-pledge-next').addEventListener('click', () => showScreen('badge'));

  document.getElementById('btn-badge-continue').addEventListener('click', () => {
    const remaining = VALUES.find((v) => !state.collected.has(v.id));
    if (remaining) {
      startValueFlow(remaining.id);
    } else {
      showScreen('certificate');
    }
  });

  document.getElementById('btn-shelf-cert').addEventListener('click', () => {
    if (state.collected.size >= VALUES.length) {
      showScreen('certificate');
    }
  });

  document.getElementById('input-student-grade').addEventListener('input', (ev) => {
    state.studentGrade = ev.target.value;
  });
  document.getElementById('input-student-class').addEventListener('input', (ev) => {
    state.studentClass = ev.target.value;
  });
  document.getElementById('input-student-name').addEventListener('input', (ev) => {
    state.studentName = ev.target.value;
  });

  document.getElementById('btn-clear-sig').addEventListener('click', clearSignatureCanvas);
  document.getElementById('btn-download-png').addEventListener('click', downloadCertificatePng);

  // 초기 화면 표시
  showScreen('start');
})();
