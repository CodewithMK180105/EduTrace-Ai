const { createHash } = require('node:crypto');
const day = 86400000;
const intervals = [0, 1, 3, 7, 14, 30];

exports.schedule = (stage, recalled, now) => {
  const next = recalled ? Math.min(stage + 1, intervals.length - 1) : 0;
  return { stage: next, due: new Date(+now + (next ? intervals[next] * day : 600000)) };
};

function dates(now, zone) {
  const format = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const midnight = Date.parse(format.format(now) + 'T00:00:00Z');
  const days = Array.from({ length: 14 }, (_, i) => ({
    date: new Date(midnight - (13 - i) * day).toISOString().slice(0, 10), questions: 0, reviews: 0, sum: 0
  }));
  const byDate = new Map(days.map(d => [d.date, d]));
  return { days, lookup: time => time && byDate.get(format.format(time)) };
}

function weekly(days) {
  const count = days.reduce((n, d) => n + d.questions, 0);
  return {
    questions: count,
    reviews: days.reduce((n, d) => n + d.reviews, 0),
    average: count ? Math.round(days.reduce((n, d) => n + d.sum, 0) / count) : null
  };
}

// Rebuild from authorized evidence so grade corrections and access changes take effect immediately.
exports.profile = ({ rows, schedules, checks, goal, zone, now }) => {
  const { days, lookup } = dates(now, zone);
  const timing = new Map(schedules.map(s => [s.card, s]));
  const groups = new Map();
  const cards = new Map();
  function record(group, event, date, score) {
    const result = group.events.get(event) || { date, sum: 0, count: 0 };
    result.sum += score;
    result.count++;
    group.events.set(event, result);
    const daily = lookup(date);
    if (daily) { daily.questions++; daily.sum += score; }
  }
  for (const row of rows) {
    const name = row.topic?.trim().replace(/\s+/g, ' ') || 'General';
    const id = createHash('sha256').update(JSON.stringify([
      String(row.videoId), String(row.classroomId || ''), name.toLowerCase()
    ])).digest('hex');
    if (!groups.has(id)) groups.set(id, { id, name, title: row.title, events: new Map(), cards: [] });
    const group = groups.get(id);
    record(group, row.event, row.at, row.score);
    if (!row.front || !row.back) continue;
    const saved = timing.get(row.id);
    for (const time of saved?.reviews || []) {
      const daily = lookup(time);
      if (daily) daily.reviews++;
    }
    const card = { ...row, topicId: id, due: saved?.due || row.at, version: saved?.version || 0,
      stage: saved?.stage || 0 };
    group.cards.push(card);
    cards.set(row.id, card);
  }
  for (const check of checks) {
    const group = groups.get(check.topic);
    if (group && cards.get(check.card)?.topicId === check.topic && check.completedAt) {
      record(group, String(check._id), check.completedAt, check.correct ? 100 : 0);
    }
  }
  const topics = [...groups.values()].map(group => {
    const events = [...group.events.values()].sort((a,b) => a.date - b.date);
    let mastery;
    for (const event of events) {
      const score = event.sum / event.count;
      mastery = mastery == null ? score : 0.6 * mastery + 0.4 * score;
    }
    mastery = Math.round(mastery);
    const latest = events.at(-1);
    const difficulty = mastery < 60 ? 'easy' : mastery < 85 ? 'medium' : 'hard';
    group.cards.sort((a,b) => a.score - b.score || b.at - a.at);
    const focus = group.cards.find(c => c.citation?.transcriptExcerpt?.trim());
    return { id: group.id, name: group.name, title: group.title, mastery, difficulty,
      latest: Math.round(latest.sum / latest.count), lastAt: latest.date, sessions: events.length,
      focus: focus?.id, due: group.cards.filter(c => c.due <= now).length,
      action: mastery < 60 ? 'Revisit the source and try a simpler question' :
        mastery < 85 ? 'Practice applying the concept' : 'Try a harder question to reinforce recall' };
  }).sort((a,b) => a.mastery - b.mastery || b.due - a.due || a.lastAt - b.lastAt);
  const due = [...cards.values()].sort((a,b) => a.due - b.due || a.score - b.score);
  const week = days.slice(7);
  return { cards, topics, queue: due, goal, today: days.at(-1).date,
    progress: days.at(-1).questions + days.at(-1).reviews,
    report: { current: weekly(week), previous: weekly(days.slice(0,7)),
      days: week.map(({date, ...d}) => ({ date, ...weekly([d]) })) } };
};
