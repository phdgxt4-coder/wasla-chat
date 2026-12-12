'use strict';
const { randomInt, randomBytes } = require('node:crypto');
const POINTS = [100, 200, 300, 500, 1000, 2000, 4000, 8000, 16000, 32000, 64000, 125000, 250000, 500000, 1000000];
const QUESTION_MS = 30000;
const REVEAL_MS = 3500;
const LIFELINES = ['half', 'audience', 'swap'];
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function shuffle(items, pick = randomInt) {
  const output = [...items];
  for (let i = output.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [output[i], output[j]] = [output[j], output[i]];
  }
  return output;
}
function difficulty(index) { return Math.floor(index / 5) + 1; }
function chooseDeck(bank, pick) {
  return [1, 2, 3].flatMap(tier => {
    const candidates = shuffle(bank.filter(entry => entry.difficulty === tier), pick);
    if (candidates.length < 6) throw Error('Question tier needs at least six distinct entries');
    const selected = [];
    const perCategory = new Map();
    for (const q of candidates) {
      if ((perCategory.get(q.category) || 0) >= 2) continue;
      selected.push(q);
      perCategory.set(q.category, (perCategory.get(q.category) || 0) + 1);
      if (selected.length === 5) return selected;
    }
    return [...selected, ...candidates.filter(q => !selected.includes(q))].slice(0, 5);
  });
}
function makeQuestion(entry, pick) {
  const order = shuffle([0, 1, 2, 3], pick);
  return { token: randomBytes(12).toString('hex'), entry, choices: order.map(i => entry.choices[i]), correct: order.indexOf(entry.answer) };
}
function makePlayer(user, bot = false) {
  return { id: user.id, name: user.name || user.username, bot, points: 0, correct: 0, used: new Set(), removed: [], poll: null, answer: null };
}
function newMatch(code, mode, user, now, bank, pick = randomInt) {
  return { code, mode, players: [makePlayer(user)], hostId: user.id, bank, pick, deck: chooseDeck(bank, pick), usedQuestions: new Set(), phase: 'lobby', index: 0, updatedAt: now };
}
function addOpponent(game, user) {
  if (game.mode !== 'duel' || game.phase !== 'lobby' || game.players.length !== 1 || user.id === game.hostId) return false;
  game.players.push(makePlayer(user));
  return true;
}
function openQuestion(game, entry, at) {
  game.q = makeQuestion(entry, game.pick);
  game.usedQuestions.add(entry.id);
  game.phase = 'question';
  game.openedAt = at;
  game.deadlineAt = at + QUESTION_MS;
  for (const p of game.players) {
    p.answer = null;
    p.removed = [];
    p.poll = null;
    if (p.bot) {
      const chance = [72, 55, 36][difficulty(game.index) - 1];
      const correct = game.pick(100) < chance;
      const others = [0, 1, 2, 3].filter(i => i !== game.q.correct);
      p.plan = { at: at + 3600 + game.pick(12500), choice: correct ? game.q.correct : others[game.pick(others.length)] };
    }
  }
}
function start(game, id, withBot, now) {
  if (game.hostId !== id) return 'not_host';
  if (game.phase !== 'lobby') return 'already_started';
  if (game.mode === 'duel' && game.players.length < 2) {
    if (!withBot) return 'waiting_for_opponent';
    game.players.push(makePlayer({ id: 'bot', name: ['نور', 'كريم', 'ياسمين', 'زياد'][game.pick(4)] }, true));
  }
  openQuestion(game, game.deck[0], now);
  game.updatedAt = now;
  return null;
}
function reveal(game, now) {
  game.phase = 'reveal';
  game.revealUntilAt = now + REVEAL_MS;
  for (const p of game.players) {
    if (p.answer?.choice === game.q.correct) {
      p.correct++;
      p.points += POINTS[game.index];
      if (game.mode === 'duel') {
        // Small tie-breaker. Only the server clock is accepted.
        p.points += Math.floor(POINTS[game.index] * .05 * Math.max(0, game.deadlineAt - p.answer.at) / QUESTION_MS);
      }
    } else if (game.mode === 'solo') {
      p.points = game.index >= 10 ? POINTS[9] : game.index >= 5 ? POINTS[4] : 0;
    }
  }
  game.lastCorrect = game.players[0].answer?.choice === game.q.correct;
  if (game.mode === 'solo' && game.lastCorrect) game.players[0].points = POINTS[game.index];
}
function tick(game, now) {
  // After a disconnected interval, finish the current question, then wait for reconnect rather than burning through unseen questions.
  if (game.phase === 'reveal' && now >= game.revealUntilAt) {
    if (game.index === POINTS.length - 1 || (game.mode === 'solo' && !game.lastCorrect)) {
      game.phase = 'done'; game.reason = game.mode === 'solo' && !game.lastCorrect ? 'miss' : 'complete';
    } else { game.index++; openQuestion(game, game.deck[game.index], now); }
  }
  if (game.phase !== 'question') return;
  for (const p of game.players) {
    if (p.bot && p.plan && !p.answer && now >= p.plan.at && p.plan.at < game.deadlineAt) p.answer = { choice: p.plan.choice, at: p.plan.at };
  }
  if (now >= game.deadlineAt || game.players.every(p => p.answer)) reveal(game, now);
}
function locate(game, id) { return game.players.find(p => !p.bot && p.id === id); }
function act(game, id, input, now) {
  const p = locate(game, id);
  if (!p) return 'not_in_room';
  tick(game, now);
  if (game.phase !== 'question' || game.q.token !== input.token) return 'question_closed';
  if (p.answer) return 'already_answered';
  if (input.type === 'answer') {
    if (!Number.isInteger(input.choice) || input.choice < 0 || input.choice > 3 || p.removed.includes(input.choice)) return 'bad_choice';
    p.answer = { choice: input.choice, at: now };
    tick(game, now);
  } else if (input.type === 'leave' && game.mode === 'solo') {
    game.phase = 'done'; game.reason = 'walk';
  } else if (LIFELINES.includes(input.type)) {
    if (p.used.has(input.type)) return 'used_lifeline';
    if (input.type === 'half') {
      p.removed = shuffle([0, 1, 2, 3].filter(i => i !== game.q.correct), game.pick).slice(0, 2);
    } else if (input.type === 'audience') {
      const eligible = [0, 1, 2, 3].filter(i => !p.removed.includes(i));
      const winner = game.pick(100) < 65 ? game.q.correct : eligible[game.pick(eligible.length)];
      const weights = Array.from({ length: 4 }, (_, i) => i === winner ? 52 + game.pick(20) : eligible.includes(i) ? 8 + game.pick(16) : 0);
      const sum = weights.reduce((a, b) => a + b, 0);
      p.poll = weights.map(n => Math.floor(n * 100 / sum));
      p.poll[winner] += 100 - p.poll.reduce((a, b) => a + b, 0);
    } else {
      if (game.mode !== 'solo') return 'solo_only';
      const reserved = new Set(game.deck.map(q => q.id));
      const options = game.bank.filter(q => q.difficulty === difficulty(game.index) && !game.usedQuestions.has(q.id) && !reserved.has(q.id));
      if (!options.length) return 'no_replacement';
      openQuestion(game, options[game.pick(options.length)], now);
    }
    p.used.add(input.type);
  } else return 'bad_action';
  game.updatedAt = now;
  return null;
}
function view(game, id, now) {
  const p = locate(game, id);
  const showing = game.phase === 'question' || game.phase === 'reveal';
  const revealed = game.phase === 'reveal';
  const players = game.players.map(q => ({ name: q.name, bot: q.bot, self: q === p, locked: !!q.answer, points: q.points, correctCount: q.correct }));
  return {
    code: game.code, mode: game.mode, phase: game.phase, host: game.hostId === id, players,
    number: game.index + 1, points: POINTS[game.index], ladder: POINTS,
    leftMs: showing ? Math.max(0, (revealed ? game.revealUntilAt : game.deadlineAt) - now) : null,
    question: showing ? { token: game.q.token, prompt: game.q.entry.prompt, category: game.q.entry.category, choices: game.q.choices } : null,
    answer: showing ? p?.answer?.choice ?? null : null,
    used: p ? [...p.used] : [], removed: p?.removed || [], audience: p?.poll || null,
    ...(revealed ? { correct: game.q.correct, answers: game.players.map(q => q.answer?.choice ?? null) } : {}),
    ...(game.phase === 'done' ? { reason: game.reason, forfeited: game.reason === 'forfeit' ? game.forfeitedBy === id : false } : {}),
  };
}
function makeCode(matches) {
  for (let tries = 0; tries < 10; tries++) {
    const code = Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    if (!matches.has(code)) return code;
  }
  return null;
}
module.exports = { POINTS, QUESTION_MS, REVEAL_MS, newMatch, addOpponent, start, tick, act, view, locate, makeCode };
