#!/usr/bin/env node
// Privremena skripta: dopunjava ishode i rezultate za dnevne predloge preko API-Football.
// API ključ dolazi samo iz GitHub tajne API_FOOTBALL_KEY (env), ne upisuje se u kod.
import { writeFile } from 'node:fs/promises';

const SUPA_URL = 'https://eglkpdgqryvchfkpswpt.supabase.co';
const SUPA_KEY = 'sb_publishable_L3Hw821n42dZTnAECJgcQQ_WD4NmLhE';
const API_KEY = String(process.env.API_FOOTBALL_KEY || '').trim();
const API_BASE = 'https://v3.football.api-sports.io';
const TZ = 'Europe/Belgrade';

const norm = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/&/g, ' and ').replace(/['\u2019`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const STOP = new Set(['fc', 'cf', 'sc', 'afc', 'club', 'football', 'soccer', 'cd', 'ac', 'fk', 'sk', 'if', 'bk', 'nk', 'sv', 'tsv', 'vfb', 'fsv']);
const ALIAS = { q: 'quay', qpr: 'queens park rangers', boro: 'borough', utd: 'united' };
function tokens(name) {
  return norm(name).split(' ').filter(Boolean).map((t) => ALIAS[t] || t).filter((t) => !STOP.has(t));
}
function nameScore(a, b) {
  const na = norm(a), nb = norm(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ta = tokens(a), tb = tokens(b);
  if (!ta.length || !tb.length) return 0;
  const ca = ta.join(''), cb = tb.join('');
  if (ca === cb) return 0.99;
  if (ca.length >= 5 && cb.length >= 5 && (ca.includes(cb) || cb.includes(ca))) {
    return 0.9 + 0.08 * (Math.min(ca.length, cb.length) / Math.max(ca.length, cb.length));
  }
  const short = ta.length <= tb.length ? ta : tb;
  const long = ta.length <= tb.length ? tb : ta;
  const used = new Set();
  let matched = 0;
  short.forEach((t) => {
    let idx = -1;
    for (let i = 0; i < long.length; i++) {
      if (used.has(i)) continue;
      const x = long[i];
      if (x === t || (t.length >= 4 && x.startsWith(t)) || (x.length >= 4 && t.startsWith(x))) { idx = i; break; }
    }
    if (idx >= 0) { used.add(idx); matched++; }
  });
  if (!matched) return 0;
  return 0.75 * (matched / short.length) + 0.25 * (matched / long.length);
}

function belgradeDateOf(iso) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(iso));
  const pick = (t) => (parts.find((p) => p.type === t) || {}).value || '';
  return pick('year') + '-' + pick('month') + '-' + pick('day');
}

async function supa(path, opts = {}) {
  const res = await fetch(SUPA_URL + path, {
    method: opts.method || 'GET',
    headers: {
      apikey: SUPA_KEY, Authorization: 'Bearer ' + SUPA_KEY,
      'Content-Type': 'application/json'
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
  });
  const text = await res.text();
  if (!res.ok) throw new Error('Supabase ' + res.status + ' ' + text.slice(0, 200));
  return text ? JSON.parse(text) : null;
}

async function apiGet(query, calls) {
  calls.n += 1;
  const res = await fetch(API_BASE + '/' + query, {
    headers: { 'x-apisports-key': API_KEY, Accept: 'application/json' }
  });
  if (!res.ok) throw new Error('API-Football HTTP ' + res.status);
  const data = await res.json();
  const errs = data && data.errors;
  let list = [];
  if (Array.isArray(errs)) list = errs.map(String);
  else if (errs && typeof errs === 'object') list = Object.values(errs).map(String);
  if (list.filter(Boolean).length) throw new Error('API-Football: ' + list.filter(Boolean).join('; '));
  return data;
}

function marketResult(part, r) {
  const fh = r.fh, fa = r.fa;
  if (fh == null || fa == null) return null;
  const hasHt = r.hh != null && r.ha != null;
  const tot = fh + fa;
  switch (part) {
    case '1': return fh > fa;
    case 'X': return fh === fa;
    case '2': return fh < fa;
    case '1X': return fh >= fa;
    case 'X2': return fa >= fh;
    case '12': return fh !== fa;
    case 'GG': return fh > 0 && fa > 0;
    case '3+': return tot >= 3;
    case '4+': return tot >= 4;
    case '5+': return tot >= 5;
    case 'U25': return tot <= 2;
    case 'HTFT:1/1': return hasHt ? (r.hh > r.ha && fh > fa) : null;
    case 'HTFT:2/2': return hasHt ? (r.hh < r.ha && fh < fa) : null;
    case 'HTFT:1/2': return hasHt ? (r.hh > r.ha && fh < fa) : null;
    case 'HTFT:2/1': return hasHt ? (r.hh < r.ha && fh > fa) : null;
    case 'HTFT:X/1': return hasHt ? (r.hh === r.ha && fh > fa) : null;
    case 'HTFT:X/2': return hasHt ? (r.hh === r.ha && fh < fa) : null;
    case 'HTFT:X/X': return hasHt ? (r.hh === r.ha && fh === fa) : null;
    case 'H1GG': return hasHt ? (r.hh > 0 && r.ha > 0) : null;
    case 'H2GG': return hasHt ? ((fh - r.hh) > 0 && (fa - r.ha) > 0) : null;
    case 'H1_05': return hasHt ? (r.hh + r.ha >= 1) : null;
    default: return null;
  }
}
function outcomeFromParts(parts, r) {
  let lost = false, unknown = false;
  (parts || []).forEach((p) => {
    const v = marketResult(p, r);
    if (v === false) lost = true;
    else if (v === null) unknown = true;
  });
  return lost ? 'gubitak' : unknown ? 'vraceno' : 'dobitak';
}
function legsOutcomeFromLegs(list) {
  if (!list || !list.length) return 'na cekanju';
  if (list.some((v) => v === 'gubitak')) return 'gubitak';
  if (list.some((v) => v === 'na cekanju')) return 'na cekanju';
  if (list.some((v) => v === 'vraceno')) return 'vraceno';
  return 'dobitak';
}

const isFinished = (s) => s === 'FT' || s === 'AET' || s === 'PEN';
const isYouth = (f) => /U(17|18|19|20|21|23)|youth|reserve|women|femin/i.test(
  [f.home, f.away, f.league].join(' '));

function matchFixture(match, fixtures) {
  if (!match) return null;
  const scored = fixtures
    .filter((f) => f.localDate === String(match.date || '').slice(0, 10))
    .filter((f) => !isYouth(f))
    .map((f) => {
      const direct = (nameScore(match.home, f.home) + nameScore(match.away, f.away)) / 2;
      const swapped = (nameScore(match.home, f.away) + nameScore(match.away, f.home)) / 2;
      const score = Math.max(direct, swapped);
      const exact = norm(match.home) === norm(f.home) && norm(match.away) === norm(f.away);
      return { f, score, exact };
    })
    .filter((x) => x.score >= 0.72)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return null;
  const top = scored[0];
  if (!top.exact && scored.length > 1 && top.score < 0.95 && top.score - scored[1].score < 0.05) {
    return { ambiguous: true, candidates: scored.slice(0, 3) };
  }
  return top;
}

function fixtureFromApi(item, localDate) {
  const ft = (item.score && item.score.fulltime) || {};
  const ht = (item.score && item.score.halftime) || {};
  const fh = ft.home != null ? Number(ft.home) : (item.goals.home != null ? Number(item.goals.home) : null);
  const fa = ft.away != null ? Number(ft.away) : (item.goals.away != null ? Number(item.goals.away) : null);
  const hh = ht.home != null ? Number(ht.home) : null;
  const ha = ht.away != null ? Number(ht.away) : null;
  return {
    id: item.fixture && item.fixture.id,
    localDate,
    status: item.fixture && item.fixture.status ? item.fixture.status.short : '',
    home: item.teams && item.teams.home ? item.teams.home.name : '',
    away: item.teams && item.teams.away ? item.teams.away.name : '',
    league: item.league ? [item.league.country, item.league.name].filter(Boolean).join(' - ') : '',
    fh, fa, hh, ha
  };
}

function scoreStr(r) {
  if (!r || r.fh == null || r.fa == null) return null;
  return r.fh + ':' + r.fa;
}

function collectMatches(offers) {
  const map = new Map();
  const add = (tip) => {
    if (!tip || tip.none) return;
    if (tip.match) map.set(tip.match.date + '|' + tip.match.home + '|' + tip.match.away, tip.match);
    (tip.legs || []).forEach((leg) => {
      if (leg && leg.match) map.set(leg.match.date + '|' + leg.match.home + '|' + leg.match.away, leg.match);
    });
  };
  offers.forEach((o) => {
    add(o.single_tip); add(o.morning_tip); add(o.afternoon_tip);
    add(o.ht_goal_tip); add(o.standard_ticket); add(o.ludi_ticket);
  });
  return Array.from(map.values());
}

async function main() {
  if (!API_KEY) throw new Error('API_FOOTBALL_KEY nije podešen');
  const calls = { n: 0 };
  const offers = await supa('/rest/v1/daily_offers?select=*&order=offer_date.asc');
  const matches = collectMatches(offers);
  const dates = Array.from(new Set(matches.map((m) => String(m.date || '').slice(0, 10)).filter(Boolean))).sort();

  const allFixtures = [];
  const apiDates = {};
  for (const date of dates) {
    try {
      const data = await apiGet('fixtures?date=' + date + '&timezone=' + encodeURIComponent(TZ), calls);
      const rows = Array.isArray(data.response) ? data.response : [];
      apiDates[date] = rows.length;
      rows.forEach((item) => {
        const iso = item.fixture && item.fixture.date;
        const localDate = iso ? belgradeDateOf(iso) : date;
        allFixtures.push(fixtureFromApi(item, localDate));
      });
    } catch (err) {
      apiDates[date] = 'ERROR: ' + (err && err.message ? err.message : String(err));
    }
  }

  const matchCache = new Map();
  const report = { generated_at: new Date().toISOString(), calls: calls.n, api_dates: apiDates, matches: [], updated: [] };
  function resolveMatch(m) {
    const key = m.date + '|' + m.home + '|' + m.away;
    if (matchCache.has(key)) return matchCache.get(key);
    let result = matchFixture(m, allFixtures);
    const entry = { date: m.date, home: m.home, away: m.away, time: m.time || '' };
    if (!result) {
      entry.status = 'no_match';
      result = null;
    } else if (result.ambiguous) {
      entry.status = 'ambiguous';
      entry.candidates = result.candidates.map((c) => ({
        score: Math.round(c.score * 1000) / 1000, home: c.f.home, away: c.f.away,
        league: c.f.league, status: c.f.status, score_ft: scoreStr(c.f)
      }));
      result = null;
    } else {
      entry.status = result.f.status;
      entry.api = result.f.home + ' - ' + result.f.away;
      entry.league = result.f.league;
      entry.match_score = Math.round(result.score * 1000) / 1000;
      entry.score = scoreStr(result.f);
      if (!isFinished(result.f.status) || result.f.fh == null || result.f.fa == null) {
        entry.usable = false;
        result = null;
      } else {
        entry.usable = true;
        result = result.f;
      }
    }
    entry.resolved = result ? scoreStr(result) : null;
    report.matches.push(entry);
    matchCache.set(key, result);
    return result;
  }

  function mergeLegList(oldList, freshList, oldScores, freshScores) {
    const n = freshList.length;
    const oldOk = Array.isArray(oldList) && oldList.length === n;
    const outcomes = freshList.map((v, i) => {
      const old = oldOk ? oldList[i] : null;
      if (old === 'dobitak' || old === 'gubitak') return old;
      if (v && v !== 'na cekanju') return v;
      return old || v;
    });
    const oldScoresOk = Array.isArray(oldScores) && oldScores.length === n;
    const scores = freshScores.map((v, i) => v || (oldScoresOk ? oldScores[i] : null) || null);
    return { outcomes, scores };
  }

  for (const o of offers) {
    const outcomes = Object.assign({}, o.outcomes || {});
    const scores = Object.assign({}, outcomes.scores || {});
    const before = JSON.stringify(outcomes);

    function applyTip(key, tip, defaultMarket) {
      if (!tip || tip.none || !tip.match) return;
      const r = resolveMatch(tip.match);
      if (!r) return;
      const sc = scoreStr(r);
      if (sc) scores[key] = sc;
      const market = tip.market || defaultMarket;
      const out = outcomeFromParts([market], r);
      const old = outcomes[key];
      if (old !== 'dobitak' && old !== 'gubitak') outcomes[key] = out;
    }

    applyTip('single', o.single_tip);
    applyTip('morning', o.morning_tip);
    applyTip('afternoon', o.afternoon_tip);
    applyTip('htGoal', o.ht_goal_tip, 'H1_05');

    function applyTicket(prefix, ticket, isLudi) {
      if (!ticket || !Array.isArray(ticket.legs) || !ticket.legs.length) return;
      const legs = ticket.legs;
      const freshOut = [], freshSc = [];
      legs.forEach((leg) => {
        const r = leg && leg.match ? resolveMatch(leg.match) : null;
        if (!r) { freshOut.push('na cekanju'); freshSc.push(null); return; }
        const parts = isLudi ? (leg.parts || []) : [leg.market];
        freshOut.push(outcomeFromParts(parts, r));
        freshSc.push(scoreStr(r));
      });
      const merged = mergeLegList(outcomes[prefix + 'Legs'], freshOut, scores[prefix + 'Legs'], freshSc);
      outcomes[prefix + 'Legs'] = merged.outcomes;
      scores[prefix + 'Legs'] = merged.scores;
      const computed = legsOutcomeFromLegs(merged.outcomes);
      const oldOverall = outcomes[prefix];
      if (oldOverall !== 'dobitak' && oldOverall !== 'gubitak') outcomes[prefix] = computed;
      else if (computed !== 'na cekanju' && merged.outcomes.every((v) => v && v !== 'na cekanju') && computed !== oldOverall) {
        outcomes[prefix] = computed;
      }
      const allScores = merged.scores.every(Boolean) ? merged.scores.join(', ') : null;
      if (allScores) scores[prefix] = allScores; else delete scores[prefix];
    }
    applyTicket('ticket', o.standard_ticket, false);
    applyTicket('ludi', o.ludi_ticket, true);

    ['ticketLegs', 'ludiLegs'].forEach((k) => {
      if (Array.isArray(scores[k]) && !scores[k].some(Boolean)) delete scores[k];
    });
    Object.keys(scores).forEach((k) => { if (scores[k] == null) delete scores[k]; });
    if (Object.keys(scores).length) outcomes.scores = scores;
    else delete outcomes.scores;

    const present = [];
    if (o.single_tip) {
      const mm = o.single_tip.match || {};
      const tm = /^(\d{1,2}):(\d{2})$/.test(String(mm.time || '')) ? String(mm.time).split(':').map(Number) : null;
      const hm = tm ? tm[0] * 60 + tm[1] : null;
      const singleSlot = hm != null && hm < 15 * 60 ? 'morning' : 'afternoon';
      const covered = (singleSlot === 'morning' && o.morning_tip && !o.morning_tip.none) ||
        (singleSlot === 'afternoon' && o.afternoon_tip && !o.afternoon_tip.none);
      if (!covered) present.push('single');
    }
    ['morning', 'afternoon'].forEach((slot) => {
      const tip = o[slot + '_tip'];
      if (tip && !tip.none && tip.match) present.push(slot);
    });
    if (o.ht_goal_tip && o.ht_goal_tip.match && !o.ht_goal_tip.none) present.push('htGoal');
    if (o.standard_ticket) present.push('ticket');
    if (o.ludi_ticket) present.push('ludi');
    const resolved = present.length > 0 && present.every((k) => outcomes[k] && outcomes[k] !== 'na cekanju');

    if (JSON.stringify(outcomes) !== before || !!o.resolved !== resolved) {
      const saved = await supa('/rest/v1/rpc/set_daily_offer_outcomes', {
        method: 'POST',
        body: { p_id: o.id, p_outcomes: outcomes, p_resolved: resolved }
      });
      report.updated.push({
        offer_date: o.offer_date,
        changed: JSON.stringify(outcomes) !== before,
        resolved_before: !!o.resolved,
        resolved_after: resolved,
        outcomes: saved && saved[0] ? saved[0].outcomes : outcomes
      });
    }
  }

  await writeFile('scores-report.json', JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log('API calls:', calls.n, 'dates:', JSON.stringify(apiDates));
  console.log('matches:', report.matches.length,
    'matched:', report.matches.filter((m) => m.usable).length,
    'unmatched:', report.matches.filter((m) => m.status === 'no_match').length,
    'ambiguous:', report.matches.filter((m) => m.status === 'ambiguous').length);
  console.log('updated offers:', report.updated.map((u) => u.offer_date).join(', ') || 'none');
}

main().catch((e) => { console.error('BACKFILL ERROR:', e && e.message ? e.message : e); process.exit(1); });
