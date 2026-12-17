/**
 * Pure state helpers for optimistic message delivery, Realtime message merging,
 * duplicate prevention, and failure/retry state transitions in MessagesPage.
 */

export function sortMessagesChronologically(messages = []) {
  return [...messages].sort((a, b) =>
    String(a?.createdAt || '').localeCompare(String(b?.createdAt || ''))
  );
}

export function createOptimisticMessage({
  tempId,
  conversationId,
  senderId,
  senderName = 'You',
  text,
  createdAt = new Date().toISOString(),
}) {
  return {
    id: tempId,
    clientTempId: tempId,
    conversationId: conversationId || '',
    senderId: senderId || '',
    senderName,
    senderRole: '',
    text,
    createdAt,
    readAt: null,
    deliveryStatus: 'sending',
    errorMessage: '',
  };
}

export function mapRealtimeRecordToMessage(payload, fallbackPeer = null) {
  const record = payload?.payload?.record || payload?.record || payload?.new || null;
  if (!record || !record.id || typeof record.text !== 'string') {
    return null;
  }
  const senderId = record.sender_user_id || record.senderId || '';
  return {
    id: String(record.id),
    conversationId: String(record.conversation_id || record.conversationId || ''),
    senderId: String(senderId),
    senderName:
      fallbackPeer && String(fallbackPeer.id) === String(senderId)
        ? fallbackPeer.name || ''
        : '',
    senderRole:
      fallbackPeer && String(fallbackPeer.id) === String(senderId)
        ? fallbackPeer.role || ''
        : '',
    text: record.text,
    createdAt: record.created_at || record.createdAt || new Date().toISOString(),
    readAt: record.read_at || record.readAt || null,
    deliveryStatus: 'sent',
    errorMessage: '',
  };
}

export function appendOrMergeMessage(messages = [], incoming) {
  if (!incoming || !incoming.id) return messages;

  const existingByIdIndex = messages.findIndex((item) => item.id === incoming.id);
  if (existingByIdIndex >= 0) {
    const next = [...messages];
    next[existingByIdIndex] = {
      ...next[existingByIdIndex],
      ...incoming,
      deliveryStatus: 'sent',
      errorMessage: '',
    };
    return sortMessagesChronologically(next);
  }

  // Reconcile if Realtime arrived before the POST response replaced a matching in-flight optimistic message
  const matchingOptimisticIndex = messages.findIndex(
    (item) =>
      item.deliveryStatus === 'sending' &&
      item.senderId === incoming.senderId &&
      item.text === incoming.text
  );
  if (matchingOptimisticIndex >= 0) {
    const next = [...messages];
    next[matchingOptimisticIndex] = {
      ...incoming,
      deliveryStatus: 'sent',
      errorMessage: '',
    };
    return sortMessagesChronologically(next);
  }

  return sortMessagesChronologically([
    ...messages,
    { ...incoming, deliveryStatus: 'sent', errorMessage: '' },
  ]);
}

export function reconcileOptimisticMessage(messages = [], tempId, persisted) {
  if (!persisted || !persisted.id) return messages;
  const hasPersistedAlready = messages.some(
    (item) => item.id === persisted.id && item.id !== tempId
  );
  const filtered = messages.filter((item) => item.id !== tempId);
  if (hasPersistedAlready) {
    return sortMessagesChronologically(
      filtered.map((item) =>
        item.id === persisted.id
          ? { ...item, ...persisted, deliveryStatus: 'sent', errorMessage: '' }
          : item
      )
    );
  }
  return sortMessagesChronologically([
    ...filtered,
    { ...persisted, deliveryStatus: 'sent', errorMessage: '' },
  ]);
}

export function markOptimisticMessageFailed(messages = [], tempId, errorMessage) {
  return messages.map((item) =>
    item.id === tempId
      ? {
          ...item,
          deliveryStatus: 'failed',
          errorMessage: errorMessage || 'Message failed to send.',
        }
      : item
  );
}

export function retryOptimisticMessage(messages = [], tempId) {
  return messages.map((item) =>
    item.id === tempId
      ? {
          ...item,
          deliveryStatus: 'sending',
          errorMessage: '',
        }
      : item
  );
}
