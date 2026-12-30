// ==UserScript==
// @name         bro3_subgeneral_set_20261230_v61 公式・Y鯖共用
// @namespace    bro3_subgeneral_set
// @version      20261230-v61
// @description  副将配置10パターンの保存・切替・編集・最小化・応答再利用・移動元確認・副将から主将への切替・復元時の安全確認・最小化中の監視停止、複数ラベルでの保存対象指定、公式・Y鯖共用テスト版（20261230-v61）
// @match        https://*.mbga-platform.jp/*
// @match        http://*.mbga-platform.jp/*
// @match        https://*.3gokushi.jp/card/deck.php*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// ==/UserScript==

(() => {
  'use strict';

  const hostWindow = typeof unsafeWindow === 'undefined' ? window : unsafeWindow;
  const startedDocuments = new WeakSet();
  const marker = 'data-bro3-subgeneral-y-started';
  const confirmAction = message => window.confirm(message);

  function installYahooDocument(gameWindow, gameDocument, frame) {
    if (!gameDocument || gameDocument.readyState === 'loading' ||
        !gameDocument.getElementById('container') || startedDocuments.has(gameDocument) ||
        gameDocument.documentElement.hasAttribute(marker)) return;
    if (typeof gameWindow.getLocation !== 'function' ||
        typeof gameWindow.loadPage !== 'function' ||
        !gameWindow.j11$ || typeof gameWindow.j11$.ajax !== 'function') return;
    const initialURL = new URL(gameWindow.getLocation().href);
    if (!/^[^.]+\.3gokushi\.jp$/i.test(initialURL.hostname) ||
        initialURL.pathname !== '/card/deck.php' ||
        !gameDocument.querySelector('#cardListDeck, #cardFileList')) return;

    let active = true;
    const pendingRequests = new Set();
    function isActive() {
      try {
        return active && gameWindow.document === gameDocument &&
          (!frame || (frame.isConnected && frame.contentDocument === gameDocument)) &&
          new URL(gameWindow.getLocation().href).href === initialURL.href;
      } catch {
        return false;
      }
    }
    function assertActive() {
      if (!isActive()) throw new Error('画面が切り替わったため処理を停止しました。現在の画面で再実行してください。');
    }
    function stop() {
      active = false;
      for (const cancel of [...pendingRequests]) cancel();
    }
    gameWindow.addEventListener('pagehide', stop, {once: true});

    // ybga_v2.jsが設定したj11$.ajaxを利用する。ゲーム側の関数は変更しない。
    function requestPage(url, options) {
      assertActive();
      return new Promise((resolve, reject) => {
        let completed = false;
        let timeout;
        let guard;
        function finish(error, response) {
          if (completed) return;
          completed = true;
          window.clearTimeout(timeout);
          window.clearInterval(guard);
          pendingRequests.delete(cancel);
          if (error) reject(error);
          else resolve(response);
        }
        function cancel() {
          finish(new Error('画面が切り替わったため通信の継続を中止しました。'));
        }
        pendingRequests.add(cancel);
        timeout = window.setTimeout(() => {
          finish(new Error('Y鯖通信が20秒以内に完了しませんでした。送信済み操作は再送せず、配置を確認してください。'));
        }, 20000);
        guard = window.setInterval(() => { if (!isActive()) cancel(); }, 250);
        try {
          // 配列形式の同名キーを保つ。署名用の変換はゲーム側に任せる。
          const data = {};
          for (const [key, value] of options.body || []) {
            if (Object.prototype.hasOwnProperty.call(data, key)) {
              if (!key.endsWith('[]')) throw new Error('重複した送信項目を確認できません：' + key);
              data[key] = [].concat(data[key], value);
            } else {
              data[key] = value;
            }
          }
          const request = gameWindow.j11$.ajax({
            url: url.href,
            type: options.method,
            data,
            dataType: 'text',
            success(html, finalURL) {
              if (completed) return;
              if (!isActive()) return cancel();
              if (typeof html !== 'string' || !html.trim() || typeof finalURL !== 'string') {
                finish(new Error('Y鯖の応答本文または最終URLを確認できません。操作を停止しました。'));
                return;
              }
              // 署名付きAPIはHTTPステータスを公開しない。URL・本文・変更後の枠で検証する。
              finish(null, {
                ok: true,
                status: '取得不可（Y鯖API）',
                url: new URL(finalURL, url.href).href,
                redirected: new URL(finalURL, url).href !== url.href,
                text: async () => html
              });
            },
            error() { finish(new Error('Y鯖通信に失敗しました。配置を確認してから再実行してください。')); }
          });
          if (request && typeof request.fail === 'function') {
            request.fail(() => finish(new Error('Y鯖通信に失敗しました。')));
          }
        } catch (error) {
          finish(error);
        }
      });
    }

    const saveValue = (key, value) => { assertActive(); GM_setValue(key, value); };
    startedDocuments.add(gameDocument);
    gameDocument.documentElement.setAttribute(marker, '20261230-v61');
    try {
      runSubgeneral(gameWindow, gameDocument, initialURL, requestPage,
        isActive, assertActive, confirmAction, saveValue);
    } catch (error) {
      stop();
      console.error('[副将セット 公式・Y鯖共用 20261230-v61] 初期化失敗', error);
    }
  }

  function checkYahooFrame() {
    try {
      const frame = document.getElementById('mainframe');
      if (frame) installYahooDocument(frame.contentWindow, frame.contentDocument, frame);
      else installYahooDocument(hostWindow, document, hostWindow.frameElement);
    } catch (error) {
      console.warn('[副将セット 公式・Y鯖共用] フレーム確認失敗', error);
    }
  }

  const yahooRuntime = /\.mbga-platform\.jp$/i.test(location.hostname) ||
    (location.hostname === 'y.3gokushi.jp' && typeof hostWindow.getLocation === 'function');
  if (yahooRuntime) {
    checkYahooFrame();
    const frameWatcher = window.setInterval(checkYahooFrame, 500);
    window.addEventListener('pagehide', () => window.clearInterval(frameWatcher), {once: true});
  } else if (window.top === window && location.pathname === '/card/deck.php') {
    let active = true;
    window.addEventListener('pagehide', () => { active = false; }, {once: true});
    const isActive = () => active;
    const assertActive = () => {
      if (!active) throw new Error('画面が切り替わったため処理を停止しました。');
    };
    const requestPage = (url, options) => window.fetch(url.href, {
      ...options, signal: AbortSignal.timeout(20000)
    });
    runSubgeneral(window, document, location, requestPage, isActive, assertActive,
      confirmAction, (key, value) => { assertActive(); GM_setValue(key, value); });
  }

  function runSubgeneral(window, document, location, requestPage,
      isActive, assertActive, confirmAction, GM_setValue) {
    const deckList = document.querySelector('#cardListDeck');
    const fileList = document.querySelector('#cardFileList');
    if (!deckList && !fileList) return;

    const deckPath = '/card/deck.php';
    const setPath = '/card/set_subgeneral.php';
    const governorPath = '/council/npc_assault.php';
    const key = 'patterns:' + location.hostname;
    const cardInfoKey = 'masterCardInfo:' + location.hostname;

    const validId = value => typeof value === 'string' && /^[1-9]\d*$/.test(value);
    const thumbId = link => link.getAttribute('href')?.match(/[?&]inlineId=cardWindow_(\d+)/)?.[1];
    const deckUrl = mode => new URL(deckPath + '?l=0&p=1&deck_mode=' + mode, location.origin);
    const unlockedFilter = 'card_filter[8][]';
    const affiliationFilter = 'card_filter[11][]';
    const assignedBlocker = '別の枠で副将として使用中です。';
    const governorBlocker = '南蛮太守にセット中';
    const duelBlocker = 'デュエルにセット中';
    const trainingBlocker = '訓練所で使用中';
    const nonSupremacy = ['99', '199', '299', '399', '599', '400', '401', '402', '403'];
    const patterns = GM_getValue(key, {});
    const rarityKey = 'registrationRarity:' + location.hostname;
    const registrationLabelsKey = 'registrationLabels:' + location.hostname;
    const rarityOrder = ['C', 'UC', 'R', 'SR', 'UR', 'L', 'SL'];
    const rarityLimits = ['', ...rarityOrder.slice(1, -1)];
    const raritySelect = document.createElement('select');

    function excludedRarity(rarity, limit) {
      const index = rarityOrder.indexOf(rarity);
      return index >= 0 && index <= rarityOrder.indexOf(limit);
    }
    const minimizedKey = 'panelMinimized:' + location.hostname;
    let minimized = GM_getValue(minimizedKey, false) === true;
    const backgroundTasks = new Set();
    function registerBackgroundTask(active, pause, resume) {
      for (const task of backgroundTasks) {
        if (!task.active()) {
          task.pause();
          backgroundTasks.delete(task);
        }
      }
      const task = {active, pause, resume};
      backgroundTasks.add(task);
      if (!minimized) resume();
    }
    const panel = document.createElement('fieldset');
    const heading = document.createElement('legend');
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    heading.textContent = '副将セットツール（bro3_subgeneral_set_20261230_v61 公式・Y鯖共用）テスト版';
    panel.append(heading, status);
    status.style.whiteSpace = 'pre-wrap';
    const issues = document.createElement('details');
    const issuesTitle = document.createElement('summary');
    const issueList = document.createElement('ul');
    issuesTitle.textContent = '切替できなかった理由';
    issues.append(issuesTitle, issueList);
    issues.hidden = true;
    status.after(issues);
    panel.id = 'bro3-subgeneral-set-panel';
    const styles = document.createElement('style');
    styles.textContent = `
      #bro3-subgeneral-set-panel { margin: 12px 0; padding: 10px 14px; border: 1px solid #b7a486;
        border-radius: 8px; background: #fffdf6; color: #302719; }
      #bro3-subgeneral-set-panel legend { font-weight: bold; }
      #bro3-subgeneral-set-panel .sg-settings { margin: 8px 0; padding: 9px 12px;
        border-radius: 6px; background: #f3ecd9; }
      #bro3-subgeneral-set-panel .sg-settings label { font-weight: bold; }
      #bro3-subgeneral-set-panel .sg-settings p { margin: 5px 0 0; }
      #bro3-subgeneral-set-panel .sg-pattern { padding: 6px 0; border-bottom: 1px solid #e6dcc7; }
      #bro3-subgeneral-set-panel button { margin: 2px 4px 2px 0; }
      #bro3-subgeneral-set-panel .sg-toolbar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      #bro3-subgeneral-set-panel .sg-minimize { padding: 4px 10px; color: white;
        background: #286c99; border: 1px solid #20587d; border-radius: 5px; }
      #bro3-subgeneral-set-panel.sg-minimized > :not(legend):not(style):not(.sg-toolbar) { display: none !important; }
      #bro3-subgeneral-set-panel .sg-manage { padding: 4px 10px; color: white;
        background: #56502f; border: 1px solid #56502f; border-radius: 5px; }
    `;
    panel.append(styles);
    if (deckList && !deckList.closest('form, table') && !deckList.contains(fileList)) {
      deckList.after(panel);
    } else {
      const wrapper = document.querySelector('#gray02Wrapper');
      (wrapper || document.body).prepend(panel);
    }

    let activeSwitchMetrics = null;
    async function load(url, path, body, verifyAfterDeckRedirect = false) {
      if (url.origin !== location.origin || url.pathname !== path) {
        throw new Error('ゲーム内の操作先を確認できません。');
      }
      if (activeSwitchMetrics) activeSwitchMetrics[body ? 'post' : 'get']++;
      assertActive();
      let response;
      try {
        response = await requestPage(url, {
        credentials: 'same-origin',
        mode: 'same-origin',
        cache: 'no-store',
        method: body ? 'POST' : 'GET',
          body,
        });
      } catch (error) {
        throw new Error((body ? '送信' : '取得') + ' ' + url.pathname + ' の通信で停止：' + error.message);
      }
      assertActive();
      if (typeof response?.url !== 'string' || !response.url.trim()) {
        throw new Error('応答URLが空です（取得先 ' + url.pathname + '）。');
      }
      let result;
      try {
        result = new URL(response.url, url.href);
      } catch {
        throw new Error('応答URLの形式が不正です（取得先 ' + url.pathname + '）。');
      }
      if (verifyAfterDeckRedirect && body && path === setPath && response.ok && response.redirected &&
        result.origin === location.origin && result.pathname === deckPath) return null;
      if (!response.ok || result.origin !== location.origin || result.pathname !== path) {
        const card = url.searchParams.get('cid');
        const context = (body ? '送信' : '取得') + ' ' + path +
          (validId(card) ? '／主将ID ' + card : '');
        const error = new Error(context + 'に失敗しました（HTTP ' + response.status +
          (result.origin === location.origin ? '、応答先 ' + result.pathname : '、別サイトへ転送') + '）。');
        error.unavailableSourceHint = !body && path === setPath && response.ok && response.redirected &&
          result.origin === location.origin && result.pathname === deckPath;
        throw error;
      }
      return new DOMParser().parseFromString(await response.text(), 'text/html');
    }

    function addProtected(doc, ids) {
      // The game keeps both deck groups in the combined list even when that tab is hidden.
      const lists = doc.querySelectorAll('#cardListDeck .deck-all-card-list');
      if (!lists.length) {
        throw new Error('保護対象のデッキ一覧を取得できません。');
      }
      for (const card of [...lists].flatMap(list => [...list.querySelectorAll('.deck-all-card')])) {
        const id = card.querySelector('.deck-operation-checkbox')?.value;
        if (!validId(id)) throw new Error('デッキ上の主将IDを確認できません。');
        ids.add(id);
        for (const thumb of card.querySelectorAll('.subgeneral-slot-area__a--thumb')) {
          const sub = thumbId(thumb);
          if (!sub) throw new Error('デッキ上の副将IDを確認できません。');
          ids.add(sub);
        }
      }
    }

    async function protectedIds(normalDoc) {
      const ids = new Set();
      addProtected(normalDoc || await load(deckUrl(1), deckPath), ids);
      addProtected(await load(deckUrl(2), deckPath), ids);
      return ids;
    }

    async function governorIds() {
      const ids = new Set();
      const doc = await load(new URL(governorPath, location.origin), governorPath);
      const section = doc.querySelector('.council-body.npc-assault');
      if (!section) throw new Error('南蛮太守の配置を確認できません。');
      for (const card of section.querySelectorAll('.npc-assault-deck-card-tile')) {
        const id = card.querySelector('a.on_deck_card_id[data-card-id]')?.dataset.cardId;
        if (!validId(id)) throw new Error('南蛮太守の主将IDを確認できません。');
        ids.add(id);
        for (const link of card.querySelectorAll('.subgeneral-slot-area__a--thumb')) {
          const sub = thumbId(link);
          if (!sub) throw new Error('南蛮太守の副将IDを確認できません。');
          ids.add(sub);
        }
      }
      return ids;
    }

    function matchesFilters(doc) {
      const form = doc.querySelector('#card_search_and_filters');
      if (!form) return false;
      const values = formData(form);
      const affiliations = values.getAll(affiliationFilter);
      return values.getAll(unlockedFilter).join() === '3' &&
        affiliations.length === nonSupremacy.length &&
        nonSupremacy.every(value => affiliations.includes(value));
    }

    function cardBlockers(card, asMaster = false) {
      if (!card) return [];
      const reasons = [];
      const hp = [...card.querySelectorAll('.statusParameter1 th')]
        .find(header => header.textContent.trim() === 'HP')?.nextElementSibling?.textContent.trim();
      if (/^\d+$/.test(hp || '') && Number(hp) < 100) reasons.push('HP ' + hp + '/100');
      const labels = [...card.querySelectorAll(
        ':scope > .statusDetail .control__state-label, :scope > .statusDetail .sgBtnSelectMiniUsed'
      )]
        .filter(label => !label.closest('.subgeneral-slot-area, .sgSlotAlreadyBox, [id^="cardWindow_"]'))
        .map(label => (label.getAttribute('alt') || label.getAttribute('title') || label.textContent)
          .replace(/\s+/g, ''));
      for (const [pattern, reason] of [
        [/南蛮太守/, governorBlocker],
        [/デュエル/, duelBlocker],
        [/訓練所|訓練中/, trainingBlocker],
        [/^(?:(?:通常|警護)?デッキ(?:に|へ)?(?:セット中|配置中|使用中)|デッキ上)$/, 'デッキにセット中'],
        [/副将スロット使用中|副将を設定中/, '候補カード自身に副将がセット済み']
      ]) {
        if (asMaster && reason === '候補カード自身に副将がセット済み') continue;
        if (labels.some(label => pattern.test(label))) reasons.push(reason);
      }
      return reasons;
    }

    function candidateBlockers(doc, id) {
      return cardBlockers(candidateRow(doc, id));
    }

    function candidateRow(doc, id) {
      return doc.querySelector('#cardFileList > [data-card-id="' + id + '"]');
    }

    function readCardInfo(element) {
      const name = element?.querySelector('.illustMini__div--name, .name-for-sub')?.textContent.trim();
      const card = element?.querySelector('.card[class*="rarerity_"]');
      const rarity = card?.className.match(/(?:^|\s)rarerity_(?:4sk_)?([a-z]+)(?=\s|$)/i)?.[1];
      return name && rarity ? {name, rarity: rarity.toUpperCase()} : null;
    }

    function readMasterSkills(element) {
      if (!element) return [];
      return [...new Set([...element.querySelectorAll('.skill_name')]
        .filter(label => label.nextElementSibling?.hasAttribute('data-skill-id'))
        .map(label => label.textContent.replace(/\s+/g, ' ').trim())
        .filter(Boolean))];
    }

    function readSubInfo(row) {
      const info = readCardInfo(row);
      if (!info) return null;
      const first = row.querySelector('.skillName1.skill_name');
      const firstSkill = first?.nextElementSibling?.hasAttribute('data-skill-id')
        ? first.textContent.trim() : '';
      return firstSkill ? {...info, firstSkill} : info;
    }

    function rememberSkills(id, element, info) {
      const card = readSubInfo(element);
      if (!card) return;
      const masterSkills = readMasterSkills(element);
      info[id] = {...info[id], ...card, ...(masterSkills.length && {masterSkills})};
    }

    function readCardWindows(doc, wanted, info) {
      for (const id of wanted) {
        rememberSkills(id, doc.getElementById('cardWindow_' + id), info);
        if (info[id]?.firstSkill && info[id]?.masterSkills?.length) wanted.delete(id);
      }
    }

    function storePattern(index, pattern) {
      GM_setValue(key, {...patterns, [index]: pattern});
      patterns[index] = pattern;
    }

    async function cardIndex(firstDoc, filtered, forSave, missing, info, isOpen, rarityLimit, labelId = null) {
      const cards = new Map();
      const start = deckUrl(1);
      if (labelId !== null) start.searchParams.set('l', labelId);
      if (filtered) {
        start.searchParams.set(unlockedFilter, '3');
        for (const value of nonSupremacy) start.searchParams.append(affiliationFilter, value);
      }
      const pending = new Set([start.href]);
      const visited = new Set();
      for (const href of pending) {
        if (isOpen && !isOpen()) return cards;
        pending.delete(href);
        if (visited.has(href)) continue;
        if (visited.size >= 100) throw new Error('カード一覧のページ数を確認できません。');
        const url = new URL(href);
        const doc = filtered || visited.size || labelId !== null ? await load(url, deckPath) : firstDoc;
        if (filtered && (!matchesFilters(doc) || !doc.querySelector('#cardFileList'))) {
          return cardIndex(firstDoc, false, forSave, missing, info, isOpen, rarityLimit, labelId);
        }
        visited.add(href);
        if (!missing) status.textContent = 'カード一覧を確認中（' + visited.size + 'ページ）';
        if (missing) {
          readCardWindows(doc, missing, info);
          if (!missing.size) return cards;
        }
        const file = doc.querySelector('#cardFileList');
        if (!file) throw new Error('カード一覧を確認できません。');
        for (const card of file.querySelectorAll(':scope > [data-card-id]')) {
          const id = card.dataset.cardId;
          if (!validId(id)) throw new Error('所持カードのIDを確認できません。');
          if (missing) {
            if (missing.has(id)) {
              rememberSkills(id, card, info);
              if (info[id]?.firstSkill && info[id]?.masterSkills?.length) missing.delete(id);
              if (!missing.size) return cards;
            }
            continue;
          }
          const faction = cardFaction(card);
          if (faction === '覇' || (forSave && !faction)) continue;
          const metadata = forSave ? readCardInfo(card) : null;
          if (forSave && excludedRarity(metadata?.rarity, rarityLimit)) continue;
          const link = card.querySelector('a[href*="/card/set_subgeneral.php?cid="]');
          if (!link) continue;
          const detail = new URL(link.getAttribute('href'), url);
          if (detail.searchParams.get('cid') !== id) continue;
          const attached = cards.get(id)?.attached || new Set();
          for (const thumb of card.querySelectorAll('.sgSlotAlreadyBox .subgeneral-slot-area__a--thumb')) {
            attached.add(thumbId(thumb) || null);
          }
          if (attached.size) cards.set(id, {url: detail, attached, info: metadata});
        }
        for (const link of doc.querySelectorAll('ul.pager a[href]')) {
          const target = new URL(link.getAttribute('href'), url);
          const page = target.searchParams.get('p');
          if (target.origin !== location.origin || target.pathname !== deckPath || !validId(page)) continue;
          const next = new URL(start);
          next.searchParams.set('p', page);
          if (!visited.has(next.href)) pending.add(next.href);
        }
      }
      return cards;
    }

    function cardFaction(card) {
      return [...card.querySelectorAll('.statusParameter1 th')]
        .find(cell => cell.textContent.trim() === '勢力')?.nextElementSibling?.textContent.trim();
    }

    function formData(form) {
      return new URLSearchParams(new FormData(form));
    }

    function readState(doc, id) {
      const setForm = doc.querySelector('form#union_data');
      const table = doc.querySelector('.sgSlotListTable');
      if (!setForm || !table || formData(setForm).get('cid') !== id) {
        throw new Error('主将 ' + id + ' の副将画面を確認できません。');
      }
      const slots = new Map();
      for (const row of table.rows) {
        const radio = row.querySelector('input[type="radio"][name="sub_general_slot_id"]');
        if (!radio) continue;
        const form = row.querySelector('form[name^="detach_subgeneral_"]');
        const card = form ? formData(form).get('subgeneral_cid') : null;
        if (!validId(radio.value) || slots.has(radio.value) ||
          (form ? !validId(card) || formData(form).get('cid') !== id :
            !row.textContent.includes('副将がセットされていません'))) {
          throw new Error('主将 ' + id + ' の副将枠を判定できません。');
        }
        const hp = row.querySelector('.hpArea')?.textContent.match(/HP\s*(\d+)\s*\/\s*100\b/)?.[1];
        slots.set(radio.value, {card, form, disabled: radio.disabled, hp, row});
      }
      if (slots.size < 1 || slots.size > 2) throw new Error('副将枠の数を確認できません。');
      return {slots, setForm, masterArea: doc.querySelector('.sgBaseCardArea')};
    }

    async function collect(forSave = false, rarityLimit = '') {
      const normalDoc = await load(deckUrl(1), deckPath);
      const protectedCards = await protectedIds(normalDoc);
      const selectedLabels = forSave ? GM_getValue(registrationLabelsKey, []) : [];
      const labels = Array.isArray(selectedLabels) && selectedLabels.length ? selectedLabels : [null];
      const cards = new Map();
      for (const labelId of labels) {
        if (labelId !== null && !/^\d+$/.test(labelId)) throw new Error('保存対象ラベルの設定が不正です。');
        const pageCards = await cardIndex(normalDoc, true, forSave,
          undefined, undefined, undefined, rarityLimit, labelId);
        for (const [id, card] of pageCards) cards.set(id, card);
      }
      const states = new Map();
      for (const [id, info] of cards) {
        if (protectedCards.has(id) || !info.attached.size) continue;
        status.textContent = '副将配置を確認中（' + (states.size + 1) + '件目）';
        const doc = await load(info.url, setPath);
        const state = readState(doc, id);
        if (forSave && !info.info) {
          info.info = readCardInfo(doc.querySelector('.sgBaseCardArea .baseCardFront'));
        }
        if (forSave && rarityLimit && !info.info?.rarity) {
          throw new Error('主将ID ' + id + ' のレアリティを確認できません。');
        }
        if (forSave && excludedRarity(info.info?.rarity, rarityLimit)) continue;
        states.set(id, state);
      }
      return {protectedCards, cards, states};
    }

    function snapshot({cards, states}) {
      const slots = {};
      const info = GM_getValue(cardInfoKey, {});
      for (const [id, state] of states) {
        const unlocked = [...state.slots].filter(([, slot]) => slot.card || !slot.disabled);
        if (!unlocked.some(([, slot]) => slot.card)) continue;
        slots[id] = Object.fromEntries(unlocked.map(([slot, data]) => [slot, data.card]));
        const masterSkills = readMasterSkills(state.masterArea);
        if (cards.get(id).info || masterSkills.length) {
          info[id] = {...info[id], ...cards.get(id).info, ...(masterSkills.length && {masterSkills})};
        }
        for (const [, data] of unlocked) {
          if (!data.card) continue;
          const found = readSubInfo(data.row);
          if (found) info[data.card] = {...info[data.card], ...found};
        }
      }
      return {slots, info};
    }

    async function save(index, name) {
      const {slots, info} = snapshot(await collect(true, raritySelect.value));
      const count = Object.keys(slots).length;
      if (!count) throw new Error('保存できる副将配置がありません。');
      GM_setValue(cardInfoKey, info);
      storePattern(index, {name, slots});
      status.textContent = name + ' に主将 ' + count + ' 件を保存しました。';
    }

    function gameNotice(doc) {
      return doc?.querySelector('#gray02Wrapper #statMenu ~ div .notice')
        ?.textContent.replace(/\s+/g, ' ').trim().slice(0, 180) || '';
    }

    function deckBlocker(ids, id, card) {
      const targets = [];
      if (ids.has(id)) targets.push('主将ID ' + id);
      if (ids.has(card)) targets.push('副将ID ' + card);
      return targets.length ? targets.join('、') + '（デッキ上、またはデッキ上の武将の副将）' : '';
    }

    function refusal(doc) {
      const notice = gameNotice(doc);
      const blockedUse = /デッキ|南蛮太守|デュエル|訓練所|訓練中|副将|ＨＰ|HP/;
      const denied = /できません|できない|出来ません|出来ない|セットされています|登録されています|使用されています|配置されています|設定されています|登録中|セット中|使用中|配置中|設定中/;
      return blockedUse.test(notice) && denied.test(notice) ? notice : '';
    }

    function alreadyAssigned(doc, card) {
      const row = candidateRow(doc, card);
      const labels = row?.querySelectorAll(':scope > .statusDetail .sgBtnSelectMiniUsed') || [];
      return [...labels].some(label => /^副将(?:に)?(?:セット中|設定中)$/.test(
        label.textContent.replace(/\s+/g, '')
      ));
    }

    function switchUrl(id, slot) {
      const url = new URL(setPath + '?sub_p=1&sub_l=0&deck_mode=1&from_deck=true', location.origin);
      url.searchParams.set('cid', id);
      url.searchParams.set('sub_general_slot_id', slot);
      return url;
    }

    async function readSwitchSlot(id, slot, url = switchUrl(id, slot)) {
      const doc = await load(url, setPath);
      const reason = refusal(doc);
      if (reason && (!doc.querySelector('.sgSlotListTable') || !doc.querySelector('#union_data'))) {
        return {reason};
      }
      const state = readState(doc, id);
      const current = state.slots.get(slot);
      if (!current) return {reason: '保存された副将枠が現在の主将にありません。'};
      return {url, doc, state, current};
    }

    async function switchChange(view, id, slot, card, responseCache) {
      const removing = card === null;
      const form = removing ? view.current.form : view.state.setForm;
      const body = formData(form);
      if (!removing) {
        body.set('subgeneral_cid', card);
        body.set('sub_general_slot_id', slot);
        body.set('update', '1');
        const filters = view.doc?.querySelector('#section_card_filters #card_search_and_filters');
        if (filters) {
          for (const [key, value] of formData(filters)) {
            if (key.startsWith('card_filter[')) body.append(key, value);
          }
        }
      }
      responseCache?.clear();
      const result = await load(new URL(form.getAttribute('action'), view.url), setPath, body, true);
      const notice = refusal(result);
      let confirmed;
      if (result?.querySelector('.sgSlotListTable') && result.querySelector('#union_data')) {
        try {
          const state = readState(result, id);
          confirmed = state.slots.get(slot);
          if (confirmed?.card === card) {
            responseCache?.set(id, {url: switchUrl(id, slot), doc: result, state, current: confirmed, slot});
          }
        } catch {
          // A POST can return a different view. Confirm the original target with a GET.
        }
      }
      if (confirmed?.card === card) return '';

      const fresh = await readSwitchSlot(id, slot);
      if (fresh.current?.card === card) {
        responseCache?.set(id, {...fresh, slot});
        return '';
      }
      if (fresh.current?.card === view.current.card) {
        const reason = notice || refusal(fresh.doc);
        const blockers = removing ? [] : candidateBlockers(fresh.doc, card);
        if (reason || blockers.length) return reason || blockers.join('、');
        if (!removing && alreadyAssigned(fresh.doc, card)) return assignedBlocker;
      }
      const error = new Error('変更後の枠を確認できません。');
      error.gameMessage = (gameNotice(result) || gameNotice(fresh.doc)).slice(0, 72);
      throw error;
    }

    function sourceHints(saved) {
      const wanted = new Set();
      for (const [id, slots] of Object.entries(saved)) {
        if (!validId(id) || !slots || typeof slots !== 'object') {
          throw new Error('保存された主将IDまたは枠データが不正です。');
        }
        for (const [slot, card] of Object.entries(slots)) {
          if (!validId(slot) || (card !== null && (!validId(card) || wanted.has(card) || card === id))) {
            throw new Error('保存された枠IDまたは副将IDが不正です（主将ID ' + id + '）。');
          }
          if (card) wanted.add(card);
        }
      }
      const hints = new Map();
      for (const pattern of Object.values(patterns)) {
        for (const [id, slots] of Object.entries(pattern?.slots || {})) {
          if (!validId(id)) continue;
          for (const [slot, card] of Object.entries(slots || {})) {
            if (!validId(slot) || !wanted.has(card)) continue;
            if (!hints.has(card)) hints.set(card, new Map());
            hints.get(card).set(id + '/' + slot, {id, slot});
          }
        }
      }
      return hints;
    }

    function currentMasterIds(row, card) {
      if (!row) return new Set();
      const masters = new Set();
      for (const link of row.querySelectorAll('a[href]')) {
        // Only the native current-master links establish a source; card previews do not.
        const label = (link.textContent || link.querySelector('img')?.getAttribute('alt') || link.getAttribute('title') || '').replace(/\s+/g, '');
        if (label !== '変更' && label !== '主将情報') continue;
        const target = new URL(link.getAttribute('href'), location.origin);
        if (target.origin !== location.origin) continue;
        const master = label === '変更' && target.pathname === setPath
          ? target.searchParams.get('cid') : label === '主将情報' ? thumbId(link) : null;
        if (validId(master) && master !== card) masters.add(master);
      }
      return masters;
    }

    async function discoverCurrentSource(card, name, destinationDoc) {
      let row = candidateRow(destinationDoc, card);
      if (!row || !currentMasterIds(row, card).size) {
        if (!name) return {reason: '副将の名前が未取得のため、現在の配置を確認できません。配置の登録画面でカード情報を再取得してください。'};
        row = null;
        const start = deckUrl(1);
        start.searchParams.set('search_configs[type]', '0');
        start.searchParams.set('search_configs[q]', name);
        const pages = new Set([start.href]);
        const visited = new Set();
        for (const href of pages) {
          if (visited.has(href)) continue;
          if (visited.size >= 100) return {reason: '副将の検索ページ数が上限を超えました。'};
          visited.add(href);
          const doc = await load(new URL(href), deckPath);
          if (!doc.querySelector('#cardFileList')) return {reason: '副将のカード一覧を確認できません。'};
          row = candidateRow(doc, card);
          if (row) break;
          for (const link of doc.querySelectorAll('ul.pager a[href]')) {
            const target = new URL(link.getAttribute('href'), start);
            const page = target.searchParams.get('p');
            if (target.origin !== location.origin || target.pathname !== deckPath || !validId(page)) continue;
            const next = new URL(start);
            next.searchParams.set('p', page);
            pages.add(next.href);
          }
        }
      }
      if (!row) return {reason: '対象副将の現在の配置をカード一覧で確認できません。'};
      const blockers = cardBlockers(row);
      if (blockers.length) return {reason: blockers.join('、')};
      const masters = currentMasterIds(row, card);
      if (!masters.size) {
        return alreadyAssigned({querySelector: () => row}, card)
          ? {reason: '装着中の副将の主将情報を確認できません。'} : {};
      }
      if (masters.size !== 1) return {reason: '副将の移動元の主将情報が一致しません。'};
      const id = [...masters][0];
      const doc = await load(new URL(setPath + '?cid=' + id + '&sub_p=1&sub_l=0&deck_mode=1&from_deck=true', location.origin), setPath);
      const state = readState(doc, id);
      const matches = [...state.slots].filter(([, data]) => data.card === card);
      if (matches.length !== 1) return {reason: '現在の主将に対象副将が装着されていることを確認できません。'};
      return {id, slot: matches[0][0]};
    }

    async function apply(index) {
      const pattern = patterns[index];
      if (!pattern?.slots) throw new Error('先に配置を保存してください。');
      const saved = pattern.slots;
      const hints = sourceHints(saved);
      const responseCache = new Map();
      const unavailableHints = new Set();
      const metrics = {get: 0, post: 0, reused: 0};
      const started = performance.now();
      activeSwitchMetrics = metrics;
      const readApplySlot = async (id, slot, expected, force = false) => {
        const cached = responseCache.get(id);
        const current = cached?.state.slots.get(slot);
        if (!force && current && (cached.slot === slot || current.card === expected)) {
          metrics.reused++;
          return {...cached, url: switchUrl(id, slot), current};
        }
        const view = await readSwitchSlot(id, slot);
        if (view.state) responseCache.set(id, {...view, slot});
        else responseCache.delete(id);
        return view;
      };
      const changeApplySlot = (view, id, slot, card) => switchChange(view, id, slot, card, responseCache);
      const names = GM_getValue(cardInfoKey, {});
      let context = '';
      const issue = reason => {
        const entry = document.createElement('li');
        entry.textContent = (context ? context + ' — ' : '') + reason;
        issueList.append(entry);
        issues.hidden = false;
      };
      let completed = 0;
      let unchanged = 0;
      let active = false;
      let phase = '保護対象の確認';
      let skipped = 0;
      const queue = [];
      for (const [id, slots] of Object.entries(saved)) {
        for (const [slot, card] of Object.entries(slots)) queue.push({id, slot, card});
      }
      const total = queue.length;
      const summary = () => pattern.name + '：切替 ' + completed + ' 枠、変更不要 ' + unchanged +
        ' 枠、スキップ ' + skipped + ' 枠。' +
        ' 通信 GET ' + metrics.get + '／POST ' + metrics.post + '、再利用 ' + metrics.reused +
        ' 回、' + ((performance.now() - started) / 1000).toFixed(1) + ' 秒。';

      try {
        status.textContent = '通常・警護デッキと南蛮太守の配置を確認中…';
        const [deck, governors] = await Promise.all([protectedIds(), governorIds()]);
        const protection = (id, card) => {
          const governor = [id, card].filter(value => governors.has(value));
          const onDeck = deckBlocker(deck, id, card);
          return [onDeck, governor.length ? governorBlocker + '（カードID ' + governor.join('、') + '）' : '']
            .filter(Boolean).join('、');
        };

        const restore = async (id, slot, card) => {
          const [now, governorsNow] = await Promise.all([protectedIds(), governorIds()]);
          const locked = deckBlocker(now, id, card) ||
            ([id, card].some(value => governorsNow.has(value)) ? governorBlocker : '');
          if (locked) throw new Error('復元先が保護対象です。' + locked);
          const view = await readApplySlot(id, slot, card, true);
          if (view.current?.card === card) return;
          if (!view.current || view.current.card !== null || view.current.disabled) {
            throw new Error('元の副将を戻せません（主将ID ' + id + '／枠ID ' + slot + '）。');
          }
          const reason = await changeApplySlot(view, id, slot, card);
          if (reason) throw new Error('元の副将を戻せません（主将ID ' + id + '／枠ID ' + slot + '）。' + reason);
        };

        const openDestination = async (id, slot, card) => {
          try {
            return await readApplySlot(id, slot, card);
          } catch (error) {
            if (!error.unavailableSourceHint) throw error;
          }
          phase = '主将に戻すカードの装着先確認';
          const source = await discoverCurrentSource(id, names[id]?.name, document);
          if (source.reason) return {reason: source.reason};
          if (!source.id) return {reason: '主将の副将設定画面を開けず、現在の装着先も確認できません。'};
          const locked = protection(source.id, id);
          if (locked) return {reason: locked};
          const [now, governorsNow] = await Promise.all([protectedIds(), governorIds()]);
          const protectedReason = deckBlocker(now, source.id, id) ||
            ([source.id, id].some(value => governorsNow.has(value)) ? governorBlocker : '');
          if (protectedReason) return {reason: protectedReason};
          const current = await readApplySlot(source.id, source.slot, id, true);
          if (current.current?.card !== id) return {reason: '主将に戻すカードの装着先が変わりました。'};
          const blockers = cardBlockers(candidateRow(current.doc, source.id), true);
          if (blockers.length) return {reason: blockers.join('、')};
          if (current.current.disabled || Number(current.current.hp) !== 100) {
            return {reason: '主将に戻すカードの副将枠が無効、またはHP100を確認できません。'};
          }
          phase = '副将を解除して主将に戻す';
          const rejected = await changeApplySlot(current, source.id, source.slot, null);
          if (rejected) return {reason: rejected};
          try {
            const view = await readApplySlot(id, slot, card, true);
            if (view.reason) throw new Error(view.reason);
            return {...view, releasedMaster: source};
          } catch (error) {
            try { await restore(source.id, source.slot, id); }
            catch (restoreError) { issue('主将に戻したカードの復元失敗：' + restoreError.message); }
            throw error;
          }
        };

        const skip = reason => {
          skipped++;
          issue(reason);
        };
        const defer = (operation, reason) => {
          if (operation.retried) skip(reason);
          else queue.push({...operation, retried: true});
        };
        for (const {id, slot, card, retried} of queue) {
          active = true;
          const master = names[id];
          context = (master?.name || '主将ID ' + id) + '／枠ID ' + slot +
            (card ? '／副将ID ' + card : '');
          status.textContent = '切替中（' + (completed + unchanged + skipped + 1) + '/' + total + '）';
          const locked = protection(id, card);
          if (locked) { skip(locked); continue; }

          phase = '切替先の確認';
          let view = await openDestination(id, slot, card);
          if (view.reason) { skip(view.reason); continue; }
          const releasedMaster = view.releasedMaster;
          let keepMasterReleased = false;
          try {
            const original = view.current.card;
            for (const [currentSlot, data] of view.state.slots) {
              hints.get(data.card)?.set(id + '/' + currentSlot, {id, slot: currentSlot});
            }
            if (original === card) {
              unchanged++;
              keepMasterReleased = true;
              continue;
            }
            const reasons = [
              protection(id, original),
              ...cardBlockers(candidateRow(view.doc, id), true),
              ...(card ? candidateBlockers(view.doc, card) : [])
            ].filter(Boolean);
            if (reasons.length) { skip(reasons.join('、')); continue; }
            if (view.current.disabled && !original) {
              defer({id, slot, card, retried}, '副将枠が選択できません。');
              continue;
            }

            let source;
            let sourceFailure;
            const selectable = card && candidateRow(view.doc, card)
              ?.querySelector('.sgBtnSelectMini a[onclick^="set_subgeneral("]');
            if (card && !selectable) {
              phase = '移動元の確認';
              for (let attempt = 0; attempt < 2 && !source; attempt++) {
                if (attempt === 1) {
                  const discovered = await discoverCurrentSource(card, names[card]?.name, view.doc);
                  if (discovered.reason) { sourceFailure = discovered.reason; break; }
                  if (discovered.id) {
                    sourceFailure = protection(discovered.id, card);
                    if (sourceFailure) break;
                    if (!hints.has(card)) hints.set(card, new Map());
                    hints.get(card).set(discovered.id + '/' + discovered.slot, discovered);
                  }
                }
                // Saved patterns provide hints. Only a matching current slot authorizes removal.
                for (const hint of hints.get(card)?.values() || []) {
                  if (hint.id === id && hint.slot === slot) continue;
                  if (protection(hint.id, card)) continue;
                  if (unavailableHints.has(hint.id)) continue;
                  let sourceView;
                  try {
                    sourceView = hint.id === id
                      ? {...view, current: view.state.slots.get(hint.slot)}
                      : await readApplySlot(hint.id, hint.slot, card);
                  } catch (error) {
                    if (!error.unavailableSourceHint) throw error;
                    unavailableHints.add(hint.id);
                    responseCache.delete(hint.id);
                    continue;
                  }
                  if (sourceView.current?.card !== card) continue;
                  const reason = protection(hint.id, card) ||
                    cardBlockers(candidateRow(sourceView.doc, hint.id), true).join('、') ||
                    (sourceView.current.disabled ? '移動元の副将枠が無効です。' : '') ||
                    (Number(sourceView.current.hp) < 100 ? '移動元の副将のHPが100未満です。' : '');
                  source = {...hint, reason};
                  break;
                }
              }
            }
            if (sourceFailure) { skip(sourceFailure); continue; }
            if (source?.reason) { skip(source.reason); continue; }
            if (card && !source && alreadyAssigned(view.doc, card)) {
              defer({id, slot, card, retried}, '別の枠で使用中（移動元を確認できません）。');
              continue;
            }

            if (source) {
              // Recheck protected placements immediately before removing from another slot.
              const [now, governorsNow] = await Promise.all([protectedIds(), governorIds()]);
              const reason = deckBlocker(now, source.id, card) || deckBlocker(now, id, original) ||
                ([source.id, id, card, original].some(value => governorsNow.has(value)) ? governorBlocker : '');
              if (reason) { skip(reason); continue; }
              const currentSource = await readApplySlot(source.id, source.slot, card, true);
              if (currentSource.current?.card !== card || Number(currentSource.current.hp) < 100) {
                throw new Error('移動元の副将枠が操作直前に変わりました（主将ID ' + source.id + '）。');
              }
              phase = '移動元からの解除';
              const rejected = await changeApplySlot(currentSource, source.id, source.slot, null);
              if (rejected) { skip(rejected); continue; }
              phase = '切替先の再確認';
              view = await readApplySlot(id, slot, original, true);
              if (view.current?.card !== original) throw new Error('移動先の枠が操作直前に変わりました。');
            }

            if (!source) {
              phase = '変更直前の保護確認';
              const [now, governorsNow] = await Promise.all([protectedIds(), governorIds()]);
              const locked = deckBlocker(now, id, original) || deckBlocker(now, id, card) ||
                ([id, original, card].some(value => governorsNow.has(value)) ? governorBlocker : '');
              if (locked) { skip(locked); continue; }
              // Discovery may take several requests. Confirm the target before removing its card.
              const latest = await readApplySlot(id, slot, original, true);
              if (latest.current?.card !== original) {
                throw new Error('確認中に切替先の副将配置が変わりました。');
              }
              view = latest;
            }
            let detached = false;
            let rejected = '';
            if (original) {
              phase = '副将の解除';
              rejected = await changeApplySlot(view, id, slot, null);
              detached = !rejected;
            }
            if (!rejected && card) {
              phase = '副将のセット';
              if (detached) view = await readApplySlot(id, slot, card);
              if (!view.current || view.current.card !== null) throw new Error('セット先の空き枠を確認できません。');
              rejected = view.current.disabled ? '副将枠が無効です。' : await changeApplySlot(view, id, slot, card);
            }
            if (rejected) {
              phase = '元の配置の復元';
              if (detached) await restore(id, slot, original);
              if (source) await restore(source.id, source.slot, card);
              if (rejected === assignedBlocker || rejected === '副将枠が無効です。') {
                defer({id, slot, card, retried}, rejected);
              } else {
                skip(rejected);
              }
            } else {
              completed++;
              keepMasterReleased = true;
            }
          } finally {
            if (releasedMaster && !keepMasterReleased) {
              try {
                const current = await readApplySlot(id, slot, card, true);
                if ([...current.state.slots.values()].some(data => data.card)) {
                  throw new Error('副将が装着されているため、主将に戻したカードはファイルに残します。');
                }
                await restore(releasedMaster.id, releasedMaster.slot, id);
              } catch (error) {
                throw new Error('主将に戻したカードの復元を確認できません：' + error.message);
              }
            }
          }
        }
        status.textContent = summary();
      } catch (error) {
        issue(error.gameMessage || error.message || phase);
        const pending = total - completed - unchanged - skipped - Number(active);
        status.textContent = summary() + ' ' + phase + 'で中断（未処理 ' + pending + ' 枠）。' +
          (error.gameMessage ? ' ' + error.gameMessage : '');
      } finally {
        activeSwitchMetrics = null;
        responseCache.clear();
      }
    }

    async function removeAll() {
      const {cards, states, protectedCards} = await collect();
      const operations = [];
      for (const [id, state] of states) {
        for (const [slot, {card}] of [...state.slots].reverse()) {
          if (card && !protectedCards.has(card)) operations.push({id, slot, card});
        }
      }
      if (!operations.length) {
        status.textContent = '解除できる副将はありません。';
        return;
      }
      if (!confirmAction('デッキ上の武将とその副将を除き、' + operations.length + ' 枚の副将を解除しますか？')) {
        status.textContent = '一括解除をキャンセルしました。';
        return;
      }
      let done = 0;
      for (const {id, slot, card} of operations) {
        status.textContent = '解除中（' + done + '/' + operations.length + '）';
        try {
          const locked = deckBlocker(await protectedIds(), id, card);
          if (locked) throw new Error(locked);
          const view = await readSwitchSlot(id, slot, cards.get(id).url);
          if (view.current?.card !== card) throw new Error(view.reason || '副将枠が変わりました。');
          const reason = await switchChange(view, id, slot, null);
          if (reason) throw new Error(reason);
          done++;
        } catch (error) {
          throw new Error(done + ' 枚解除済み。主将ID ' + id + ' で中断。' + error.message);
        }
      }
      status.textContent = '副将 ' + done + ' 枚を解除しました。';
    }

    let busy = false;
    const refreshRows = [];

    async function run(work) {
      if (busy || !isActive()) return;
      busy = true;
      const controls = [...panel.querySelectorAll('button, input, select')];
      controls.forEach(control => { control.disabled = true; });
      issues.hidden = true;
      issues.open = false;
      issueList.replaceChildren();
      status.textContent = '配置を確認中…';
      try {
        const lock = 'bro3-subgeneral:' + location.origin;
        await navigator.locks.request(lock, {ifAvailable: true}, async acquired => {
          if (!acquired) throw new Error('別のタブで副将セットツールが動作中です。');
          Object.assign(patterns, GM_getValue(key, {}));
          await work();
        });
      } catch (error) {
        status.textContent = 'エラー：' + error.message;
      } finally {
        busy = false;
        controls.forEach(control => { control.disabled = false; });
        refreshRows.forEach(refresh => refresh());
      }
    }

    function button(text, handler) {
      const element = document.createElement('button');
      element.type = 'button';
      element.textContent = text;
      element.addEventListener('click', event => {
        if (isActive()) handler(event);
      });
      return element;
    }

    async function fillEditorInfo(entries, info, isOpen, update) {
      const missing = new Set(entries.flatMap(([, slots]) => Object.values(slots))
        .filter(id => validId(id) && (!info[id]?.name || !info[id]?.rarity || !info[id]?.firstSkill)));
      const targets = entries.filter(([id, slots]) => validId(id) &&
        (!info[id]?.masterSkills?.length || !info[id]?.name || Object.values(slots).some(card => missing.has(card))));
      for (let offset = 0; offset < targets.length && isOpen(); offset += 4) {
        await Promise.all(targets.slice(offset, offset + 4).map(async ([id, slots]) => {
          const slot = Object.keys(slots).find(validId);
          if (!slot) return;
          try {
            const view = await readSwitchSlot(id, slot);
            const area = view.state?.masterArea;
            const found = readCardInfo(area);
            const masterSkills = readMasterSkills(area);
            if (found) info[id] = {...info[id], ...found, ...(masterSkills.length && {masterSkills})};
            for (const data of view.state?.slots.values() || []) {
              if (!missing.has(data.card)) continue;
              const sub = readSubInfo(data.row);
              if (!sub) continue;
              info[data.card] = {...info[data.card], ...sub};
              if (sub.firstSkill) missing.delete(data.card);
            }
          } catch {
            // A saved card may no longer be accessible.
          }
        }));
        if (isOpen()) update();
      }
      const lookup = new Set([
        ...missing,
        ...entries.map(([id]) => id).filter(id => validId(id) &&
          (!info[id]?.name || !info[id]?.rarity || !info[id]?.masterSkills?.length))
      ]);
      readCardWindows(document, lookup, info);
      if (lookup.size && isOpen()) {
        const pages = await Promise.allSettled([
          load(deckUrl(1), deckPath),
          load(deckUrl(2), deckPath),
          load(new URL(governorPath, location.origin), governorPath)
        ]);
        if (!isOpen()) return;
        for (const result of pages) {
          if (result.status === 'fulfilled') readCardWindows(result.value, lookup, info);
        }
        update();
        if (lookup.size && pages[0].status === 'fulfilled') {
          try {
            await cardIndex(pages[0].value, false, false, lookup, info, isOpen);
          } catch {
            // Keep the information already available.
          }
        }
      }
      if (isOpen()) {
        GM_setValue(cardInfoKey, {...GM_getValue(cardInfoKey, {}), ...info});
        update();
      }
    }

    function mergeAddedSlots(saved, additions) {
      const slots = {...saved};
      const used = new Set(Object.values(saved).flatMap(Object.values).filter(Boolean));
      for (const [id, placement] of additions) {
        if (Object.hasOwn(slots, id)) continue;
        for (const card of Object.values(placement)) {
          if (!card) continue;
          if (used.has(card)) throw new Error('同じ副将が登録済みです。既存の組み合わせを確認してください（副将ID ' + card + '）。');
          used.add(card);
        }
        slots[id] = placement;
      }
      return slots;
    }

    const addDraftKey = 'bro3-subgeneral:add-draft';
    function readAddDraft() {
      try { return JSON.parse(sessionStorage.getItem(addDraftKey)); }
      catch { return null; }
    }

    function showAddCandidates(index, editor, area) {
      const draft = readAddDraft();
      const choices = new Map(draft?.index === index && Array.isArray(draft.cards) ? draft.cards : []);
      const persist = () => sessionStorage.setItem(addDraftKey, JSON.stringify({index, cards: [...choices]}));
      persist();
      const candidates = document.createElement('div');
      const count = document.createElement('span');
      let previousRows;
      const update = () => {
        const rows = [...document.querySelectorAll('#cardFileList > [data-card-id]')];
        if (previousRows?.length === rows.length && rows.every((row, i) => row === previousRows[i])) return;
        previousRows = rows;
        candidates.replaceChildren();
        for (const row of rows) {
          const id = row.dataset.cardId;
          if (!validId(id) || Object.hasOwn(patterns[index].slots, id)) continue;
          const link = row.querySelector('a[href*="/card/set_subgeneral.php?cid="]');
          const faction = cardFaction(row);
          if (!link || !faction || faction === '覇' ||
            !row.querySelector('.sgSlotAlreadyBox .subgeneral-slot-area__a--thumb')) continue;
          const url = new URL(link.getAttribute('href'), location.origin);
          if (url.origin !== location.origin || url.pathname !== setPath || url.searchParams.get('cid') !== id) continue;
          const info = readCardInfo(row);
          const check = document.createElement('input');
          check.type = 'checkbox';
          check.checked = choices.has(id);
          check.disabled = busy;
          check.addEventListener('change', () => {
            if (check.checked) choices.set(id, {url: url.href, info});
            else choices.delete(id);
            persist();
            count.textContent = ' 選択中 ' + choices.size + ' 件（別ラベルを含む）';
          });
          const label = document.createElement('label');
          label.style.display = 'block';
          label.append(check, ' ' + (info ? info.rarity + ' ' + info.name : 'ID ' + id));
          candidates.append(label);
        }
        if (!candidates.childElementCount) candidates.textContent = 'このページに追加できる武将はいません。';
      };
      const save = button('チェックした武将を追加して保存', () => run(async () => {
        const pattern = patterns[index];
        const selected = [...choices].filter(([id]) => validId(id) && !Object.hasOwn(pattern.slots, id));
        if (!selected.length) throw new Error('追加する武将を選んでください。');
        const [deck, governors] = await Promise.all([protectedIds(), governorIds()]);
        const cards = new Map(selected);
        const states = new Map();
        for (const [id, entry] of selected) {
          if (deck.has(id) || governors.has(id)) throw new Error('デッキまたは南蛮太守で使用中です（主将ID ' + id + '）。');
          states.set(id, readState(await load(new URL(entry.url, location.origin), setPath), id));
        }
        const {slots, info} = snapshot({cards, states});
        const additions = Object.entries(slots);
        if (additions.length !== selected.length) throw new Error('選択した武将の副将配置が変わりました。候補を開き直してください。');
        const merged = mergeAddedSlots(pattern.slots, additions);
        GM_setValue(cardInfoKey, info);
        storePattern(index, {...pattern, slots: merged});
        sessionStorage.removeItem(addDraftKey);
        openSavedEditor(index, editor);
        status.textContent = pattern.name + ' に主将 ' + additions.length + ' 件を追加しました。';
      }));
      count.textContent = ' 選択中 ' + choices.size + ' 件（別ラベルを含む）';
      area.replaceChildren(save, count, candidates);
      update();
      const observer = new MutationObserver(() => {
        if (minimized || !area.isConnected) observer.disconnect();
        else update();
      });
      registerBackgroundTask(
        () => area.isConnected,
        () => observer.disconnect(),
        () => {
          update();
          observer.observe(document.body, {childList: true, subtree: true});
        }
      );
    }

    function closeEditor(editor) {
      editor.hidden = true;
      editor.replaceChildren();
    }

    function openSavedEditor(index, editor) {
      const menu = document.createElement('fieldset');
      const title = document.createElement('legend');
      title.textContent = '編集する操作を選択';
      const add = button('武将を追加', () => {
        if (!busy) openAddEditor(index, editor);
      });
      const exclude = button('武将を除外', () => {
        if (!busy) openExclusions(index, editor);
      });
      menu.append(title, add, exclude, button('閉じる', () => closeEditor(editor)));
      editor.replaceChildren(menu);
      editor.hidden = false;
    }

    function openAddEditor(index, editor) {
      const area = document.createElement('div');
      editor.replaceChildren(button('操作選択に戻る', () => {
        sessionStorage.removeItem(addDraftKey);
        openSavedEditor(index, editor);
      }), area);
      editor.hidden = false;
      showAddCandidates(index, editor, area);
    }

    function openExclusions(index, editor) {
      const entries = Object.entries(patterns[index]?.slots || {});
      const info = GM_getValue(cardInfoKey, {});
      const render = [];
      const checks = new Map();
      const list = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = '登録済みの主将（除外する武将にチェック）';
      list.append(legend, button('操作選択に戻る', () => openSavedEditor(index, editor)));
      for (const [id, slots] of entries) {
        const row = document.createElement('div');
        const label = document.createElement('label');
        const check = document.createElement('input');
        check.type = 'checkbox';
        checks.set(id, check);
        const masterText = document.createElement('span');
        label.append(check, masterText);
        row.append(label);
        render.push(() => {
          const card = info[id];
          const caption = card?.name ? (card.rarity || 'レア不明') + ' ' + card.name : '情報未取得';
          masterText.textContent = ' ' + caption + '（ID ' + id + '）／ ' +
            (card?.masterSkills?.join('、') || '主将スキル未取得');
        });
        const subs = document.createElement('ul');
        for (const subId of Object.values(slots)) {
          if (!subId) continue;
          const item = document.createElement('li');
          render.push(() => {
            const sub = info[subId];
            const name = sub?.name ? (sub.rarity || 'レア不明') + ' ' + sub.name : '情報未取得（ID ' + subId + '）';
            const skill = sub?.firstSkill || '第1スキル未取得';
            item.textContent = '副将 ' + name + ' ／ ' + skill;
          });
          subs.append(item);
        }
        if (subs.childElementCount) row.append(subs);
        list.append(row);
      }
      const saveExclusions = () => run(() => {
        const pattern = patterns[index];
        const entries = Object.entries(pattern.slots);
        const remaining = entries.filter(([id]) => !checks.get(id)?.checked);
        const removed = entries.length - remaining.length;
        if (!removed) {
          status.textContent = '除外する武将を選んでください。';
          return;
        }
        storePattern(index, {...pattern, slots: Object.fromEntries(remaining)});
        openSavedEditor(index, editor);
        status.textContent = pattern.name + ' から主将 ' + removed + ' 件を除外しました。';
      });
      const saveLabel = 'チェックした武将を除外して保存';
      legend.after(button(saveLabel, saveExclusions));
      list.append(button(saveLabel, saveExclusions), button('閉じる', () => closeEditor(editor)));
      editor.replaceChildren(list);
      editor.hidden = false;
      const update = () => render.forEach(draw => draw());
      update();
      const active = () => !editor.hidden && editor.firstElementChild === list && editor.isConnected;
      let generation = 0;
      registerBackgroundTask(active, () => { generation++; }, () => {
        const currentGeneration = ++generation;
        const isOpen = () => !minimized && active() && generation === currentGeneration;
        void fillEditorInfo(entries, info, isOpen, update).catch(() => {});
      });
    }

    const editors = [];
    const editToggle = button('パターンを登録・編集', () => {
      const show = editToggle.getAttribute('aria-expanded') === 'false';
      editToggle.setAttribute('aria-expanded', String(show));
      editToggle.textContent = show ? '登録・編集を閉じる' : 'パターンを登録・編集';
      editors.forEach(editor => { editor.hidden = !show; });
    });
    editToggle.setAttribute('aria-expanded', 'false');
    editToggle.className = 'sg-manage';
    const settings = document.createElement('div');
    settings.className = 'sg-settings';
    settings.hidden = true;
    editors.push(settings);
    const rarityLabel = document.createElement('label');
    rarityLabel.append('登録から除外する主将　', raritySelect);
    for (const limit of rarityLimits) {
      const option = document.createElement('option');
      option.value = limit;
      option.textContent = limit ? limit + '以下' : 'なし';
      raritySelect.append(option);
    }
    const savedLimit = GM_getValue(rarityKey, '');
    raritySelect.value = rarityLimits.includes(savedLimit) ? savedLimit : '';
    raritySelect.addEventListener('change', () => GM_setValue(rarityKey, raritySelect.value));
    const help = document.createElement('p');
    help.textContent = '「現在の配置を保存」に適用します。保存するパターンを選び、名前を入力してください。';
    settings.append(rarityLabel, help);
    const labelSettings = document.createElement('fieldset');
    const labelTitle = document.createElement('legend');
    labelTitle.textContent = '保存対象ラベル（複数選択）';
    labelSettings.append(labelTitle);
    const storedLabels = GM_getValue(registrationLabelsKey, []);
    const selectedLabels = new Set(Array.isArray(storedLabels) ? storedLabels : []);
    const availableLabels = new Map();
    for (const link of document.querySelectorAll('.tab-labels a[href], #tab-labels a[href]')) {
      const url = new URL(link.getAttribute('href'), location.href);
      const id = url.searchParams.get('l');
      if (url.origin === location.origin && url.pathname === deckPath &&
          /^\d+$/.test(id || '') && id !== '0') {
        availableLabels.set(id, link.textContent.trim() || 'ラベル ' + id);
      }
    }
    for (const id of selectedLabels) {
      if (!availableLabels.has(id)) availableLabels.set(id, 'ラベル ' + id);
    }
    const labelChecks = new Map();
    const allLabels = document.createElement('input');
    allLabels.type = 'checkbox';
    allLabels.checked = selectedLabels.size === 0;
    const allLabelsCaption = document.createElement('label');
    allLabelsCaption.style.marginRight = '12px';
    allLabelsCaption.append(allLabels, ' すべて');
    labelSettings.append(allLabelsCaption);
    allLabels.addEventListener('change', () => {
      for (const input of labelChecks.values()) input.checked = false;
      allLabels.checked = true;
      GM_setValue(registrationLabelsKey, []);
    });
    for (const [id, title] of availableLabels) {
      const label = document.createElement('label');
      label.style.display = 'inline-block';
      label.style.marginRight = '12px';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = selectedLabels.has(id);
      labelChecks.set(id, check);
      check.addEventListener('change', () => {
        const selected = [...labelChecks].filter(([, input]) => input.checked).map(([id]) => id);
        allLabels.checked = selected.length === 0;
        GM_setValue(registrationLabelsKey, selected);
      });
      label.append(check, ' ' + title);
      labelSettings.append(label);
    }
    if (!availableLabels.size) {
      labelSettings.append('ラベル一覧を取得できません。設定なしでは全ラベルが対象です。');
    }
    settings.append(labelSettings);
    const toolbar = document.createElement('div');
    toolbar.className = 'sg-toolbar';
    const minimizeButton = button('', () => {
      minimized = !minimized;
      GM_setValue(minimizedKey, minimized);
      updateMinimized();
    });
    minimizeButton.className = 'sg-minimize';
    function updateMinimized() {
      panel.classList.toggle('sg-minimized', minimized);
      minimizeButton.textContent = minimized ? '＋ 元に戻す' : '− 最小化';
      minimizeButton.setAttribute('aria-expanded', String(!minimized));
      editToggle.hidden = minimized;
      for (const task of backgroundTasks) {
        if (!task.active()) {
          task.pause();
          backgroundTasks.delete(task);
        } else if (minimized) task.pause();
        else task.resume();
      }
    }
    toolbar.append(editToggle, minimizeButton);
    status.before(toolbar, settings);
    updateMinimized();

    for (let index = 1; index <= 10; index++) {
      const row = document.createElement('div');
      const label = document.createElement('span');
      const editor = document.createElement('div');
      const savedEditor = document.createElement('div');
      savedEditor.hidden = true;
      editor.hidden = true;
      editors.push(editor);
      const name = document.createElement('input');
      name.type = 'text';
      name.maxLength = 80;
      const defaultName = 'パターン ' + index;
      name.value = patterns[index]?.name || defaultName;
      name.setAttribute('aria-label', defaultName + 'の名前');
      const saveName = () => name.value.trim() || defaultName;
      const switchButton = button('この配置に切替', () => run(() => apply(index)));
      const editButton = button('保存した武将を編集', () => { if (!busy) openSavedEditor(index, savedEditor); });
      const refresh = () => {
        const pattern = patterns[index];
        const title = pattern?.name || defaultName;
        const hasCards = Object.keys(pattern?.slots || {}).length > 0;
        switchButton.disabled = !hasCards;
        editButton.disabled = !pattern?.slots;
        switchButton.setAttribute('aria-label', title + 'に切替');
        label.textContent = ' ' + index + '. ' + title + (pattern?.slots ? ' ' : '（未保存） ');
      };
      refreshRows.push(refresh);
      refresh();
      editor.append(name,
        button('名前を保存', () => run(() => {
          const existing = patterns[index] || {slots: null};
          const pattern = {...existing, name: saveName()};
          storePattern(index, pattern);
          status.textContent = pattern.name + ' に名前を変更しました。';
        })),
        button('現在の配置を保存', () => run(async () => {
          const existing = patterns[index];
          if (existing?.slots && !confirmAction('「' + existing.name + '」の配置を上書きしますか？')) {
            status.textContent = '配置の保存をキャンセルしました。';
            return;
          }
          await save(index, saveName());
          closeEditor(savedEditor);
        })), editButton, savedEditor);
      row.className = 'sg-pattern';
      row.append(label, switchButton, editor);
      panel.append(row);
      if (readAddDraft()?.index === index && patterns[index]?.slots) {
        if (editToggle.getAttribute('aria-expanded') === 'false') editToggle.click();
        editor.hidden = false;
        openAddEditor(index, savedEditor);
      }
    }
    const bulkActions = document.createElement('p');
    bulkActions.append(button('全副将を解除', () => run(removeAll)));
    panel.append(bulkActions);
  }
})();
