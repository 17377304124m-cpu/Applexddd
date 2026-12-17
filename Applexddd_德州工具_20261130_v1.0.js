(function () {
  'use strict';

  const suits = [
    { symbol: '♠', name: '黑桃', red: false },
    { symbol: '♥', name: '红桃', red: true },
    { symbol: '♣', name: '梅花', red: false },
    { symbol: '♦', name: '方块', red: true }
  ];
  const ranks = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'];
  const cards = suits.flatMap((suit, suitIndex) => ranks.map((rank, rankIndex) => ({
    id: suitIndex * 13 + 12 - rankIndex,
    suitIndex,
    label: rank + suit.symbol,
    name: suit.name + rank
  })));
  const cardsById = new Map(cards.map(card => [card.id, card]));

  function straightHigh(mask) {
    if (mask & (1 << 14)) mask |= 1 << 1;
    for (let high = 14; high >= 5; high--) {
      if (((mask >> (high - 4)) & 31) === 31) return high;
    }
    return 0;
  }

  // Store the hand category followed by up to five ordered tiebreakers.
  function encodeScore(category, first = 0, second = 0, third = 0, fourth = 0, fifth = 0) {
    return (category << 20) | (first << 16) | (second << 12) | (third << 8) | (fourth << 4) | fifth;
  }

  function scoreHand(hand) {
    const counts = new Uint8Array(15);
    const suitCounts = new Uint8Array(4);
    const suitMasks = new Uint16Array(4);
    let rankMask = 0;
    for (const card of hand) {
      const rank = card % 13 + 2;
      const suit = Math.floor(card / 13);
      counts[rank]++;
      suitCounts[suit]++;
      suitMasks[suit] |= 1 << rank;
      rankMask |= 1 << rank;
    }

    const flushSuit = suitCounts.findIndex(count => count >= 5);
    if (flushSuit !== -1) {
      const flushMask = suitMasks[flushSuit];
      const flushStraight = straightHigh(flushMask);
      if (flushStraight) return encodeScore(8, flushStraight);
      // Seven cards cannot contain both a flush and a full house or four of a kind.
      const flushRanks = [];
      for (let rank = 14; rank >= 2 && flushRanks.length < 5; rank--) {
        if (flushMask & (1 << rank)) flushRanks.push(rank);
      }
      return encodeScore(5, ...flushRanks);
    }

    const groups = [];
    const pairs = [];
    let four = 0;
    let three = 0;
    for (let rank = 14; rank >= 2; rank--) {
      if (counts[rank]) groups.push(rank);
      if (counts[rank] >= 2) pairs.push(rank);
      if (!three && counts[rank] === 3) three = rank;
      if (counts[rank] === 4) four = rank;
    }

    if (four) return encodeScore(7, four, groups.find(rank => rank !== four));
    const housePair = three && pairs.find(rank => rank !== three);
    if (housePair) return encodeScore(6, three, housePair);
    const straight = straightHigh(rankMask);
    if (straight) return encodeScore(4, straight);
    if (three) return encodeScore(3, three, ...groups.filter(rank => rank !== three).slice(0, 2));
    if (pairs.length >= 2) {
      const [high, low] = pairs;
      return encodeScore(2, high, low, groups.find(rank => rank !== high && rank !== low));
    }
    if (pairs.length === 1) return encodeScore(1, pairs[0], ...groups.filter(rank => rank !== pairs[0]).slice(0, 3));
    return encodeScore(0, ...groups.slice(0, 5));
  }

  function remainingCards(known) {
    const used = new Set(known);
    return cards.filter(card => !used.has(card.id));
  }

  function strongerSingleCards(board, unseen, targetScore) {
    return unseen.filter(card => scoreHand([...board, card]) > targetScore);
  }

  function combinations(cardCount, drawCount) {
    if (cardCount < drawCount) return 0;
    let count = 1;
    for (let drawn = 1; drawn <= drawCount; drawn++) {
      count = count * (cardCount - drawn + 1) / drawn;
    }
    return count;
  }

  function findOpposingThreats(hand, board) {
    if (board.length < 3) return null;

    const targetScore = scoreHand([...board, ...hand]);
    const unseen = remainingCards([...hand, ...board]).map(card => card.id);
    // With just three community cards, a single hole card cannot form a five-card hand.
    const singleCards = board.length >= 4 ? strongerSingleCards(board, unseen, targetScore) : [];
    const singleSet = new Set(singleCards);
    let singleCardHands = 0;
    const pairedHands = [];
    for (let first = 0; first < unseen.length - 1; first++) {
      for (let second = first + 1; second < unseen.length; second++) {
        const a = unseen[first], b = unseen[second];
        if (singleSet.has(a) || singleSet.has(b)) singleCardHands++;
        else if (scoreHand([...board, a, b]) > targetScore) pairedHands.push([a, b]);
      }
    }
    return { possibleHands: combinations(unseen.length, 2), singleCards, singleCardHands, pairedHands };
  }

  function calculateOdds({ hand, board = [], opponents = 1, trials = 10000, random = Math.random }) {
    const known = [...hand, ...board];
    if (hand.length !== 2 || board.length > 5 || !known.every(card => cardsById.has(card)) ||
        new Set(known).size !== known.length || !Number.isInteger(opponents) || opponents < 1 || opponents > 9 ||
        !Number.isInteger(trials) || trials < 1) {
      throw new RangeError('请检查手牌、公共牌和对手人数。');
    }

    const unseen = remainingCards(known).map(card => card.id);
    const missing = 5 - board.length;
    const exact = opponents === 1 && missing <= 1;
    const result = { win: 0, tie: 0, loss: 0, total: 0, exact };

    if (exact) {
      const scenarios = missing ? unseen : [null];
      for (const river of scenarios) {
        const community = river === null ? board : [...board, river];
        const ownScore = scoreHand([...community, ...hand]);
        for (let first = 0; first < unseen.length - 1; first++) {
          if (unseen[first] === river) continue;
          for (let second = first + 1; second < unseen.length; second++) {
            if (unseen[second] === river) continue;
            const otherScore = scoreHand([...community, unseen[first], unseen[second]]);
            result[ownScore > otherScore ? 'win' : ownScore === otherScore ? 'tie' : 'loss']++;
            result.total++;
          }
        }
      }
      return result;
    }

    if (missing === 0) {
      const boardScore = scoreHand(board);
      if (scoreHand([...board, ...hand]) === boardScore) {
        const threats = new Set(strongerSingleCards(board, unseen, boardScore));
        const safe = unseen.filter(card => !threats.has(card));
        const safePairsTie = safe.every((first, index) => safe.slice(index + 1).every(second =>
          scoreHand([...board, first, second]) === boardScore));
        if (safePairsTie) {
          // Every player can play the board. A tie occurs exactly when all dealt opponent cards are safe.
          const total = combinations(unseen.length, opponents * 2);
          const tie = combinations(safe.length, opponents * 2);
          return { win: 0, tie, loss: total - tie, total, exact: true };
        }
      }
    }

    const drawCount = missing + opponents * 2;
    for (let trial = 0; trial < trials; trial++) {
      // A partial Fisher–Yates shuffle draws every unseen card at most once per trial.
      for (let index = 0; index < drawCount; index++) {
        const pick = index + Math.floor(random() * (unseen.length - index));
        const card = unseen[index];
        unseen[index] = unseen[pick];
        unseen[pick] = card;
      }
      const community = [...board, ...unseen.slice(0, missing)];
      const ownScore = scoreHand([...community, ...hand]);
      let outcome = 'win';
      for (let index = missing; index < drawCount; index += 2) {
        const otherScore = scoreHand([...community, unseen[index], unseen[index + 1]]);
        if (ownScore < otherScore) {
          outcome = 'loss';
          break;
        }
        if (ownScore === otherScore) outcome = 'tie';
      }
      result[outcome]++;
    }
    result.total = trials;
    return result;
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { cards, scoreHand, remainingCards, calculateOdds, findOpposingThreats };
    return;
  }

  const host = document.querySelector('#tool-texas');
  if (!host) return;

  const slotLabels = ['手牌 1', '手牌 2', '翻牌 1', '翻牌 2', '翻牌 3', '转牌', '河牌'];
  const slotButtons = slotLabels.map((name, index) =>
    `<button type="button" class="btn texas-slot" data-slot="${index}" aria-label="${name}，未选择" aria-pressed="false">＋</button>`);
  const opponentOptions = Array.from({ length: 9 }, (_, index) => `<option value="${index + 1}">${index + 1} 人</option>`);
  host.innerHTML = `
    <section class="backup-card texas-panel" aria-labelledby="texas-calculator-heading">
      <h2 id="texas-calculator-heading" class="section-title">胜率计算</h2>
      <p class="texas-hint">先点牌位，再点下方牌面。公共牌留空时，由计算器随机补齐。</p>
      <div class="texas-slots">
        <div>
          <h3>我的手牌</h3>
          <div class="texas-slot-row">${slotButtons.slice(0, 2).join('')}</div>
        </div>
        <div>
          <h3>公共牌</h3>
          <div class="texas-slot-row">${slotButtons.slice(2).join('')}</div>
        </div>
      </div>
      <div class="texas-picker">
        <div class="texas-picker-header">
          <h3 id="texas-slot-heading"></h3>
          <button class="btn" type="button" data-texas-clear>清除此格</button>
        </div>
        <div class="texas-suits" role="group" aria-label="选择花色">
          ${suits.map((suit, index) => `<button class="btn" type="button" data-suit="${index}" data-red="${suit.red}" aria-pressed="false">${suit.symbol} ${suit.name}</button>`).join('')}
        </div>
        <div class="texas-cards" role="group" aria-label="选择牌面">
          ${cards.map(card => `<button class="btn texas-card" type="button" data-card="${card.id}" data-red="${suits[card.suitIndex].red}" aria-label="${card.name}">${card.label}</button>`).join('')}
        </div>
      </div>
      <div class="texas-actions">
        <label class="entry-field"><select>${opponentOptions.join('')}</select><span>随机对手人数</span></label>
        <button type="button" class="btn" data-texas-reset>清空牌面</button>
        <button type="button" class="btn primary" data-texas-calculate>计算胜率</button>
      </div>
      <div class="texas-result">
        <div role="status" aria-atomic="true">
          <dl class="texas-odds" hidden>
            <div><dt>胜率</dt><dd data-rate="win"></dd></div>
            <div><dt>平局率</dt><dd data-rate="tie"></dd></div>
            <div><dt>落败率</dt><dd data-rate="loss"></dd></div>
          </dl>
          <p class="texas-hint" data-texas-note>选满两张手牌后即可计算。</p>
        </div>
        <div class="texas-analysis" hidden>
          <h3>牌面分析</h3>
          <p data-texas-analysis></p>
          <p class="texas-method" data-texas-method></p>
          <section class="texas-threats" aria-labelledby="texas-threat-heading">
            <h4 id="texas-threat-heading"></h4>
            <p data-texas-threat-summary></p>
            <p class="texas-hint" data-texas-threat-context></p>
            <div class="texas-single-threats" hidden>
              <h5 data-texas-single-heading></h5>
              <p class="texas-hint">对手拿到其中任意一张就足够，另一张可搭配任一其他未录入的牌。</p>
              <ul class="texas-threat-list" data-texas-single-cards aria-label="单张就能反超的牌"></ul>
            </div>
            <details class="texas-paired-threats" hidden>
              <summary data-texas-paired-heading></summary>
              <ul class="texas-threat-list" data-texas-paired-cards tabindex="0" aria-label="需要两张配合的对手手牌组合"></ul>
            </details>
          </section>
        </div>
      </div>
    </section>
    <details class="backup-card texas-panel">
      <summary id="texas-remaining-heading">剩余牌 <span data-texas-count></span></summary>
      <p class="texas-hint">按花色列出尚未录入的牌，其中可能包括对手的手牌。</p>
      <dl class="texas-remaining"></dl>
    </details>
    <details class="backup-card texas-panel">
      <summary>德州规则与牌型</summary>
      <ol class="texas-rules">
        <li><strong>发手牌。</strong>通常先下小盲与大盲，再给每人发两张面朝下的手牌，进行翻牌前一轮下注。</li>
        <li><strong>发公共牌。</strong>翻牌一次发三张，转牌和河牌各发一张。每次发出公共牌后各进行一轮下注。</li>
        <li><strong>摊牌。</strong>至少两人留到摊牌时，从自己的两张手牌和五张公共牌中取最强的五张，手牌可用零张、一张或两张。先比牌型，再按该牌型的关键点数和踢脚牌比大小。五张的比较结果完全相同则平分底池，花色无高低。若其他人全部弃牌，最后留下的人直接获胜。</li>
      </ol>
      <h3 class="texas-rank-heading">牌型从强到弱</h3>
      <dl class="texas-rankings">
        <div><dt>皇家同花顺</dt><dd>同花色的 10、J、Q、K、A。</dd></div>
        <div><dt>同花顺</dt><dd>五张同花色的连续牌。</dd></div>
        <div><dt>四条</dt><dd>四张点数相同的牌。</dd></div>
        <div><dt>葫芦</dt><dd>三张相同点数加一对。</dd></div>
        <div><dt>同花</dt><dd>五张同花色的牌。</dd></div>
        <div><dt>顺子</dt><dd>五张连续点数的牌，A 可作为 A、2、3、4、5 的低牌。</dd></div>
        <div><dt>三条</dt><dd>三张点数相同的牌。</dd></div>
        <div><dt>两对</dt><dd>两组点数不同的对子。</dd></div>
        <div><dt>一对</dt><dd>两张点数相同的牌。</dd></div>
        <div><dt>高牌</dt><dd>不成以上牌型，从最大的一张开始比较。</dd></div>
      </dl>
      <p class="texas-hint">规则参考 <a href="https://www.wsop.com/pdfs/2012/2012-Live-Action-Rules.pdf#page=8" target="_blank" rel="noopener noreferrer">WSOP 德州扑克规则</a>及 <a href="https://www.pokerstars.com/poker/games/rules/hand-rankings/" target="_blank" rel="noopener noreferrer">PokerStars 牌型说明</a>。</p>
    </details>`;

  const slots = Array(slotLabels.length).fill(null);
  let activeSlot = 0;
  let selectedSuit = 0;
  const slotNodes = [...host.querySelectorAll('[data-slot]')];
  const suitNodes = [...host.querySelectorAll('[data-suit]')];
  const cardNodes = [...host.querySelectorAll('[data-card]')];
  const slotHeading = host.querySelector('#texas-slot-heading');
  const clear = host.querySelector('[data-texas-clear]');
  const reset = host.querySelector('[data-texas-reset]');
  const calculate = host.querySelector('[data-texas-calculate]');
  const select = host.querySelector('select');
  const odds = host.querySelector('.texas-odds');
  const note = host.querySelector('[data-texas-note]');
  const analysis = host.querySelector('.texas-analysis');
  const analysisText = host.querySelector('[data-texas-analysis]');
  const method = host.querySelector('[data-texas-method]');
  const threatSummary = host.querySelector('[data-texas-threat-summary]');
  const threatContext = host.querySelector('[data-texas-threat-context]');
  const singleThreats = host.querySelector('.texas-single-threats');
  const pairedThreats = host.querySelector('.texas-paired-threats');
  const remaining = host.querySelector('.texas-remaining');
  const remainingCount = host.querySelector('[data-texas-count]');
  const rates = [...host.querySelectorAll('[data-rate]')];
  const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 2 });

  function describeHand(hand, board, result) {
    if (board.length < 3) {
      const [first, second] = hand.map(card => cardsById.get(card));
      const pair = hand[0] % 13 === hand[1] % 13;
      const suited = first.suitIndex === second.suitIndex;
      const start = pair ? '口袋对子' : suited ? '同花起手牌' : '不同花色的起手牌';
      return `${first.label}、${second.label} 是${start}。目前还没有足够的公共牌组成五张牌型。`;
    }

    const score = scoreHand([...hand, ...board]);
    const top = ranks[14 - ((score >> 16) & 15)];
    const next = ranks[14 - ((score >> 12) & 15)];
    const names = [
      `${top} 高牌`, `一对 ${top}`, `两对（${top} 和 ${next}）`, `三条 ${top}`, `${top} 高顺子`,
      `${top} 高同花`, `葫芦（${top} 三条带 ${next} 一对）`, `四条 ${top}`,
      top === 'A' ? '皇家同花顺' : `${top} 高同花顺`
    ];
    const best = names[score >> 20];
    if (board.length < 5) {
      return `当前最佳牌型是${best}。还有 ${5 - board.length} 张公共牌待补，你和对手的牌型都可能变化。`;
    }
    if (score !== scoreHand(board)) {
      const usesOne = hand.some(card => scoreHand([...board, card]) === score);
      return `你的最佳牌型是${best}，其中用到了${usesOne ? '一张' : '两张'}手牌。`;
    }

    const shared = `你的最佳牌型是公共牌上的${best}，手牌没有提升牌力。`;
    if (result.exact && result.loss === 0) return `${shared}所有对手都能用这五张牌打平。`;
    const unseen = remainingCards([...hand, ...board]).map(card => card.id);
    const threats = strongerSingleCards(board, unseen, score);
    if (!threats.length) return `${shared}对手要组合使用两张手牌，才有机会超过这五张牌。`;
    const threatSuit = cardsById.get(threats[0]).suitIndex;
    const sameSuit = threats.every(card => cardsById.get(card).suitIndex === threatSuit);
    const threatName = sameSuit ? suits[threatSuit].name : '牌';
    return `${shared}有 ${threats.length} 张${threatName}能让对手只用一张手牌就超过你。`;
  }

  function showResult(result, hand, board, opponents) {
    odds.hidden = !result;
    analysis.hidden = !result;
    note.hidden = Boolean(result);
    if (!result) {
      note.textContent = slots.slice(0, 2).includes(null) ? '选满两张手牌后即可计算。' : '选好牌面后，计算摊牌时的三种结果。';
      return;
    }
    for (const rate of rates) rate.textContent = percent.format(result[rate.dataset.rate] / result.total);
    const sample = result.total.toLocaleString('zh-CN');
    analysisText.textContent = describeHand(hand, board, result);
    const calculation = result.exact ? '精确计算' : `模拟 ${sample} 局`;
    method.textContent = `${calculation} · ${opponents} 名随机对手 · 胜率按独赢计算`;

    const threats = findOpposingThreats(hand, board);
    const complete = board.length === 5;
    host.querySelector('#texas-threat-heading').textContent = complete ? '会让你落败的对手手牌' : '当前牌面领先你的对手手牌';
    singleThreats.hidden = !threats?.singleCards.length;
    pairedThreats.hidden = !threats?.pairedHands.length;
    pairedThreats.open = false;
    threatContext.hidden = !threats;
    if (!threats) {
      threatSummary.textContent = '至少录入三张公共牌后，才能比较双方当前的五张牌型。';
      return;
    }
    const total = threats.singleCardHands + threats.pairedHands.length;
    threatSummary.textContent = total
      ? `剩余牌可组成 ${threats.possibleHands.toLocaleString('zh-CN')} 种对手手牌，其中 ${total} 种牌力高于你。`
      : '剩余牌里没有对手手牌组合的牌力高于你。';
    threatContext.textContent = complete
      ? (total ? '若任一对手拿到所列组合，你在摊牌时就会落败。' : '对手只能落后或打平。')
      : `这里按已录入的公共牌比较。还有 ${5 - board.length} 张公共牌待补，最终摊牌时可能出现变化。`;

    const cardMark = id => {
      const card = cardsById.get(id);
      return `<span data-red="${suits[card.suitIndex].red}" title="${card.name}">${card.label}</span>`;
    };
    if (!singleThreats.hidden) {
      singleThreats.querySelector('[data-texas-single-heading]').textContent =
        `单张就能反超 · ${threats.singleCards.length} 张，覆盖 ${threats.singleCardHands} 种手牌`;
      singleThreats.querySelector('[data-texas-single-cards]').innerHTML =
        threats.singleCards.map(card => `<li>${cardMark(card)}</li>`).join('');
    }
    if (!pairedThreats.hidden) {
      pairedThreats.querySelector('[data-texas-paired-heading]').textContent = `查看需要两张配合的 ${threats.pairedHands.length} 种手牌`;
      pairedThreats.querySelector('[data-texas-paired-cards]').innerHTML =
        threats.pairedHands.map(pair => `<li>${pair.map(cardMark).join(' ')}</li>`).join('');
    }
  }

  function renderPicker() {
    const used = new Set(slots.filter(card => card !== null));
    slotHeading.textContent = '正在选择' + slotLabels[activeSlot];
    clear.disabled = slots[activeSlot] === null;
    reset.disabled = used.size === 0;
    calculate.disabled = slots.slice(0, 2).includes(null);
    for (const [index, button] of slotNodes.entries()) {
      const card = cardsById.get(slots[index]);
      button.setAttribute('aria-pressed', String(index === activeSlot));
      button.setAttribute('aria-label', `${slotLabels[index]}，${card?.name ?? '未选择'}`);
      button.textContent = card?.label ?? '＋';
      button.dataset.red = String(card ? suits[card.suitIndex].red : false);
    }
    for (const [index, button] of suitNodes.entries()) {
      button.setAttribute('aria-pressed', String(index === selectedSuit));
    }
    for (const [index, button] of cardNodes.entries()) {
      const card = cards[index];
      const occupied = used.has(card.id) && slots[activeSlot] !== card.id;
      button.hidden = card.suitIndex !== selectedSuit;
      button.setAttribute('aria-disabled', String(occupied));
      button.setAttribute('aria-label', occupied ? card.name + '，已占用' : card.name);
      button.setAttribute('aria-pressed', String(slots[activeSlot] === card.id));
    }
    const unseen = remainingCards(used);
    remainingCount.textContent = `${unseen.length} 张`;
    remaining.innerHTML = suits.map((suit, index) => {
      const available = unseen.filter(card => card.suitIndex === index);
      const labels = available.map(card => `<span>${card.label}</span>`).join('');
      return `<div><dt data-red="${suit.red}">${suit.name} ${available.length} 张</dt><dd data-red="${suit.red}">${labels || '无'}</dd></div>`;
    }).join('');
  }

  host.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-slot')) {
      activeSlot = Number(button.dataset.slot);
      const card = cardsById.get(slots[activeSlot]);
      if (card) selectedSuit = card.suitIndex;
      renderPicker();
    } else if (button.hasAttribute('data-suit')) {
      selectedSuit = Number(button.dataset.suit);
      renderPicker();
    } else if (button.hasAttribute('data-card') && button.getAttribute('aria-disabled') !== 'true') {
      const id = Number(button.dataset.card);
      if (slots[activeSlot] === id) return;
      slots[activeSlot] = id;
      const next = slots.findIndex((card, index) => card === null && index > activeSlot);
      const firstEmpty = slots.indexOf(null);
      if (next !== -1) activeSlot = next;
      else if (firstEmpty !== -1) activeSlot = firstEmpty;
      renderPicker();
      showResult(null);
    } else if (button === clear) {
      slots[activeSlot] = null;
      renderPicker();
      showResult(null);
      slotNodes[activeSlot].focus();
    } else if (button === reset) {
      slots.fill(null);
      activeSlot = 0;
      selectedSuit = 0;
      renderPicker();
      showResult(null);
      slotNodes[0].focus();
    } else if (button === calculate) {
      const hand = slots.slice(0, 2);
      const board = slots.slice(2).filter(card => card !== null);
      const opponents = Number(select.value);
      showResult(calculateOdds({ hand, board, opponents }), hand, board, opponents);
    }
  });
  select.addEventListener('change', () => showResult(null));
  renderPicker();
})();
