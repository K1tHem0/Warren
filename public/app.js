// Connects the page to the maths, the burrow and the AI.
import { QUESTIONS, block, describe, halves, holds, isRight, netText, parseIP, parseNet, plan, sizeOf, toText } from './subnet.js';
import { LIMITS, cleanNetworks, readWithoutAI } from './ai-shared.js';

const $ = id => document.getElementById(id), MAX_ROOMS = 32;
const count = n => n.toLocaleString('en-US');
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

let whole = null, rooms = [], picked = 0, hop = null, hops = 0;

// ---------- the burrow ----------

function draw() {
  const room = rooms[picked], d = describe(room.start, room.prefix);
  // scene.js watches this and digs the rooms.
  $('burrow').dataset.burrow = JSON.stringify({ pick: picked, hop, rooms: rooms.map(r => { const m = describe(r.start, r.prefix).usable; return { net: netText(r), prefix: r.prefix, name: r.name || '', note: `${count(m)} ${m === 1 ? 'machine' : 'machines'}` }; }) });
  $('title').textContent = netText(room) + (room.name ? `, ${room.name}` : '');
  $('split').disabled = room.prefix >= 32 || rooms.length >= MAX_ROOMS;
  $('join').disabled = twin() < 0;
  $('bits').replaceChildren(...[0, 1, 2, 3].map(o => {
    const group = el('div');
    for (let b = 0; b < 8; b++) {
      const n = o * 8 + b, on = (room.start >>> (31 - n)) & 1, bit = el('button', (n < room.prefix ? 'net' : '') + (n === room.prefix - 1 ? ' edge' : ''), String(on));
      bit.type = 'button';
      bit.setAttribute('aria-label', `Bit ${n + 1} is ${on}. Make it a /${n + 1}`);
      bit.onclick = () => { dig(block(room.start, n + 1)); $('bits').children[o].children[b].focus(); };
      group.append(bit);
    }
    group.append(el('span', '', String((room.start >>> (24 - o * 8)) & 255)));
    return group;
  }));
  const facts = [['Mask', toText(d.mask)], ['First machine', toText(d.first)], ['Last machine', toText(d.end)], ['Broadcast', d.broadcast === null ? 'None' : toText(d.broadcast)], ['Room for', `${count(d.usable)} ${d.usable === 1 ? 'machine' : 'machines'}`], ['Wildcard', toText(d.wildcard)], ['Kind', d.kind]];
  $('facts').replaceChildren(...facts.map(([k, v]) => { const x = el('div'); x.append(el('dt', '', k), el('dd', '', v)); return x; }));
  $('count').textContent = rooms.length === 1 ? 'One room so far' : `${rooms.length} rooms`;
  $('rows').replaceChildren(...rooms.map((r, i) => {
    const x = describe(r.start, r.prefix), row = el('tr', i === picked ? 'on' : ''), cell = el('td'), button = el('button', 'plain', netText(r));
    button.type = 'button';
    button.setAttribute('aria-pressed', i === picked);
    button.onclick = () => { pick(i); $('rows').children[i].querySelector('button').focus(); };
    cell.append(button);
    row.append(cell, ...[r.name || '', toText(x.first), toText(x.end), x.broadcast === null ? 'None' : toText(x.broadcast), count(x.usable)].map(v => el('td', '', v)));
    return row;
  }));
}
const pick = i => { picked = i; draw(); };
function dig(room) { whole = room; rooms = [room]; picked = 0; hop = null; $('went').textContent = ''; $('net').value = netText(room); draw(); }

// A room can only join the other half of the one it was cut from.
function twin() {
  const r = rooms[picked];
  if (r.prefix <= whole.prefix) return -1;
  return rooms.findIndex(o => o !== r && o.prefix === r.prefix && block(o.start, r.prefix - 1).start === block(r.start, r.prefix - 1).start);
}
$('split').onclick = () => { const r = rooms[picked]; rooms.splice(picked, 1, ...halves(r).map((h, i) => ({ ...h, name: i ? '' : r.name }))); hop = null; draw(); };
$('join').onclick = () => { const a = Math.min(picked, twin()), r = rooms[a], name = [r.name, rooms[a + 1].name].filter(Boolean).join(' + '); rooms.splice(a, 2, { ...block(r.start, r.prefix - 1), name }); picked = a; hop = null; draw(); };
$('burrow').addEventListener('room', e => pick(e.detail));

$('start').onsubmit = e => {
  e.preventDefault();
  const n = parseNet($('net').value);
  $('net-problem').textContent = n ? '' : 'Type it like 192.168.1.0/24 or 10.0.0.0 255.0.0.0.';
  if (n) dig(block(n.address, n.prefix));
};
$('send').onsubmit = e => {
  e.preventDefault();
  const ip = parseIP($('ip').value);
  if (ip === null) { $('went').textContent = 'That’s not an address. Try 192.168.1.77.'; return; }
  const to = rooms.findIndex(r => holds(r, ip));
  hop = { to, n: ++hops };
  if (to >= 0) picked = to;
  draw();
  if (to < 0) { $('went').textContent = `${toText(ip)} isn’t in this burrow, so a router would send it elsewhere.`; return; }
  const d = describe(rooms[to].start, rooms[to].prefix), special = d.broadcast === ip ? ' It’s the broadcast address, so every machine there hears it.' : d.usable > 1 && d.prefix < 31 && d.start === ip ? ' It’s the network’s own address, so no machine can use it.' : '';
  $('went').textContent = `${toText(ip)} belongs in ${netText(rooms[to])}.${special}`;
};

// ---------- planning ----------

let needs = [{ name: 'Staff', hosts: 60 }, { name: 'Guest Wi-Fi', hosts: 100 }, { name: 'Phones', hosts: 25 }, { name: 'Servers', hosts: 8 }, { name: 'Router link', hosts: 2 }];
function drawNeeds() {
  $('needs').replaceChildren(...needs.map((n, i) => {
    const row = el('li'), name = el('input'), hosts = el('input'), remove = el('button', 'plain', 'x');
    name.value = n.name; name.maxLength = 30; name.setAttribute('aria-label', 'Name'); name.oninput = () => { n.name = name.value; };
    hosts.value = n.hosts; hosts.type = 'number'; hosts.min = 1; hosts.max = LIMITS.hosts; hosts.setAttribute('aria-label', `Machines in ${n.name || 'this network'}`); hosts.oninput = () => { n.hosts = Number(hosts.value); };
    remove.type = 'button'; remove.setAttribute('aria-label', `Remove ${n.name || 'this network'}`); remove.onclick = () => { needs.splice(i, 1); drawNeeds(); };
    row.append(name, hosts, remove);
    if (n.guess) row.append(el('p', 'guess', '^ That number isn’t in your description, so check it.'));
    return row;
  }));
  $('more').disabled = needs.length >= LIMITS.networks;
}
$('more').onclick = () => { needs.push({ name: '', hosts: 10 }); drawNeeds(); $('needs').lastChild.querySelector('input').focus(); };
$('needs-form').onsubmit = e => {
  e.preventDefault();
  const list = needs.map((n, i) => ({ name: n.name.trim() || `Network ${i + 1}`, hosts: n.hosts })), say = text => { $('plan-problem').textContent = text; };
  if (!list.length) return say('Add at least one network.');
  if (list.some(n => !Number.isInteger(n.hosts) || n.hosts < 1 || n.hosts > LIMITS.hosts)) return say(`Each network needs a whole number of machines, from 1 to ${count(LIMITS.hosts)}.`);
  const p = plan(whole, list);
  if (p.error) return say(`That needs ${count(p.needs)} addresses and ${netText(whole)} only has ${count(p.room)}. Try ${netText(block(whole.start, p.try))} as your network.`);
  say('');
  rooms = [...p.nets.map(({ start, prefix, name }) => ({ start, prefix, name })), ...p.spare.map(s => ({ ...s, name: 'Spare' }))].sort((a, b) => a.start - b.start);
  picked = 0; hop = null; $('went').textContent = '';
  draw();
  $('burrow').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
};
$('describe').onsubmit = async e => {
  e.preventDefault();
  const text = $('text').value.trim(), note = $('read-note');
  if (!text) { note.textContent = 'Describe the place first.'; return; }
  $('read').disabled = true; $('read').textContent = 'Reading…'; note.textContent = '';
  let list = [], problem = '';
  try {
    const response = await fetch('/api/networks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
    if (!response.ok) throw new Error(response.status);
    const data = await response.json();
    list = cleanNetworks(data, text);
    if (!list.length) problem = data.answer ? `The AI’s answer couldn’t be read. It said: “${data.answer}”` : 'The AI gave an empty answer.';
  } catch (error) { problem = error.message === '429' ? 'That’s a lot of plans in a minute, so the AI is resting.' : 'The AI isn’t available right now.'; }
  const backup = list.length ? [] : readWithoutAI(text);
  if (list.length || backup.length) { needs = list.length ? list : backup; drawNeeds(); }
  note.textContent = list.length ? `Found ${list.length}. Check the list, then dig it.`
    : backup.length ? `${problem} This list comes from the numbers in your text instead, so check it.`
      : `${problem} Type the list yourself, or describe it with numbers, such as “20 laptops and 5 printers”.`;
  $('read').disabled = false; $('read').textContent = 'Turn it into a list with AI';
};

// ---------- practice ----------

const KINDS = { any: 'Mixed', network: 'Network', broadcast: 'Broadcast', usable: 'How many', mask: 'Masks', smallest: 'Smallest fit', same: 'Same network?' };
let kind = 'any', question = null, done = false, right = 0, total = 0, streak = 0;
function next() {
  const all = Object.keys(QUESTIONS);
  question = QUESTIONS[kind === 'any' ? all[Math.floor(Math.random() * all.length)] : kind](Math.random);
  done = false;
  $('ask').textContent = question.ask;
  $('guess').value = ''; $('guess').placeholder = question.hint; $('guess').readOnly = false;
  $('check').textContent = 'Check'; $('mark').textContent = ''; $('steps').replaceChildren(); $('skip').hidden = false;
  for (const b of $('kinds').children) b.setAttribute('aria-pressed', b.dataset.kind === kind);
}
$('answer').onsubmit = e => {
  e.preventDefault();
  if (done) { next(); $('guess').focus(); return; }
  if (!$('guess').value.trim()) return;
  const good = isRight($('guess').value, question.answer);
  done = true; total++; right += good; streak = good ? streak + 1 : 0;
  $('mark').textContent = good ? 'Right. Here’s the quick way to work it out:' : `Not this time. It’s ${question.answer}. Here’s how:`;
  $('steps').replaceChildren(...question.steps.map(s => el('li', '', s)));
  $('score').textContent = `${right} of ${total} right${streak > 2 ? `, ${streak} in a row` : ''}`;
  $('guess').readOnly = true; $('check').textContent = 'Next'; $('skip').hidden = true;
};
$('skip').onclick = next;
$('kinds').replaceChildren(...Object.entries(KINDS).map(([id, name]) => { const b = el('button', 'plain', name); b.type = 'button'; b.dataset.kind = id; b.onclick = () => { kind = id; next(); }; return b; }));

dig(block(parseIP('192.168.1.0'), 24));
rooms = [{ start: parseIP('192.168.1.0'), prefix: 25, name: '' }, { start: parseIP('192.168.1.128'), prefix: 26, name: '' }, { start: parseIP('192.168.1.192'), prefix: 26, name: '' }];
draw(); drawNeeds(); next();
