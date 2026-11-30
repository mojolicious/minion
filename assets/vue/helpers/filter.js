// "queue=important foo" becomes {queue: ['important'], task: ['foo']} (bare words use the first key)
export function parseFilter(text, keys) {
  const query = {};
  for (const term of text.split(/\s+/).filter(term => term !== '')) {
    const match = term.match(/^(\w+)=(.*)$/);
    const [key, value] = match && keys.includes(match[1]) ? [match[1], match[2]] : [keys[0], term];
    if (value !== '') query[key] = [...(query[key] ?? []), value];
  }
  return query;
}

export function formatFilter(query, keys) {
  return keys.flatMap(key => [query[key] ?? []].flat().map(value => `${key}=${value}`)).join(' ');
}
