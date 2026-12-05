export function getSentenceBreakdown(japanese = '', english = '', marathi = '', trap = '') {
  const text = String(japanese || '').trim();
  if (!text) return null;

  const hasMultiWord = text.length > 2 && /[\u3040-\u30ff\u3400-\u9fff]/.test(text);
  if (!hasMultiWord) return null;

  const particles = {
    は: 'Topic marker',
    が: 'Subject marker',
    を: 'Direct-object marker',
    に: 'Time/destination/location marker',
    で: 'Action/location or means marker',
   へ: 'Direction/destination marker',
    の: 'Possessive/connection marker',
    も: 'Also / too / even',
    と: 'And / with',
    か: 'Question marker',
  };

  const chunks = [];
  let remaining = text.replace(/[。！？?!、]/g, '');

  while (remaining) {
    const particleMatch = remaining.match(/^(.{1,5}?)([はがをにでへのもとか])/);
    if (particleMatch) {
      const before = particleMatch[1];
      if (before) chunks.push({ text: before, meaning: 'Phrase / noun chunk' });
      chunks.push({
        text: particleMatch[2],
        meaning: particles[particleMatch[2]],
        role: 'Particle',
      });
      remaining = remaining.slice(particleMatch[0].length);
      continue;
    }
    chunks.push({ text: remaining, meaning: 'Meaningful phrase chunk' });
    break;
  }

  const polite = /(ます|ません|ました|です|である)$/.test(text);
  const register = polite ? 'Polite / ます・です-form' : 'Plain / dictionary-style';

  return {
    chunks,
    particles: chunks.filter(chunk => chunk.role === 'Particle'),
    register,
    english: english || '',
    marathi: marathi || '',
    trap: trap || '',
  };
}
