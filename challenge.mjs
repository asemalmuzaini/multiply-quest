export const SELECTABLE_CHALLENGE_LEVELS = [5, 7];
export const CHALLENGE_LEVELS = [...SELECTABLE_CHALLENGE_LEVELS, 9];
const types = ['product', 'factor', 'divide', 'story', 'repair', 'sum', 'difference'];
const day = now => [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
const integer = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
export function challengeExpected(q) {
  if (q?.theme!==undefined&&!['sky','rescue','space','bridge'].includes(q.theme)) throw Error('Invalid mission theme');
  if (!q || !types.includes(q.type) || !integer(q.a, 2, 10) || !integer(q.b, 1, 10)) throw Error('Invalid challenge');
  if (q.type === 'factor' || q.type === 'divide') return q.b;
  if (q.type === 'story') {
    if (!integer(q.extra, 1, q.a * q.b - 1)) throw Error('Invalid story');
    return q.a * q.b - q.extra;
  }
  if (['sum', 'difference'].includes(q.type)) {
    if (!integer(q.c, 2, 10) || !integer(q.d, 1, 10)) throw Error('Invalid second fact');
    const value = q.a * q.b + (q.type === 'sum' ? 1 : -1) * q.c * q.d;
    if (!integer(value, 0, 200)) throw Error('Invalid two-step problem');
    return value;
  }
  if (q.type === 'repair' && (!integer(q.claim, 0, 110) || q.claim === q.a * q.b)) throw Error('Invalid robot claim');
  return q.a * q.b;
}
const fields = q => Object.fromEntries(['type', 'a', 'b', 'c', 'd', 'extra', 'claim', 'theme','context'].filter(k => q[k] !== undefined).map(k => [k, q[k]]));
export function challengeLevel(p) {
  const [lowest, highest] = SELECTABLE_CHALLENGE_LEVELS;
  const rounds = (p.challenge?.rounds || []).filter(round => round.complete !== false), last = rounds.at(-1);
  if (!last) return highest;
  const pair = rounds.slice(-2), scores = pair.map(round => challengeScore(round).independent);
  if (pair.length === 2 && pair.every(round => round.level === last.level)) {
    if (scores.every(score => score >= 9)) return highest;
    if (scores.every(score => score <= 4)) return Math.max(lowest, last.level - 2);
  }
  return Math.min(highest, last.level);
}
function shuffled(items, rng) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.min(i, Math.max(0, Math.floor(rng() * (i + 1)))); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
export function makeChallenge(p, level = challengeLevel(p), rng = Math.random) {
  if (!CHALLENGE_LEVELS.includes(level)) throw Error('Invalid level');
  const recent = (p.challenge?.rounds || []).slice(-2).flatMap(round => round.answers);
  const key = q => [Math.min(q.a, q.b), Math.max(q.a, q.b)].join('x');
  const used = new Set(), lastKeys = new Set(recent.map(key)), weak = new Set(recent.filter(q => q.helped || q.answer !== challengeExpected(q)).map(key));
  const pool = [];
  for (let a = 2; a <= 10; a++) for (let b = 2; b <= 10; b++) {
    const hard = a >= 6 && a <= 9 && b >= 4 && b <= 9;
    const easy = [2, 3, 4, 5, 10].includes(a);
    const weight = (level === 5 ? (easy ? 5 : 1) : level === 7 ? (hard ? 7 : 1) : (hard ? 12 : 1)) + (weak.has(key({a, b})) ? 3 : 0);
    pool.push({a, b, rank: rng() ** (1 / weight) - (lastKeys.has(key({a, b})) && !weak.has(key({a, b})) ? .25 : 0)});
  }
  pool.sort((a, b) => b.rank - a.rank);
  const deckTypes = level === 5 ? ['product', 'factor', 'divide', 'product', 'repair', 'product', 'factor', 'divide', 'story', 'sum'] : ['product', 'factor', 'divide', 'story', 'repair', 'product', 'factor', 'story', 'sum', 'difference'];
  const order = [...shuffled(deckTypes.slice(0, -1), rng), deckTypes.at(-1)];
  let previousTable = null;
  const tableCounts = new Map();
  const questions = order.map((type, index) => {
    const pick = pool.find(f => !used.has(key(f)) && f.a !== previousTable && (tableCounts.get(f.a) || 0) < 2) || pool.find(f => !used.has(key(f)));
    used.add(key(pick)); previousTable = pick.a; tableCounts.set(pick.a, (tableCounts.get(pick.a) || 0) + 1);
    const q = {type, a: pick.a, b: pick.b};
    if (type === 'story') q.extra = Math.max(1, Math.min(q.a * q.b - 1, 2 + Math.floor(rng() * (level === 9 ? 18 : 9))));
    if (type === 'repair') q.claim = q.a * q.b + (index % 2 ? q.a : -q.a);
    if (type === 'sum' || type === 'difference') {
      const options = pool.filter(f => f.a !== q.a && (type === 'sum' || f.a * f.b < q.a * q.b));
      const other = options[Math.min(options.length - 1, Math.floor(rng() * options.length))] || {a: 2, b: 1};
      q.c = other.a; q.d = other.b;
    }
    challengeExpected(q);
    return q;
  });
  return {level, questions};
}
export function challengeResult(q, answer, helped, elapsedMs, at = new Date()) {
  if (!integer(answer, 0, 999)) throw Error('Invalid answer');
  return {...fields(q), answer, helped: !!helped, elapsedMs: Math.max(0, Math.min(3600000, +elapsedMs || 0)), at: at.toISOString(), timingVersion: 2, expected: challengeExpected(q), correct: answer === challengeExpected(q), independent: !helped};
}
export function challengeScore(round) {
  const answers = round.answers || [];
  const correct = answers.filter(q => q.answer === challengeExpected(q)).length;
  const independent = answers.filter(q => !q.helped && q.answer === challengeExpected(q)).length;
  return {correct, independent, helped: answers.filter(q => q.helped).length, total: answers.length, stars: independent >= 9 ? 3 : independent >= 7 ? 2 : independent >= 5 ? 1 : 0};
}
export function validateChallenge(data) {
  if (!data || !Array.isArray(data.rounds) || data.rounds.length > 100) throw Error('Invalid challenge history');
  const ids = new Set();
  return {rounds: data.rounds.map(round => {
    if (typeof round.id !== 'string' || round.id.length > 120 || ids.has(round.id) || !CHALLENGE_LEVELS.includes(round.level) || !/^\d{4}-\d{2}-\d{2}$/.test(round.day) || Number.isNaN(Date.parse(round.day)) || !Array.isArray(round.answers) || (round.complete === false ? round.answers.length < 1 || round.answers.length > 10 : round.answers.length !== 10)) throw Error('Invalid challenge round');
    ids.add(round.id);
    return {id: round.id, day: round.day, level: round.level, ...(round.complete === false ? {complete: false} : {}), answers: round.answers.map(q => {
      challengeExpected(q);
      if (!integer(q.answer, 0, 999) || typeof q.helped !== 'boolean' || typeof q.elapsedMs !== 'number' || !Number.isFinite(q.elapsedMs) || q.elapsedMs < 0 || q.elapsedMs > 3600000 || typeof q.at !== 'string' || Number.isNaN(Date.parse(q.at))) throw Error('Invalid challenge answer');
      return {...fields(q), answer: q.answer, helped: q.helped, elapsedMs: q.elapsedMs, at: q.at, timingVersion: q.timingVersion === 2 ? 2 : 1};
    })};
  })};
}
export function saveChallengeAnswer(p, session, now = new Date()) {
  const round = validateChallenge({rounds: [{id: session.id, day: day(now), level: session.level, complete: false, answers: session.answers}]}).rounds[0];
  const previous = p.challenge?.rounds || [];
  if (previous.some(r => r.id === session.id && r.complete !== false)) return;
  p.challenge = {rounds: [...previous.filter(r => r.id !== session.id), round].slice(-100)};
}
export function finishChallenge(p, session, now = new Date()) {
  if (p.challenge?.rounds.some(round => round.id === session.id && round.complete !== false)) return {reward: 0, ...challengeScore(p.challenge.rounds.find(round => round.id === session.id))};
  const round = validateChallenge({rounds: [{id: session.id, day: day(now), level: session.level, answers: session.answers}]}).rounds[0];
  const score = challengeScore(round), rewardKey = 'challenge:' + day(now);
  p.challenge = {rounds: [...(p.challenge?.rounds || []).filter(r => r.id !== session.id), round].slice(-100)};
  const reward = p.ledger[rewardKey] ? 0 : score.independent * 2;
  p.ledger[rewardKey] = true; p.coins += reward;
  return {...score, reward};
}
export function challengeStats(p) {
  const rounds = (p.challenge?.rounds || []).filter(round => round.complete !== false);
  return {rounds: rounds.length, nextLevel: challengeLevel(p), last: rounds.at(-1) ? {...challengeScore(rounds.at(-1)), level: rounds.at(-1).level} : null, stars: rounds.reduce((sum, round) => sum + challengeScore(round).stars, 0)};
}
export function questionClock(now = () => performance.now()) {
  let total = 0, started = null;
  return {
    reset(active = true) { total = 0; started = active ? now() : null; },
    pause() { if (started !== null) { total += Math.max(0, now() - started); started = null; } },
    resume() { if (started === null) started = now(); },
    elapsed() { return Math.round(total + (started === null ? 0 : Math.max(0, now() - started))); }
  };
}
export function questionHistory(p) {
  const challengeIds = new Set((p.challenge?.rounds || []).map(round => round.id));
  const guided=(p.guide?.routes||[]).filter(r=>!challengeIds.has(r.id)).flatMap(r=>r.answers.map(q=>({...q,day:day(new Date(q.at)),type:q.context==='groups'?'plainStory':q.type,source:'guided',guideMode:r.mode})));
  const guidedIds=new Set(guided.map(q=>q.id));
  const regular = p.events.filter(q => !guidedIds.has(q.id)&&(!q.challengeRound || !challengeIds.has(q.challengeRound))).map(q => ({...q, type:q.guideType|| (q.kind === 'missing' ? 'factor' : q.kind === 'story' ? 'plainStory' : q.kind === 'model' ? 'model' : 'product'), helped: !q.independent, source: 'table'}));
  const arena = (p.challenge?.rounds || []).flatMap(round => round.answers.map(q => ({...q, day: round.day, independent: !q.helped, level: round.level, expected: challengeExpected(q), correct: q.answer === challengeExpected(q), source: 'challenge'})));
  return [...regular,...guided, ...arena].reverse().sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
export function median(values) { const a = [...values].sort((x, y) => x - y), m = Math.floor(a.length / 2); return a.length ? (a[m] + a[Math.floor((a.length - 1) / 2)]) / 2 : null; }
export function timingSummary(p) {
  const answers = questionHistory(p), grouped = new Map();
  for (const q of answers) {
    const key = `${q.a}×${q.b}:${q.type}`;
    if (!grouped.has(key)) grouped.set(key, {a: q.a, b: q.b, type: q.type, times: [], wrong: 0, helped: 0});
    const group = grouped.get(key); group.times.push(q.elapsedMs); group.wrong += !q.correct&&!q.skipped; group.helped += !!q.helped&&!q.skipped;
  }
  return {answers, medianMs: median(answers.map(q => q.elapsedMs)), groups: [...grouped.values()].map(g => ({...g, medianMs: median(g.times), maxMs: Math.max(...g.times), attempts: g.times.length})).sort((a, b) => b.wrong - a.wrong || b.helped - a.helped || b.medianMs - a.medianMs).slice(0, 6)};
}
