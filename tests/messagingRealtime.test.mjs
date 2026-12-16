import test from 'node:test';
import assert from 'node:assert/strict';
import {
  subscribeToConversation,
  subscribeToUserInbox,
} from '../src/services/messagingRealtime.js';

function createRealtimeClient() {
  const calls = [];
  const channel = {
    on(eventType, filter, callback) {
      calls.push({ eventType, filter, callback });
      return this;
    },
    subscribe(callback) {
      calls.push({ subscribe: true, callback });
      return this;
    },
  };
  return {
    calls,
    removed: null,
    realtime: {
      async setAuth(token) {
        calls.push({ authToken: token });
      },
    },
    channel(name, options) {
      calls.push({ channel: name, options });
      this.channelValue = channel;
      return channel;
    },
    removeChannel(value) {
      this.removed = value;
      calls.push({ removed: value });
    },
  };
}

test('sets the Supabase session token and joins a private conversation broadcast channel', async () => {
  const client = createRealtimeClient();
  const onMessage = () => {};
  const onReadReceipt = () => {};
  const remove = await subscribeToConversation({
    client,
    accessToken: 'user-access-token',
    conversationId: 'conversation-42',
    onMessage,
    onReadReceipt,
    onStatus: () => {},
  });

  assert.deepEqual(client.calls[0], { authToken: 'user-access-token' });
  assert.deepEqual(client.calls[1], {
    channel: 'conversation:conversation-42',
    options: { config: { private: true } },
  });
  assert.equal(client.calls[2].eventType, 'broadcast');
  assert.equal(client.calls[2].filter.event, 'INSERT');
  assert.equal(client.calls[2].callback, onMessage);
  assert.equal(client.calls[3].eventType, 'broadcast');
  assert.equal(client.calls[3].filter.event, 'UPDATE');
  assert.equal(client.calls[3].callback, onReadReceipt);

  await remove();
  assert.equal(client.removed, client.channelValue);
});

test('requires a valid authenticated conversation scope', async () => {
  const client = createRealtimeClient();
  await assert.rejects(
    subscribeToConversation({ client, accessToken: '', conversationId: 'conversation-1' }),
    /authenticated Supabase session/
  );
  assert.equal(client.calls.length, 0);
});

test('authorizes a private user inbox and listens only for new participant conversations', async () => {
  const client = createRealtimeClient();
  const onConversationCreated = () => {};
  const remove = await subscribeToUserInbox({
    client,
    accessToken: 'user-access-token',
    userId: 'app-user-42',
    onConversationCreated,
    onStatus: () => {},
  });

  assert.deepEqual(client.calls[0], { authToken: 'user-access-token' });
  assert.deepEqual(client.calls[1], {
    channel: 'user:app-user-42',
    options: { config: { private: true } },
  });
  assert.equal(client.calls[2].eventType, 'broadcast');
  assert.equal(client.calls[2].filter.event, 'conversation_created');
  assert.equal(client.calls[2].callback, onConversationCreated);

  await remove();
  assert.equal(client.removed, client.channelValue);
});
