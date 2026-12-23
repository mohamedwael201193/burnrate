// The Rovo agent and skill add a second surface over the same six tools. They
// are in the manifest but not proven live; these tests only pin the shape.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const manifest = read('manifest.yml');
const skill = read('skills/budget-guard/SKILL.md');
const block = (name) => manifest.match(new RegExp(`\\n  ${name}:\\n((?: {4}.*\\n)+)`))[1];
const list = (text, key) => [...text.match(new RegExp(`\\n +${key}:\\n((?: +- .+\\n)+)`))[1].matchAll(/- (.+)/g)].map((m) => m[1]);
const field = (text, key) => text.match(new RegExp(`(?:^|\\n) *(?:- )?${key}: (.+)`))[1];
const agent = block('rovo:agent');

test('agent actions, skill tools, allowed-tools and MCP tools are the same six, none approves', () => {
  const mcp = list(`\n${block('rovo:mcp')}`, 'tools').sort();
  assert.equal(mcp.length, 6);
  assert.deepEqual(list(agent, 'actions').sort(), mcp);
  assert.deepEqual(list(block('rovo:skill'), 'tools').sort(), mcp);
  assert.deepEqual(field(skill, 'allowed-tools').split(' ').sort(), mcp);
  assert.ok(!mcp.some((t) => /approve/.test(t)));
});

test('agent name, description and starters fit the Rovo limits', () => {
  assert.ok(field(agent, 'name').length <= 30);
  assert.ok(field(agent, 'description').length <= 255);
  const starters = list(agent, 'conversationStarters');
  assert.equal(starters.length, 3);
  for (const s of starters) assert.ok(s.length <= 85, s);
});

test('skill name equals its directory, agent links it, scopes are the five the app needs', () => {
  const dir = field(block('rovo:skill'), 'dir');
  assert.equal(field(skill, 'name'), dir.split('/').pop());
  assert.deepEqual(list(agent, 'skills'), [field(skill, 'name')]);
  assert.deepEqual(list(manifest, 'scopes'), ['storage:app', 'read:jira-work', 'write:jira-work', 'manage:jira-configuration', 'report:personal-data']);
});
