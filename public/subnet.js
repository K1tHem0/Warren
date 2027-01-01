// The maths. An IPv4 address is just a number from 0 to 4,294,967,295, so
// everything here works on numbers and only turns them into dots at the end.
// (The ">>> 0" keeps JavaScript from treating big ones as negative.)

export const toText = n => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
export const maskOf = prefix => (prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0);
export const sizeOf = prefix => 2 ** (32 - prefix);

export function parseIP(text) {
  const parts = String(text).trim().split('.');
  if (parts.length !== 4 || !parts.every(p => /^\d{1,3}$/.test(p) && Number(p) < 256)) return null;
  return parts.reduce((n, p) => n * 256 + Number(p), 0);
}
// Takes "10.0.0.0/8" or "10.0.0.0 255.0.0.0".
export function parseNet(text) {
  const [, ip, end] = String(text).trim().match(/^([\d.]+)\s*(?:\/|\s)\s*([\d.]+)$/) || [];
  const address = ip ? parseIP(ip) : null;
  if (address === null) return null;
  let prefix = /^\d{1,2}$/.test(end) ? Number(end) : null;
  if (prefix === null) {
    const mask = parseIP(end);
    prefix = mask === null ? null : Array.from({ length: 33 }, (_, p) => p).find(p => maskOf(p) === mask) ?? null;
  }
  return prefix === null || prefix > 32 ? null : { address, prefix };
}
export const netText = b => `${toText(b.start)}/${b.prefix}`;
export const block = (address, prefix) => ({ start: (address & maskOf(prefix)) >>> 0, prefix });
export const holds = (b, ip) => (ip & maskOf(b.prefix)) >>> 0 === b.start;

const KINDS = [
  ['10.0.0.0/8', 'Private'], ['172.16.0.0/12', 'Private'], ['192.168.0.0/16', 'Private'],
  ['127.0.0.0/8', 'Loopback, this computer only'], ['169.254.0.0/16', 'Link-local, used when DHCP doesn’t answer'],
  ['100.64.0.0/10', 'Shared, used inside internet providers'],
  ['192.0.2.0/24', 'Reserved for examples'], ['198.51.100.0/24', 'Reserved for examples'], ['203.0.113.0/24', 'Reserved for examples'],
  ['224.0.0.0/4', 'Multicast, one sender to many'], ['240.0.0.0/4', 'Reserved'], ['0.0.0.0/8', 'Reserved'],
].map(([net, name]) => { const { address, prefix } = parseNet(net); return [block(address, prefix), name]; });
export const kindOf = address => KINDS.find(([b]) => holds(b, address))?.[1] || 'Public';

export function describe(address, prefix) {
  const b = block(address, prefix), size = sizeOf(prefix), last = b.start + size - 1;
  const plain = prefix <= 30; // a /31 links two routers, and a /32 is one machine, so neither loses any
  return {
    ...b, size, last, mask: maskOf(prefix), wildcard: (~maskOf(prefix)) >>> 0,
    first: plain ? b.start + 1 : b.start, end: plain ? last - 1 : last,
    usable: plain ? size - 2 : size, broadcast: plain ? last : null, kind: kindOf(address),
  };
}

export const halves = b => (b.prefix >= 32 ? null : [{ start: b.start, prefix: b.prefix + 1 }, { start: b.start + sizeOf(b.prefix + 1), prefix: b.prefix + 1 }]);

// The smallest block with room for this many machines.
export function prefixFor(hosts) {
  if (!(hosts >= 1) || hosts > 2 ** 32 - 2) return null;
  for (let p = 30; p >= 0; p--) if (sizeOf(p) - 2 >= hosts) return p;
  return null;
}

// Shares a block out between networks of different sizes. Biggest first, because
// a block can only start at a multiple of its own size. (VLSM.)
export function plan(whole, needs) {
  const sized = needs.map((n, i) => ({ ...n, i, prefix: prefixFor(n.hosts) }));
  if (sized.some(n => n.prefix === null)) return { error: 'size' };
  const total = sized.reduce((sum, n) => sum + sizeOf(n.prefix), 0), room = sizeOf(whole.prefix);
  if (total > room) {
    let p = whole.prefix;
    while (p > 0 && sizeOf(p) < total) p--;
    return { error: 'room', needs: total, room, try: p };
  }
  let next = whole.start;
  const nets = [...sized].sort((a, b) => a.prefix - b.prefix || a.i - b.i).map(n => {
    const b = { start: next, prefix: n.prefix };
    next += sizeOf(n.prefix);
    return { ...n, ...b };
  });
  // What's left, cut into the biggest blocks that fit.
  const spare = [], end = whole.start + room;
  while (next < end) {
    let p = 32;
    while (p > 0 && next % sizeOf(p - 1) === 0 && next + sizeOf(p - 1) <= end) p--;
    spare.push({ start: next, prefix: p });
    next += sizeOf(p);
  }
  return { nets, spare, used: total, room };
}

// ---------- practice ----------

const roll = (random, lo, hi) => lo + Math.floor(random() * (hi - lo + 1));
const ADDRESS = random => [() => [10, roll(random, 0, 255), roll(random, 0, 255), roll(random, 1, 254)], () => [172, roll(random, 16, 31), roll(random, 0, 255), roll(random, 1, 254)], () => [192, 168, roll(random, 0, 255), roll(random, 1, 254)]][roll(random, 0, 2)]().reduce((n, p) => n * 256 + p, 0);
const octetOf = prefix => Math.min(3, Math.floor((prefix - 1) / 8));
const NTH = ['first', 'second', 'third', 'fourth'];

// The "magic number" way, which is the quickest to do in your head.
function steps(address, prefix) {
  const o = octetOf(prefix), part = m => (m >>> (24 - o * 8)) & 255, mask = part(maskOf(prefix)), jump = 256 - mask, from = Math.floor(part(address) / jump) * jump;
  return { o, mask, jump, from, text: [
    `/${prefix} is the mask ${toText(maskOf(prefix))}. The interesting part is the ${NTH[o]} number, ${mask}.`,
    `256 − ${mask} = ${jump}, so networks start at every multiple of ${jump} there.`,
    `The biggest multiple of ${jump} that isn’t over ${part(address)} is ${from}.`,
  ] };
}

export const QUESTIONS = {
  network: random => {
    const ip = ADDRESS(random), prefix = roll(random, 17, 30), d = describe(ip, prefix);
    return { ask: `Which network is ${toText(ip)}/${prefix} in?`, hint: 'The network address, such as 10.0.0.0', answer: toText(d.start), steps: [...steps(ip, prefix).text, `Everything after that is 0, so it’s ${toText(d.start)}.`] };
  },
  broadcast: random => {
    const ip = ADDRESS(random), prefix = roll(random, 17, 30), d = describe(ip, prefix), s = steps(ip, prefix);
    return { ask: `What’s the broadcast address of ${toText(ip)}/${prefix}?`, hint: 'The last address in the network', answer: toText(d.last), steps: [...s.text, `The next network starts at ${s.from + s.jump} there, and the broadcast is the address just before it: ${toText(d.last)}.`] };
  },
  usable: random => {
    const prefix = roll(random, 20, 30), d = describe(0, prefix);
    return { ask: `How many machines fit in a /${prefix}?`, hint: 'A number', answer: String(d.usable), steps: [`A /${prefix} leaves 32 − ${prefix} = ${32 - prefix} bits for machines.`, `2 to the power of ${32 - prefix} is ${d.size}.`, `Take away 2, for the network and broadcast addresses: ${d.usable}.`] };
  },
  mask: random => {
    const prefix = roll(random, 9, 30), o = octetOf(prefix), bits = prefix - o * 8;
    return { ask: `What’s /${prefix} as a mask?`, hint: 'Such as 255.255.0.0', answer: toText(maskOf(prefix)), steps: [`${prefix} ones: ${o ? `the first ${o === 1 ? 'number is' : `${o} numbers are`} full, so 255.` : ''} That leaves ${bits} ${bits === 1 ? 'one' : 'ones'} for the ${NTH[o]}.`, `${'1'.repeat(bits)}${'0'.repeat(8 - bits)} is ${(maskOf(prefix) >>> (24 - o * 8)) & 255}.`, `So it’s ${toText(maskOf(prefix))}.`] };
  },
  smallest: random => {
    const hosts = roll(random, 3, 1000), p = prefixFor(hosts);
    return { ask: `You need room for ${hosts} machines. What’s the smallest network that fits?`, hint: 'Such as /24', answer: `/${p}`, steps: [`Add 2 for the network and broadcast addresses: ${hosts + 2}.`, `The first power of 2 that’s big enough is ${sizeOf(p)}, which is 2 to the power of ${32 - p}.`, `32 − ${32 - p} = ${p}, so it’s a /${p}.`] };
  },
  same: random => {
    const ip = ADDRESS(random), prefix = roll(random, 25, 29), base = ip - (ip % 256), other = base + roll(random, 1, 254), yes = holds(block(ip, prefix), other), a = steps(ip, prefix), b = steps(other, prefix);
    return { ask: `Are ${toText(ip)} and ${toText(other)} in the same /${prefix}?`, hint: 'yes or no', answer: yes ? 'yes' : 'no', steps: [a.text[1], `${toText(ip)} falls in the block that starts at ${a.from}, and ${toText(other)} in the one that starts at ${b.from}.`, yes ? 'Same block, so they can talk without a router.' : 'Different blocks, so they need a router between them.'] };
  },
};
export const isRight = (given, answer) => {
  const tidy = s => String(s).trim().toLowerCase().replace(/[\s,]/g, '');
  const g = tidy(given);
  if (/^(?:yes|no)$/.test(answer)) return g === answer || g === answer[0];
  if (answer.startsWith('/')) return g.replace(/^\//, '') === answer.slice(1);
  return g.replace(/\/\d+$/, '') === tidy(answer);
};
