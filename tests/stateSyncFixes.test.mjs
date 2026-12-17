import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  appendOrMergeMessage,
  createOptimisticMessage,
  mapRealtimeRecordToMessage,
  markOptimisticMessageFailed,
  reconcileOptimisticMessage,
  retryOptimisticMessage,
} from '../src/utils/messagingState.js';

function readSource(relativePath) {
  return fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8');
}

test('Fix 1: NotificationContext exposes connectionEventVersion and ConnectionContext refreshes on connection notifications', () => {
  const notifCtx = readSource('src/context/NotificationContext.jsx');
  const connCtx = readSource('src/context/ConnectionContext.jsx');

  assert.match(notifCtx, /connectionEventVersion/);
  assert.match(notifCtx, /CONNECTION_REQUEST/);
  assert.match(notifCtx, /CONNECTION_ACCEPTED/);
  assert.match(connCtx, /useNotifications/);
  assert.match(connCtx, /connectionEventVersion/);
  assert.match(connCtx, /loadConnections\(\)/);
});

test('Fix 2: ProjectsPage, ProjectDetailPage, and ProfileDetailPage refresh projects on mount', () => {
  const projectsPage = readSource('src/pages/ProjectsPage.jsx');
  const projectDetailPage = readSource('src/pages/ProjectDetailPage.jsx');
  const profileDetailPage = readSource('src/pages/ProfileDetailPage.jsx');

  assert.match(projectsPage, /useEffect\(\(\)\s*=>\s*\{\s*void refreshProjects\(\);/s);
  assert.match(projectDetailPage, /useEffect\(\(\)\s*=>\s*\{\s*void refreshProjects\(\);/s);
  assert.match(profileDetailPage, /if\s*\(kind === 'student'\)\s*\{\s*void refreshProjects\(\);/s);
});

test('Fix 3: MyProfilePage refreshes currentUser immediately after avatar upload', () => {
  const myProfile = readSource('src/pages/MyProfilePage.jsx');
  assert.match(
    myProfile,
    /uploadProfileAvatar\(file[\s\S]*?setFormState\(\(prev\)\s*=>\s*\(\{ \.\.\.prev, avatar: result\.avatarUrl \}\)\);\s*await refreshCurrentUser\(\);/
  );
});

test('Fix 4 & Chat UX: optimistic sending, failure/retry, incoming Realtime merge, and duplicate prevention', () => {
  const tempMsg = createOptimisticMessage({
    tempId: 'temp-1',
    conversationId: 'conv-1',
    senderId: 'user-1',
    senderName: 'You',
    text: 'Hello there',
    createdAt: '2026-12-17T12:00:00.000Z',
  });
  assert.equal(tempMsg.deliveryStatus, 'sending');

  // Reconcile on API success
  const persisted = {
    id: 'msg-101',
    conversationId: 'conv-1',
    senderId: 'user-1',
    senderName: 'You',
    text: 'Hello there',
    createdAt: '2026-12-17T12:00:01.000Z',
    readAt: null,
  };
  let list = reconcileOptimisticMessage([tempMsg], 'temp-1', persisted);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'msg-101');
  assert.equal(list[0].deliveryStatus, 'sent');

  // Duplicate Realtime arrival for same persisted message ID does not duplicate
  const realtimeDup = mapRealtimeRecordToMessage({
    payload: {
      record: {
        id: 'msg-101',
        conversation_id: 'conv-1',
        sender_user_id: 'user-1',
        text: 'Hello there',
        created_at: '2026-12-17T12:00:01.000Z',
      },
    },
  });
  list = appendOrMergeMessage(list, realtimeDup);
  assert.equal(list.length, 1);

  // Incoming message from peer appends directly
  const peerMsg = mapRealtimeRecordToMessage(
    {
      payload: {
        record: {
          id: 'msg-102',
          conversation_id: 'conv-1',
          sender_user_id: 'user-2',
          text: 'Hi back!',
          created_at: '2026-12-17T12:00:05.000Z',
        },
      },
    },
    { id: 'user-2', name: 'Aarav', role: 'alumni' }
  );
  list = appendOrMergeMessage(list, peerMsg);
  assert.equal(list.length, 2);
  assert.equal(list[1].senderName, 'Aarav');

  // Failed send & retry transitions
  const failedTemp = createOptimisticMessage({
    tempId: 'temp-2',
    conversationId: 'conv-1',
    senderId: 'user-1',
    text: 'Retry me',
    createdAt: '2026-12-17T12:00:10.000Z',
  });
  let withFail = markOptimisticMessageFailed([...list, failedTemp], 'temp-2', 'Network error');
  assert.equal(withFail[2].deliveryStatus, 'failed');
  assert.equal(withFail[2].errorMessage, 'Network error');

  const retried = retryOptimisticMessage(withFail, 'temp-2');
  assert.equal(retried[2].deliveryStatus, 'sending');
  assert.equal(retried[2].errorMessage, '');
});

test('Fix 4 & Chat UX: inbox Realtime listens for message_received and background refreshes avoid full loading', () => {
  const rtSrc = readSource('src/services/messagingRealtime.js');
  const pageSrc = readSource('src/pages/MessagesPage.jsx');

  assert.match(rtSrc, /event:\s*'message_received'/);
  assert.match(pageSrc, /onMessageReceived:\s*\(\)\s*=>/);
  assert.match(pageSrc, /if\s*\(page === 0 && !background\)\s*setHistoryLoading\(true\)/);
  assert.match(pageSrc, /loadHistory\(selectedConversationId,\s*0,\s*false,\s*\{\s*background:\s*true\s*\}\)/);
});
