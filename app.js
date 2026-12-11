/*
 * Ostrich Blur: the page.
 *
 * There is no fetch, XMLHttpRequest, WebSocket, localStorage, sessionStorage,
 * IndexedDB or cookie in this file. The text stays in the page until the tab
 * is closed or the text is cleared.
 */
(() => {
  'use strict';

  const I18N = window.OSTRICH_I18N;
  const { mask } = window.OSTRICH_MASK;

  const $ = (id) => document.getElementById(id);
  const input = $('input');
  const output = $('output');
  const maskSelectionBtn = $('mask-selection');
  const exampleBtn = $('example');
  const clearBtn = $('clear');
  const copyBtn = $('copy');
  const resetManualBtn = $('reset-manual');
  const ground = $('ground');
  const summaryEl = $('summary');
  const countsEl = $('counts');
  const typeBoxes = Array.from(document.querySelectorAll('input[name="type"]'));
  const langRoot = $('lang');
  const langButton = $('lang-button');
  const langList = $('lang-list');
  const langLabel = $('lang-label');
  const langCurrent = $('lang-current');

  // Above this many pieces the result is shown as plain text, because that many
  // clickable placeholders would make the page sluggish.
  const CLICKABLE_LIMIT = 4000;

  // Order of the per-type counts shown in the sand.
  const COUNT_ORDER = [
    ['secret', 'typeSecret'],
    ['email', 'typeEmail'],
    ['phone', 'typePhone'],
    ['id', 'typeId'],
    ['card', 'typeCard'],
    ['ip', 'typeIp'],
    ['custom', 'typeCustom'],
  ];

  // Pick the first supported language from the browser's preferences.
  function detectLang() {
    const wanted = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    for (const tag of wanted) {
      const lower = String(tag).toLowerCase();
      if (lower.startsWith('zh')) return /hant|-tw|-hk|-mo/.test(lower) ? 'zh-hant' : 'zh';
      const code = lower.split('-')[0];
      if (I18N[code]) return code;
    }
    return 'en';
  }

  let lang = detectLang();
  const t = () => I18N[lang];

  const custom = []; // strings the user masked by hand
  const ignored = []; // values the user chose to show again
  let result = mask('');
  let lastTotal = 0;
  let copyFlash = null; // { key, until }
  let pending = 0;

  // The language menu's options, in the order of the blocks in i18n.js.
  const langOptions = Object.keys(I18N).map((code) => {
    const option = document.createElement('li');
    option.id = `lang-option-${code}`;
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', 'false');
    option.dataset.lang = code;
    option.lang = I18N[code].htmlLang;
    option.textContent = I18N[code].name;
    langList.appendChild(option);
    return option;
  });

  /* ---------- text ---------- */

  function applyLang() {
    const d = t();
    document.documentElement.lang = d.htmlLang;
    document.title = d.title;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = d[el.dataset.i18n];
    });
    input.placeholder = d.inputPlaceholder;
    langLabel.textContent = d.langLabel;
    langCurrent.textContent = d.name;
    langCurrent.lang = d.htmlLang;
    langOptions.forEach((option) => {
      option.setAttribute('aria-selected', String(option.dataset.lang === lang));
    });
    render();
  }

  /* ---------- masking ---------- */

  function enabledTypes() {
    const enabled = {};
    typeBoxes.forEach((box) => {
      enabled[box.value] = box.checked;
    });
    return enabled;
  }

  function update() {
    result = mask(input.value, { enabled: enabledTypes(), custom, ignored });
    render();
    // The ostrich keeps its head in the sand while something is masked, and
    // dips again whenever the number changes.
    const buried = result.total > 0;
    if (buried && ground.classList.contains('is-buried') && result.total !== lastTotal) {
      ground.classList.remove('nod');
      void ground.offsetWidth; // restart the animation
      ground.classList.add('nod');
    }
    ground.classList.toggle('is-buried', buried);
    lastTotal = result.total;
  }

  // Large pastes are masked a moment after typing stops; small ones at once.
  function scheduleUpdate() {
    clearTimeout(pending);
    if (input.value.length > 20000) pending = setTimeout(update, 150);
    else update();
  }

  function render() {
    const d = t();
    const hasText = input.value !== '';

    output.textContent = '';
    if (!hasText) {
      const empty = document.createElement('p');
      empty.className = 'out-empty';
      empty.textContent = d.outputEmpty;
      output.appendChild(empty);
    } else if (result.parts.length > CLICKABLE_LIMIT) {
      output.textContent = result.text;
    } else {
      const fragment = document.createDocumentFragment();
      result.parts.forEach((part) => {
        if (!part.label) {
          fragment.appendChild(document.createTextNode(part.text));
          return;
        }
        // A span rather than a button, so long lines can still wrap inside it.
        const chip = document.createElement('span');
        chip.className = 'chip';
        chip.setAttribute('role', 'button');
        chip.tabIndex = 0;
        chip.textContent = part.label;
        chip.title = d.restoreTitle;
        chip.maskedValue = part.value;
        chip.maskedType = part.type;
        fragment.appendChild(chip);
      });
      output.appendChild(fragment);
    }

    if (!hasText) summaryEl.textContent = '';
    else if (result.total === 0) summaryEl.textContent = d.summaryNone;
    else summaryEl.textContent = d.summaryTotal(result.total);

    countsEl.textContent = '';
    COUNT_ORDER.forEach(([type, key]) => {
      const n = result.counts[type];
      if (!n) return;
      const item = document.createElement('li');
      item.textContent = `${d[key]} ${n}`;
      countsEl.appendChild(item);
    });

    const copyText = copyFlash && performance.now() < copyFlash.until ? d[copyFlash.key] : d.copy;
    copyBtn.textContent = copyText;
    copyBtn.disabled = !hasText;
    clearBtn.disabled = !hasText;
    resetManualBtn.hidden = custom.length === 0 && ignored.length === 0;
    refreshSelectionButton();
  }

  /* ---------- masking by hand ---------- */

  // The selection is remembered while the textarea has focus, because some
  // browsers drop it the moment the button is pressed.
  let picked = '';

  function selectedText() {
    const { selectionStart, selectionEnd, value } = input;
    if (selectionStart == null || selectionEnd == null || selectionEnd <= selectionStart) return '';
    return value.slice(selectionStart, selectionEnd).trim();
  }

  function refreshSelectionButton() {
    if (document.activeElement === input || input.value === '') picked = selectedText();
    if (picked && !input.value.includes(picked)) picked = '';
    maskSelectionBtn.disabled = picked === '';
  }

  function drop(list, value) {
    const at = list.indexOf(value);
    if (at !== -1) list.splice(at, 1);
  }

  maskSelectionBtn.addEventListener('click', () => {
    const term = picked;
    if (!term) return;
    drop(ignored, term);
    if (!custom.includes(term)) custom.push(term);
    picked = '';
    input.setSelectionRange(input.selectionEnd, input.selectionEnd);
    update();
  });

  // Click a placeholder (or press Enter or Space on it) to show its original
  // text again.
  function restore(chip) {
    if (chip.maskedType === 'custom') drop(custom, chip.maskedValue);
    else if (!ignored.includes(chip.maskedValue)) ignored.push(chip.maskedValue);
    update();
    output.focus({ preventScroll: true });
  }

  output.addEventListener('click', (event) => {
    const chip = event.target.closest('.chip');
    if (chip) restore(chip);
  });

  output.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const chip = event.target.closest('.chip');
    if (!chip) return;
    event.preventDefault();
    restore(chip);
  });

  resetManualBtn.addEventListener('click', () => {
    custom.length = 0;
    ignored.length = 0;
    update();
  });

  ['select', 'keyup', 'mouseup', 'touchend', 'focus'].forEach((type) => {
    input.addEventListener(type, refreshSelectionButton);
  });
  document.addEventListener('selectionchange', refreshSelectionButton);

  /* ---------- buttons ---------- */

  // Made-up values. The token is put together from pieces so that no secret
  // scanner mistakes it for a real one.
  function exampleText() {
    const token = ['s', 'k-', 'EXAMPLE', 'example', 'EXAMPLE', 'example', '00'].join('');
    return [
      '2026-03-02 10:14:07 ERROR payment failed user=zhang.san@example.com phone=13800138000',
      'client 203.0.113.7 card 4111 1111 1111 1111',
      'DATABASE_URL=postgres://orders:Qw7-not-real@10.0.3.12:5432/orders',
      `Authorization: Bearer ${token}`,
      '2026-03-02 10:14:09 WARN retry for zhang.san@example.com from 203.0.113.7',
    ].join('\n');
  }

  function resetManual() {
    custom.length = 0;
    ignored.length = 0;
  }

  exampleBtn.addEventListener('click', () => {
    resetManual();
    input.value = exampleText();
    update();
  });

  clearBtn.addEventListener('click', () => {
    resetManual();
    input.value = '';
    update();
    input.focus();
  });

  async function copyResult() {
    const text = result.text;
    if (!text) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch (err) {
      // No clipboard API (for example when the file is opened directly):
      // fall back to selecting the result and using the old command.
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(output);
      selection.removeAllRanges();
      selection.addRange(range);
      try {
        ok = document.execCommand('copy');
      } catch (err2) {
        ok = false;
      }
      selection.removeAllRanges();
    }
    copyFlash = { key: ok ? 'copied' : 'copyFailed', until: performance.now() + (ok ? 1600 : 3200) };
    render();
    setTimeout(render, ok ? 1700 : 3300);
  }

  copyBtn.addEventListener('click', copyResult);
  input.addEventListener('input', scheduleUpdate);
  typeBoxes.forEach((box) => box.addEventListener('change', update));

  /* ---------- language menu ---------- */

  // A native <select> on macOS lines the selected item up with the button, so it
  // opens in a different direction each time. This one always opens below the
  // button, in the same order.
  let langActive = 0;

  function setLangActive(index, reveal) {
    langActive = (index + langOptions.length) % langOptions.length;
    langOptions.forEach((option, i) => option.classList.toggle('is-active', i === langActive));
    langList.setAttribute('aria-activedescendant', langOptions[langActive].id);
    if (reveal) langOptions[langActive].scrollIntoView({ block: 'nearest' });
  }

  function openLangMenu() {
    langList.hidden = false;
    langButton.setAttribute('aria-expanded', 'true');
    // When the button sits at the left edge (wrapped on a narrow screen), align the
    // menu to the left so it stays on screen.
    langRoot.classList.remove('align-left');
    if (langList.getBoundingClientRect().left < 8) langRoot.classList.add('align-left');
    // Use all the room below the button, and always open at the first item.
    const room = window.innerHeight - langButton.getBoundingClientRect().bottom - 20;
    langList.style.maxHeight = `${Math.max(200, room)}px`;
    langList.scrollTop = 0;
    setLangActive(Math.max(0, langOptions.findIndex((option) => option.dataset.lang === lang)), false);
    langList.focus({ preventScroll: true });
  }

  function closeLangMenu(returnFocus) {
    if (langList.hidden) return;
    langList.hidden = true;
    langButton.setAttribute('aria-expanded', 'false');
    langList.removeAttribute('aria-activedescendant');
    if (returnFocus) langButton.focus({ preventScroll: true });
  }

  function chooseLang(code) {
    closeLangMenu(true);
    if (!I18N[code] || code === lang) return;
    lang = code;
    applyLang();
  }

  // Safari does not focus a button on click, so the menu would close on focusout
  // and the click would reopen it. Remember whether it was open at pointerdown.
  let langWasOpen = false;
  langButton.addEventListener('pointerdown', () => {
    langWasOpen = !langList.hidden;
  });
  langButton.addEventListener('click', (event) => {
    const wasOpen = event.detail === 0 ? !langList.hidden : langWasOpen;
    if (wasOpen) closeLangMenu(true);
    else openLangMenu();
  });

  langButton.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      openLangMenu();
    }
  });

  langList.addEventListener('click', (event) => {
    const option = event.target.closest('[role="option"]');
    if (option) chooseLang(option.dataset.lang);
  });

  langList.addEventListener('mousemove', (event) => {
    const option = event.target.closest('[role="option"]');
    const index = langOptions.indexOf(option);
    if (index >= 0 && index !== langActive) setLangActive(index, false);
  });

  langList.addEventListener('keydown', (event) => {
    const key = event.key;
    if (key === 'ArrowDown') setLangActive(langActive + 1, true);
    else if (key === 'ArrowUp') setLangActive(langActive - 1, true);
    else if (key === 'Home') setLangActive(0, true);
    else if (key === 'End') setLangActive(langOptions.length - 1, true);
    else if (key === 'Enter' || key === ' ') chooseLang(langOptions[langActive].dataset.lang);
    else if (key === 'Escape') closeLangMenu(true);
    else if (key === 'Tab') {
      closeLangMenu(false);
      return;
    } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // type a letter to jump to a language that starts with it
      const letter = key.toLocaleLowerCase();
      for (let step = 1; step <= langOptions.length; step += 1) {
        const index = (langActive + step) % langOptions.length;
        if (langOptions[index].textContent.toLocaleLowerCase().startsWith(letter)) {
          setLangActive(index, true);
          break;
        }
      }
    } else {
      return;
    }
    event.preventDefault();
  });

  // close on an outside click or when focus leaves
  document.addEventListener('pointerdown', (event) => {
    if (!langRoot.contains(event.target)) closeLangMenu(false);
  });
  langRoot.addEventListener('focusout', (event) => {
    if (!langRoot.contains(event.relatedTarget)) closeLangMenu(false);
  });

  /* ---------- page lifecycle ---------- */

  // Clear the text when the page is left, so the browser cannot bring it back
  // when the user navigates back.
  window.addEventListener('pagehide', () => {
    input.value = '';
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted || input.value !== '') {
      resetManual();
      input.value = '';
      update();
    }
  });

  /* ---------- start ---------- */

  typeBoxes.forEach((box) => {
    box.checked = true;
  });
  input.value = '';
  applyLang();
  update();
})();
