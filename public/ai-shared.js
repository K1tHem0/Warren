// The AI turns a description into a list of networks. It never does the maths:
// subnet.js does that, so the addresses are always right.

export const LIMITS = { text: 600, networks: 16, hosts: 60000 };

// Plain lines are easier for the AI to get right than JSON, and easy to read back.
export const INSTRUCTIONS = `You list the separate computer networks that a place needs.

You get a description of the place. Write one line for each network, like this:
name | number of devices

Example description: A cafe with 12 tills, 2 printers and Wi-Fi for about 80 customers
Example answer:
Tills | 12
Printers | 2
Customer Wi-Fi | 80

Rules:
- Name each network in 1 to 3 plain words.
- Use the numbers in the description. If each person has two devices, multiply.
- Keep guests, staff, phones, cameras and servers apart if the description mentions them.
- A link between two routers is its own network with 2 devices.
- If a group has no number, make a sensible guess.
- Don't add networks that the description doesn't mention.
- Write only the lines. No introduction, no headings and no notes.`;

export const cleanText = raw => (typeof raw?.text === 'string' && raw.text.trim() ? raw.text.trim().slice(0, LIMITS.text) : null);

const WORDS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
const TENS = { thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, dozen: 12 };
export function numbersIn(text) {
  const found = (text.replace(/(\d),(?=\d{3}\b)/g, '$1').match(/\d+/g) || []).map(Number);
  for (const w of text.toLowerCase().match(/[a-z]+/g) || []) { const n = WORDS.indexOf(w); if (n > 0) found.push(n); else if (TENS[w]) found.push(TENS[w]); }
  return new Set(found);
}

const tidy = (name, hosts, said) => ({ name: name.replace(/\s+/g, ' ').trim().slice(0, 30) || 'Network', hosts, guess: !said.has(hosts) });
const fits = hosts => Number.isInteger(hosts) && hosts > 0 && hosts <= LIMITS.hosts;

// Reads the AI's lines. Any number that isn't in the description is marked, so
// people know to check it.
export function readLines(answer, text) {
  const said = numbersIn(text), networks = [];
  for (const line of String(answer ?? '').split('\n')) {
    const [, name, number] = line.match(/^[\s\-*•\d.)]*([^|]*[a-z][^|]*?)\s*\|\D*(\d[\d,]*)/i) || [];
    const hosts = Number(number?.replace(/,/g, ''));
    if (name && fits(hosts)) networks.push(tidy(name.replace(/[*_`]/g, ''), hosts, said));
  }
  return networks.slice(0, LIMITS.networks);
}

// Checks what the server sent back before it goes on the page.
export function cleanNetworks(raw, text) {
  if (!Array.isArray(raw?.networks)) throw new Error('wrong shape');
  const said = numbersIn(text);
  return raw.networks.slice(0, LIMITS.networks).filter(n => typeof n?.name === 'string' && fits(n.hosts)).map(n => tidy(n.name, n.hosts, said));
}

// Without the AI: takes each number and the words after it, such as "60 staff
// laptops". It can't guess or multiply, but it always works.
const END = new Set('a an and are at by can each for from has have in is it of on or plus that the their they to too who will with need needs want wants'.split(' '));
export function readWithoutAI(text) {
  const networks = [], words = text.replace(/(\d),(?=\d{3}\b)/g, '$1').match(/[a-z\d][a-z\d'-]*|[.,;:!?]/gi) || [];
  for (let i = 0; i < words.length; i++) {
    const hosts = [...numbersIn(words[i])][0], name = [];
    if (!hosts || /[a-z]/i.test(words[i]) && /\d/.test(words[i])) continue;
    for (let k = i + 1; k < words.length && name.length < 3 && /^[a-z]/i.test(words[k]) && !END.has(words[k].toLowerCase()); k++) name.push(words[k]);
    if (!name.length || !fits(hosts)) continue;
    const link = /^routers?$/i.test(name[0]) && /\b(?:link|between|connect)/i.test(text);
    networks.push({ name: link ? 'Router link' : (name.join(' ')[0].toUpperCase() + name.join(' ').slice(1)).slice(0, 30), hosts, guess: false });
  }
  return networks.slice(0, LIMITS.networks);
}
