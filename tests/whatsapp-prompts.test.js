const { test } = require('node:test');
const assert = require('node:assert/strict');
process.env.WHATSAPP_ACCESS_TOKEN = 'test-token';
process.env.WHATSAPP_PHONE_NUMBER_ID = 'test-number';
const adapter = require('../server/channels/whatsappAdapter');
const { getOptions } = require('../server/engine/stepTypes');
const flows = [require('../server/flows/registerDonorFlow'), require('../server/flows/findDonorFlow')];

async function capture(message) {
  const bodies = [];
  const original = global.fetch;
  global.fetch = async (_url, options) => { bodies.push(JSON.parse(options.body)); return { ok: true }; };
  try { await adapter.send('test-user', message); } finally { global.fetch = original; }
  return bodies;
}

test('every choice and confirmation prompt has buttons without duplicate option lines', async () => {
  const answers = { name: 'Buddy', savedLocation: { text: 'Mumbai' }, pet: 'pet1', myPets: [{ id: 'pet1', name: 'Buddy', species: 'dog', location: { text: 'Mumbai' } }] };
  for (const flow of flows) {
    for (const step of flow.steps) {
      const resolved = { ...step, options: typeof step.options === 'function' ? step.options(answers) : step.options };
      const options = getOptions(resolved);
      if (!options?.length) continue;
      const text = step.prompt(answers);
      const message = { text, options };
      for (const prefix of ['', `Please choose one of: ${options.map(o => o.label).join(', ')}\n\n`]) {
        const [body] = await capture({ ...message, text: prefix + text });
        const cleaned = body.interactive.body.text;
        for (const option of options) assert.ok(!cleaned.split('\n').includes(option.label), `${flow.id}/${step.id}`);
        assert.ok(!cleaned.includes('Please choose one of:'));
        assert.ok(!cleaned.includes('📍 Saved location —'));
        if (step.id === 'locationChoice') assert.ok(cleaned.includes('Mumbai'));
        const action = body.interactive.action;
        assert.equal(action.buttons?.length || action.sections[0].rows.length, options.length);
      }
      assert.equal(message.text, text, 'shared website prompt must not be mutated');
    }
  }
});

test('all menu descriptions are omitted, including long-title fallbacks', async () => {
  const [body] = await capture({ text: 'Which record?', optionsStyle: 'list', options: [
    { value: 'one', label: 'A medical record with a very long filename.pdf', description: 'Verified today' },
    { value: 'two', label: 'Another medical record with a very long filename.pdf' },
  ] });
  assert.ok(body.interactive.action.sections[0].rows.every(row => !('description' in row) && row.title.length <= 24));
});

test('large pet menus retain every selectable ID without numbered text lists', async () => {
  const options = Array.from({ length: 23 }, (_, i) => ({ value: `pet:${i}`, label: `🐶 Buddy ${i}` }));
  const bodies = await capture({ text: `Which pet?\n${options.map((o, i) => `${i + 1}. Buddy ${i}`).join('\n')}\n\nPick one below or reply with a number.\n\nType "cancel" to back out.`, options });
  assert.equal(bodies.length, 3);
  assert.deepEqual(bodies.flatMap(b => b.interactive.action.sections[0].rows.map(r => r.id)), options.map(o => o.value));
  for (const body of bodies) {
    assert.equal(body.interactive.body.text, 'Which pet?\n\nType "cancel" to back out.');
    assert.ok(body.interactive.action.sections[0].rows.length <= 10);
  }
});

test('plain text, media captions and meaningful request details remain intact', async () => {
  const text = 'Dog\nCat\nAttach a file, or type "done".';
  assert.equal((await capture({ text }))[0].text.body, text);
  const media = { text, media: { url: 'https://example.com/file.pdf', filename: 'file.pdf', mimeType: 'application/pdf' } };
  assert.equal((await capture(media))[0].document.caption, text);
  const request = '🐶 donor request near Mumbai\n🕓 Pending — Buddy\n👤 Owner 📞 123';
  assert.equal((await capture({ text: request, options: [{ value: 'accept', label: '✅ I can help' }, { value: 'decline', label: '🙅 Not this time' }] }))[0].interactive.body.text, request);
});
