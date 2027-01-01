import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanNetworks, cleanText, numbersIn, readLines, readWithoutAI } from '../public/ai-shared.js';
import { QUESTIONS, block, describe, halves, holds, isRight, kindOf, maskOf, netText, parseIP, parseNet, plan, prefixFor, sizeOf, toText } from '../public/subnet.js';
import worker from '../src/worker.js';

const ip = parseIP, net = text => { const n = parseNet(text); return block(n.address, n.prefix); };
// The same dice every time, so a failure can be repeated.
const dice = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

test('addresses go to numbers and back', () => {
  for (const a of ['0.0.0.0', '10.1.2.3', '192.168.0.255', '255.255.255.255']) assert.equal(toText(ip(a)), a);
  for (const bad of ['', '1.2.3', '1.2.3.256', '1.2.3.4.5', 'a.b.c.d', '1.2.3.-4', '1..2.3']) assert.equal(ip(bad), null, bad);
});
test('networks can be typed with a slash or a mask', () => {
  assert.equal(parseNet('10.0.0.0/8').prefix, 8);
  assert.equal(parseNet('10.0.0.0 255.255.255.192').prefix, 26);
  assert.equal(parseNet('0.0.0.0/0').prefix, 0);
  for (const bad of ['10.0.0.0/33', '10.0.0.0', '10.0.0.0/255.0.255.0', '/24', 'x/24']) assert.equal(parseNet(bad), null, bad);
});
test('a network is described correctly', () => {
  const d = describe(ip('192.168.1.77'), 26);
  assert.deepEqual([d.start, d.first, d.end, d.broadcast, d.mask, d.wildcard].map(toText), ['192.168.1.64', '192.168.1.65', '192.168.1.126', '192.168.1.127', '255.255.255.192', '0.0.0.63']);
  assert.equal(d.usable, 62);
  assert.equal(toText(describe(ip('255.255.255.255'), 24).start), '255.255.255.0');
  assert.equal(describe(0, 0).usable, 4294967294);
});
test('the odd sizes at the end', () => {
  assert.equal(describe(0, 31).usable, 2);
  assert.equal(describe(0, 31).broadcast, null);
  assert.equal(describe(0, 32).usable, 1);
  assert.equal(halves(net('10.0.0.1/32')), null);
  assert.deepEqual(halves(net('10.0.0.0/8')).map(netText), ['10.0.0.0/9', '10.128.0.0/9']);
});
test('kinds of address', () => {
  assert.equal(kindOf(ip('172.31.255.255')), 'Private');
  assert.equal(kindOf(ip('172.32.0.0')), 'Public');
  assert.match(kindOf(ip('169.254.1.1')), /DHCP/);
});
test('the smallest block that fits', () => {
  assert.deepEqual([1, 2, 3, 6, 7, 62, 63, 254, 255].map(prefixFor), [30, 30, 29, 29, 28, 26, 25, 24, 23]);
  assert.equal(prefixFor(0), null);
});
test('a plan never overlaps, always fits and accounts for every address', () => {
  const random = dice(42);
  for (let round = 0; round < 300; round++) {
    const whole = { start: ip('10.0.0.0'), prefix: 16 + Math.floor(random() * 6) };
    const needs = Array.from({ length: 1 + Math.floor(random() * 10) }, (_, i) => ({ name: 'n' + i, hosts: 1 + Math.floor(random() ** 3 * 900) }));
    const p = plan(whole, needs);
    if (p.error) { assert.equal(p.error, 'room'); assert.ok(p.needs > sizeOf(whole.prefix)); continue; }
    const all = [...p.nets, ...p.spare].sort((a, b) => a.start - b.start);
    let at = whole.start;
    for (const b of all) { assert.equal(b.start, at); assert.equal(b.start % sizeOf(b.prefix), 0); at += sizeOf(b.prefix); }
    assert.equal(at, whole.start + sizeOf(whole.prefix));
    for (const n of p.nets) assert.ok(describe(n.start, n.prefix).usable >= n.hosts);
  }
  assert.deepEqual(plan(net('192.168.1.0/24'), [{ name: 'a', hosts: 200 }, { name: 'b', hosts: 50 }]), { error: 'room', needs: 320, room: 256, try: 23 });
});
test('practice answers are right, checked a second way', () => {
  const random = dice(7);
  for (let i = 0; i < 500; i++) for (const [kind, make] of Object.entries(QUESTIONS)) {
    const q = make(random), nums = q.ask.match(/(\d+\.\d+\.\d+\.\d+)/g) || [], prefix = Number(q.ask.match(/\/(\d+)/)?.[1]);
    const bits = a => ip(a).toString(2).padStart(32, '0'), toIP = b => b.match(/.{8}/g).map(x => parseInt(x, 2)).join('.');
    const want = {
      network: () => toIP(bits(nums[0]).slice(0, prefix).padEnd(32, '0')),
      broadcast: () => toIP(bits(nums[0]).slice(0, prefix).padEnd(32, '1')),
      usable: () => String(2 ** (32 - prefix) - 2),
      mask: () => toIP('1'.repeat(prefix).padEnd(32, '0')),
      smallest: () => '/' + (32 - Math.ceil(Math.log2(Number(q.ask.match(/for (\d+)/)[1]) + 2))),
      same: () => (bits(nums[0]).slice(0, prefix) === bits(nums[1]).slice(0, prefix) ? 'yes' : 'no'),
    }[kind]();
    assert.equal(q.answer, want, q.ask);
    assert.ok(q.steps.length >= 3 && !/NaN|undefined/.test(q.steps.join()), q.steps.join());
  }
  assert.ok(isRight(' 10.0.0.0/24 ', '10.0.0.0') && isRight('26', '/26') && isRight('1,022', '1022') && isRight('Y', 'yes'));
  assert.ok(!isRight('', 'yes') && !isRight('/25', '/26'));
});
const school = 'A small school with 60 staff laptops, Wi-Fi for 100 guests, 25 desk phones, 8 servers and a link between two routers.';
const pairs = list => list.map(n => `${n.name}=${n.hosts}`).join(', ');

test('guessed numbers are marked', () => {
  const text = 'An office with 1,200 staff, twenty phones and some guests';
  assert.deepEqual([...numbersIn(text)], [1200, 20]);
  assert.deepEqual(readLines('Staff | 1,200\nPhones | 20\nGuests | 50', text).map(n => n.guess), [false, false, true]);
  assert.equal(cleanText({ text: '  ' }), null);
});
test('the AI’s lines are read, however it dresses them up', () => {
  assert.equal(pairs(readLines('Here you go:\n\n- **Staff** | 60\n2. Guest Wi-Fi | about 100 devices\nname | number of devices\nBad | none\nHuge | 999999\n\nHope that helps!', school)), 'Staff=60, Guest Wi-Fi=100');
  for (const odd of ['', null, undefined, '{"networks":[]}', '| 5', 'Staff: 60']) assert.deepEqual(readLines(odd, school), []);
  assert.equal(readLines('x | 5\n'.repeat(50), '').length, 16);
});
test('there is a backup that needs no AI', () => {
  assert.equal(pairs(readWithoutAI(school)), 'Staff laptops=60, Guests=100, Desk phones=25, Servers=8, Router link=2');
  assert.equal(pairs(readWithoutAI('A gym with fifteen staff, each with a phone, 6 security cameras and 1,200 members')), 'Staff=15, Security cameras=6, Members=1200');
  assert.deepEqual(readWithoutAI('hello there'), []);
});
test('the page checks what the server sends', () => {
  assert.equal(pairs(cleanNetworks({ networks: [{ name: ' Lab ', hosts: 5 }, { name: 'Bad', hosts: -1 }, { name: 5, hosts: 5 }, { name: 'Text', hosts: '5' }] }, '')), 'Lab=5');
  assert.throws(() => cleanNetworks({}, ''));
});
test('the server checks its input and survives a failure', async () => {
  const call = (body, env = {}, headers = {}) => worker.fetch(new Request('https://w.example/api/networks', { method: 'POST', body: JSON.stringify(body), headers }), env);
  const says = (...answers) => ({ run: async () => ({ response: answers.length > 1 ? answers.shift() : answers[0] }) });
  const ask = async AI => (await call({ text: 'a lab with 30 PCs' }, { AI })).json();
  assert.deepEqual(await ask(says('Lab | 30')), { networks: [{ name: 'Lab', hosts: 30, guess: false }] });
  assert.equal((await ask(says('Sure!', 'Lab | 30'))).networks.length, 1);
  assert.deepEqual(await ask(says('No idea.')), { networks: [], answer: 'No idea.' });
  assert.deepEqual(await ask(says({ networks: [] })), { networks: [], answer: '{"networks":[]}' });
  assert.equal((await call({}, { AI: says('') })).status, 400);
  assert.equal((await call({ text: 'x' }, { AI: { run: async () => { throw new Error('down'); } } })).status, 502);
  assert.equal((await call({ text: 'x' }, { AI: says('') }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call({ text: 'x' }, { AI: says(''), LIMITER: { limit: async () => ({ success: false }) } })).status, 429);
});
