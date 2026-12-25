import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultEventConfig } from '../../src/config/event-config.js';
import { escapeHtml, resolveCopyText } from '../../public/copy-utils.js';
import { renderHtmlTemplate } from '../../src/server.js';

test('server and browser share the same HTML escaping', () => {
  assert.equal(escapeHtml(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
});

test('server and browser share the same copy token resolution', () => {
  const config = defaultEventConfig();
  config.labels.workshop = 'Lab';
  config.labels.teamCode = 'Join Code';
  config.brand.name = 'Community Day';
  assert.equal(resolveCopyText('{brand} · {workshop} · {teamCode} · {unknown}', config), 'Community Day · Lab · Join Code · {unknown}');
  const html = renderHtmlTemplate('<p>{{copy.participantIntro}}</p><p>{{brand.name}}</p>', config);
  assert.equal(html, '<p>先完成 Lab，再进入 Player Portal。</p><p>Community Day</p>');
});
