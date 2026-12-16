import test from 'node:test';
import assert from 'node:assert/strict';
import { createMessagingService } from '../src/services/messagingService.js';

test('maps backend conversations and message receipt metadata', async () => {
  const service = createMessagingService({
    async get(path) {
      if (path === '/conversations') {
        return [{
          id: 'conversation-1',
          peer: { userId: 'peer-1', fullName: 'Alumni Peer', role: 'ALUMNI', avatarUrl: '/avatar.webp' },
          canSend: false,
          lastMessage: {
            id: 'message-1',
            conversationId: 'conversation-1',
            senderId: 'peer-1',
            senderName: 'Alumni Peer',
            senderRole: 'ALUMNI',
            text: 'History stays available.',
            createdAt: '2026-12-15T01:00:00Z',
            readAt: null,
          },
          unreadCount: 1,
          messageCount: 3,
          updatedAt: '2026-12-15T01:00:00Z',
        }];
      }
      return { content: [], number: 0, totalPages: 0 };
    },
  });

  const [conversation] = await service.listConversations();
  assert.equal(conversation.peer.role, 'alumni');
  assert.equal(conversation.canSend, false);
  assert.equal(conversation.lastMessage.text, 'History stays available.');
  assert.equal(conversation.unreadCount, 1);
});

test('requests message history pages and normalizes message data', async () => {
  const calls = [];
  const service = createMessagingService({
    async get(path, options) {
      calls.push({ path, options });
      return {
        content: [{
          id: 'message-1',
          senderId: 'user-1',
          senderRole: 'STUDENT',
          text: 'Hello',
          readAt: '2026-12-15T01:00:00Z',
        }],
        number: 2,
        size: 20,
        totalPages: 3,
      };
    },
  });

  const history = await service.getHistory('conversation/1', 2, 20);
  assert.equal(calls[0].path, '/conversations/conversation%2F1/messages');
  assert.deepEqual(calls[0].options.params, { page: 2, size: 20 });
  assert.equal(history.content[0].senderRole, 'student');
  assert.equal(history.content[0].readAt, '2026-12-15T01:00:00Z');
});

test('starts and sends through backend APIs without accepting client sender IDs', async () => {
  const calls = [];
  const service = createMessagingService({
    async post(path, body) {
      calls.push({ path, body });
      return path === '/conversations'
        ? { id: 'conversation-2', peer: { userId: body.targetUserId, role: 'STUDENT' } }
        : { id: 'message-2', senderId: 'authenticated-user', text: body.text };
    },
    async request(path, options) {
      calls.push({ path, options });
      return { readAt: '2026-12-15T01:00:00Z' };
    },
  });

  await service.startConversation('peer-2');
  const message = await service.sendMessage('conversation-2', 'Hello');
  const receipt = await service.markRead('conversation-2');

  assert.deepEqual(calls[0], {
    path: '/conversations',
    body: { targetUserId: 'peer-2' },
  });
  assert.deepEqual(calls[1], {
    path: '/conversations/conversation-2/messages',
    body: { text: 'Hello' },
  });
  assert.equal(message.senderId, 'authenticated-user');
  assert.equal(calls[2].options.method, 'PATCH');
  assert.equal(receipt.readAt, '2026-12-15T01:00:00Z');
});

test('propagates backend errors and never returns cached local messages', async () => {
  const expected = new Error('Backend is unavailable.');
  const service = createMessagingService({
    async get() {
      throw expected;
    },
  });

  await assert.rejects(service.listConversations(), (error) => error === expected);
});
