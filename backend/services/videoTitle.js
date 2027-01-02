// Use saved topics first, then repeated subject words rather than an opening greeting.
const skip = new Set(('about after again also another because before being could course everyone first going ' +
  'hello here just know like more need next okay only other really right should some something ' +
  'that their them then there these they thing this those today using very video want welcome ' +
  'what when where which will with would your have from into gonna back particular these these ' +
  'हमारे वीडियो करेंगे आपको इसमें करने वाले अपना').split(' '));

function contextualTitle(segments = [], topics = []) {
  const names = topics.map(t => t.topic?.trim()).filter(Boolean);
  if (names.length) return names.slice(0, 2).join(' · ').slice(0, 140);
  const words = new Map();
  for (const { text } of segments.slice(0, 80)) {
    for (const word of (text || '').match(/[\p{L}][\p{L}\p{M}\d+#-]*/gu) || []) {
      const key = word.toLowerCase();
      if (skip.has(key) || (word.length < 4 && !/^[A-Z]{2,3}$/.test(word))) continue;
      const hit = words.get(key) || { word, count: 0 };
      hit.count++;
      words.set(key, hit);
    }
  }
  const keywords = [...words.values()].filter(w => w.count >= 2)
    .sort((a,b) => b.count - a.count).slice(0,3).map(w => w.word);
  return keywords.length ? 'Lecture · ' + keywords.join(' · ') : 'YouTube lecture';
}

function displayTitle(video) {
  if (video.sourceType === 'pdf' || video.playerTitle) return video.title;
  const segments = video.transcript?.segments || [];
  const first = segments[0]?.text || '';
  const legacy = first.slice(0,50) + (first.length > 50 ? '...' : '');
  if (!video.title || video.title === legacy || video.title === 'YouTube Video' ||
      video.title === 'YouTube lecture' || video.title.startsWith('Lecture · ')) {
    return contextualTitle(segments,video.summary?.keyTopics);
  }
  return video.title;
}
module.exports = { contextualTitle, displayTitle };
