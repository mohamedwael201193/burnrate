// The local harness's stand-in for the Atlassian MCP gateway, as a process.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { agentSecret } from './helpers/sealed.js';

const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

test('one reserve call through /atlassian makes one reservation, with a ticket; a wrong secret makes none', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'burnrate-harness-'));
  const port = await freePort();
  const p = spawn(process.execPath, [fileURLToPath(new URL('../scripts/local-harness.mjs', import.meta.url)), '--port', String(port)], {
    env: { ...process.env, HARNESS_DIR: dir, HARNESS_SECRET: agentSecret(), HARNESS_TICKETS: 'required' }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => { p.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  await new Promise((resolve, reject) => { p.stdout.once('data', resolve); p.once('exit', () => reject(new Error('harness exited'))); });
  const post = async (url, body, secret = agentSecret()) => {
    const r = await fetch(`http://127.0.0.1:${port}${url}`, { method: 'POST', headers: { 'x-burnrate-secret': secret, connection: 'close' }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  await post('/invoke/setBudget', { issueKey: 'BURN-9', payload: { budgetUsd: 2 } });
  const reserve = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'reserve_budget', arguments: { issueKey: 'BURN-9', amountUsd: 0.5 } } };
  assert.equal((await post('/atlassian', reserve, 'wrong')).status, 401);
  const out = (await post('/atlassian', reserve)).body.result.structuredContent;
  assert.match(out.ticket, /^brt\.BURN-9\.res-1\./);
  assert.equal(out.ticketsRequired, true);
  assert.deepEqual(out.openReservations.map((r) => [r.id, r.via]), [['res-1', 'atlassian']]);
  assert.equal(out.reservedUsd, 0.5);
});
