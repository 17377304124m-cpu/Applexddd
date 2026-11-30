const { test } = require('node:test');
const assert = require('node:assert/strict');
const { cards, scoreHand, remainingCards, calculateOdds, findOpposingThreats } = require('./Applexddd_德州工具_20261130_v1.0.js');

function parse(text) {
  return text.split(' ').map(label => cards.find(card => card.label === label).id);
}

test('A can play low in a straight but does not outrank a six-high straight', () => {
  const wheel = scoreHand(parse('A♠ 2♥ 3♥ 4♦ 5♣ 8♠ K♦'));
  const sixHigh = scoreHand(parse('2♠ 3♥ 4♦ 5♣ 6♥ K♠ A♦'));
  const threeOfAKind = scoreHand(parse('A♠ A♥ A♦ 8♣ 4♥ 3♠ 2♦'));
  assert.ok(sixHigh > wheel && wheel > threeOfAKind);
});

test('a higher available triple leads a full house and a second triple can supply the pair', () => {
  const acesOverKings = scoreHand(parse('A♠ A♥ A♦ K♣ K♥ K♠ 2♦'));
  assert.equal(acesOverKings, scoreHand(parse('A♠ A♥ A♦ K♣ K♥ 8♠ 2♦')));
  const kingsOverAces = scoreHand(parse('A♠ A♥ Q♦ K♣ K♥ K♠ 2♦'));
  assert.ok(acesOverKings > kingsOverAces);
});

test('flush comparison uses all five ranks and ignores suit as a tiebreaker', () => {
  const flush = scoreHand(parse('A♠ K♠ 9♠ 7♠ 4♠ 2♠ 10♦'));
  assert.equal(flush, scoreHand(parse('A♥ K♥ 9♥ 7♥ 4♥ 3♣ 2♦')));
  assert.ok(flush > scoreHand(parse('A♦ K♦ 9♦ 7♦ 3♦ 2♦ J♥')));
});

test('a third pair can provide the kicker when two pairs make the best hand', () => {
  const hand = scoreHand(parse('A♠ A♥ K♦ K♣ Q♥ Q♠ 2♦'));
  assert.equal(hand, scoreHand(parse('A♠ A♥ K♦ K♣ Q♥ 3♠ 2♦')));
  assert.ok(hand > scoreHand(parse('A♠ A♥ K♦ K♣ J♥ J♠ 2♦')));
});

test('remaining cards are all unique and exclude every entered card', () => {
  const known = parse('A♠ A♥ K♣');
  const unseen = remainingCards(known);
  assert.equal(new Set(unseen.map(card => card.id)).size, 49);
  assert.deepEqual(unseen.filter(card => known.includes(card.id)), []);
  assert.ok(unseen.some(card => card.label === 'A♣'));
});

test('a royal flush on the board ties with every possible river opponent hand', () => {
  assert.deepEqual(calculateOdds({ hand: parse('2♦ 3♣'), board: parse('A♠ K♠ Q♠ J♠ 10♠') }), {
    win: 0, tie: 990, loss: 0, total: 990, exact: true
  });
});

test('river enumeration counts both decisive wins and ties with a board straight', () => {
  assert.deepEqual(calculateOdds({ hand: parse('A♠ A♥'), board: parse('2♠ 3♣ 4♦ 5♥ 6♣') }), {
    win: 0, tie: 820, loss: 170, total: 990, exact: true
  });
});

test('a shared A-high flush has exact seven-opponent odds when any unseen heart beats it', () => {
  assert.deepEqual(calculateOdds({
    hand: parse('A♠ K♠'), board: parse('K♥ J♥ 2♥ 4♥ A♥'), opponents: 7
  }), { win: 0, tie: 6107086800, loss: 160764248160, total: 166871334960, exact: true });
});

test('multiplayer odds still simulate if two individually harmless cards can beat the board together', () => {
  const board = parse('7♥ 8♥ 9♥ Q♥ K♥');
  const cardsTogether = parse('5♥ 6♥');
  const boardScore = scoreHand(board);
  for (const card of cardsTogether) assert.equal(scoreHand([...board, card]), boardScore);
  assert.ok(scoreHand([...board, ...cardsTogether]) > boardScore);
  assert.equal(calculateOdds({ hand: parse('2♠ 3♠'), board, opponents: 2, trials: 20 }).exact, false);
});

test('the shared A-high flush loses only to hands containing any of eight unplayed hearts', () => {
  const hand = parse('A♠ K♠');
  const board = parse('K♥ J♥ 2♥ 4♥ A♥');
  const threats = findOpposingThreats(hand, board);
  assert.deepEqual(threats.singleCards, parse('Q♥ 10♥ 9♥ 8♥ 7♥ 6♥ 5♥ 3♥'));
  assert.equal(threats.singleCardHands, 324);
  assert.equal(threats.possibleHands, 990);
  assert.deepEqual(threats.pairedHands, []);
  assert.equal(threats.singleCardHands, calculateOdds({ hand, board }).loss);
});

test('paired threats list only hands that need both cards and exclude ties and blocked cards', () => {
  const hand = parse('2♠ 3♠');
  const board = parse('7♥ 8♥ 9♥ Q♥ K♥');
  const threats = findOpposingThreats(hand, board);
  assert.ok(threats.pairedHands.some(pair => pair.includes(parse('5♥')[0]) && pair.includes(parse('6♥')[0])));
  assert.ok(threats.pairedHands.every(pair => pair.every(card =>
    !threats.singleCards.includes(card) && ![...hand, ...board].includes(card))));
  assert.equal(threats.singleCardHands + threats.pairedHands.length, calculateOdds({ hand, board }).loss);

  const royal = findOpposingThreats(parse('2♦ 3♣'), parse('A♠ K♠ Q♠ J♠ 10♠'));
  assert.deepEqual(royal, { possibleHands: 990, singleCards: [], singleCardHands: 0, pairedHands: [] });
});

test('an incomplete board compares only existing five-card hands', () => {
  const hand = parse('A♥ K♥');
  assert.equal(findOpposingThreats(hand, parse('7♥ 8♥')), null);
  const flop = findOpposingThreats(hand, parse('7♥ 8♥ 9♥'));
  assert.equal(flop.possibleHands, 1081);
  assert.deepEqual(flop.singleCards, []);
  assert.ok(flop.pairedHands.some(pair => pair.includes(parse('5♥')[0]) && pair.includes(parse('6♥')[0])));
  const turn = findOpposingThreats(parse('7♥ 8♣'), parse('A♠ K♣ 5♦ 2♥'));
  assert.equal(turn.possibleHands, 1035);
  assert.ok(turn.singleCards.includes(parse('A♣')[0]));
});

test('turn enumeration visits each possible river and random opponent combination once', () => {
  assert.deepEqual(calculateOdds({ hand: parse('A♠ K♠'), board: parse('Q♠ J♠ 10♠ 2♥') }), {
    win: 45540, tie: 0, loss: 0, total: 45540, exact: true
  });
});

test('simulation uses the requested number of samples and pocket aces do worse against several opponents', () => {
  let seed = 0;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const hand = parse('A♠ A♥');
  const single = calculateOdds({ hand, opponents: 1, random });
  const multiple = calculateOdds({ hand, opponents: 5, random });
  assert.equal(single.exact, false);
  assert.equal(single.win + single.tie + single.loss, 10000);
  assert.equal(multiple.win + multiple.tie + multiple.loss, 10000);
  assert.ok(single.win > 8200 && single.win < 8700);
  assert.ok(multiple.win > 4500 && multiple.win < 5500);
});

test('duplicate cards cannot affect a calculation or silently change its deck', () => {
  assert.throws(() => calculateOdds({ hand: parse('A♠ A♥'), board: parse('A♠') }), RangeError);
});
