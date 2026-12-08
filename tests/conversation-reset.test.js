const { test } = require('node:test');
const assert = require('node:assert/strict');

// No database, Meta requests, or messages to real recipients in these tests.
process.env.WHATSAPP_ACCESS_TOKEN = 'test-token';
process.env.WHATSAPP_PHONE_NUMBER_ID = 'test-number';
const Conversation = require('../server/models/Conversation');
const { handle, MENU_STEP } = require('../server/services/messageProcessor');
const whatsapp = require('../server/channels/whatsappAdapter');
let conversation;
Conversation.findOneAndUpdate = async (_filter, _update, options) => {
  assert.equal(options.timestamps, false, 'loading must not refresh the inactivity clock');
  return conversation;
};
function setup(channel, extra = {}) {
  conversation = new Conversation({ channel, externalUserId: 'test-user', ...extra });
  conversation.save = async () => conversation;
  return conversation;
}
function incoming(text = '', extra = {}) {
  return handle({ channel: conversation.channel, externalUserId: 'test-user', text, ...extra });
}

for (const channel of ['whatsapp', 'mock']) {
  test(`${channel}: reset commands escape every pending step`, async () => {
    for (const command of ['cancel', 'restart', 'reset', 'start over', 'start again', 'menu', 'main menu', 'stop', 'exit', ' RESTART ']) {
      for (const pendingAction of ['pauseSelect', 'recordsPhone', 'recordsOtp', 'uploadRecordsSelect', 'uploadRecordsConfirm', 'uploadRecordsFile', 'viewRecordsSelect', 'donorAcceptPetSelect', null]) {
        const c = setup(channel, { pendingAction, flow: 'registerDonor', currentStepId: 'parentPhone', answers: { name: 'unfinished' }, history: ['name'], pendingPhone: '123', pendingPurpose: 'upload', pendingListType: 'sentSearches', pendingListOffset: 10, pendingDonorRequests: [{ requestId: '507f1f77bcf86cd799439011' }], pendingUnlimitedConfirmRequestId: '507f1f77bcf86cd799439011' });
        const replies = await incoming(command);
        assert.equal(c.currentStepId, 'menu');
        assert.equal(c.flow, null);
        assert.equal(c.answers.size, 0);
        assert.equal(c.pendingAction, null);
        assert.equal(c.pendingPhone, null);
        assert.equal(c.pendingPurpose, null);
        assert.equal(c.pendingListType, null);
        assert.equal(c.pendingListOffset, 0);
        assert.equal(c.pendingDonorRequests.length, 0);
        assert.equal(c.pendingUnlimitedConfirmRequestId, null);
        assert.deepEqual(replies.at(-1).options, MENU_STEP.options);
      }
    }
  });
  test(`${channel}: one hour expires stale input before processing it`, async () => {
    const c = setup(channel, { flow: 'registerDonor', pendingAction: 'uploadRecordsFile', lastInboundAt: new Date(Date.now() - 3600000), updatedAt: new Date() });
    const replies = await incoming('old answer', { payload: 'loadMore' });
    assert.equal(c.flow, null);
    assert.equal(c.pendingAction, null);
    assert.equal(c.currentStepId, 'menu');
    assert.ok(Date.now() - c.lastInboundAt.getTime() < 1000);
    assert.deepEqual(replies.at(-1).options, MENU_STEP.options);
  });
}

test('WhatsApp intro and menu rows are clean; website keeps its text', async () => {
  setup('whatsapp');
  const replies = await incoming('hi');
  assert.equal(replies.length, 1);
  assert.ok(replies[0].text.endsWith('What would you like to do?'));
  assert.ok(!replies[0].text.includes('🐶 Find'));
  let body;
  const originalFetch = global.fetch;
  global.fetch = async (_url, options) => { body = JSON.parse(options.body); return { ok: true }; };
  try {
    await whatsapp.send('test-user', replies[0]);
    assert.equal(body.interactive.action.button, 'Choose an option');
    assert.ok(body.interactive.action.sections[0].rows.every(row => !('description' in row)));
    await whatsapp.send('test-user', { text: 'Records', optionsStyle: 'list', options: [{ value: 'record', label: 'Record', description: 'Verified · today' }] });
    assert.equal(body.interactive.action.sections[0].rows[0].description, 'Verified · today');
  } finally { global.fetch = originalFetch; }
  setup('mock');
  const web = await incoming('hi');
  assert.equal(web.length, 2);
  assert.equal(web[1].text, MENU_STEP.prompt());
});

test('recent activity stays active, and duplicate deliveries do not extend activity', async () => {
  const lastInboundAt = new Date(Date.now() - 59 * 60000);
  const c = setup('mock', { currentStepId: 'menu', lastInboundAt, lastMessageId: 'duplicate' });
  assert.deepEqual(await incoming('restart', { messageId: 'duplicate' }), []);
  assert.equal(c.lastInboundAt.getTime(), lastInboundAt.getTime());
  const replies = await incoming('unrecognised input');
  assert.equal(replies.length, 1);
  assert.ok(!replies[0].text.includes('Hey, we’re Bloodhound'));
});

test('existing conversations use their old timestamp until first tracked inbound', async () => {
  setup('mock', { pendingAction: 'recordsOtp', updatedAt: new Date(Date.now() - 7200000) });
  await incoming('123456');
  assert.equal(conversation.pendingAction, null);
  assert.equal(conversation.currentStepId, 'menu');
});
