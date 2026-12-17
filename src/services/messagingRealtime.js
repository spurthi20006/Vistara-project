export async function subscribeToConversation({
  client,
  accessToken,
  conversationId,
  onMessage,
  onReadReceipt,
  onStatus,
}) {
  if (!client || !accessToken || !conversationId) {
    throw new Error('An authenticated Supabase session and conversation are required for Realtime.');
  }

  await client.realtime.setAuth(accessToken);
  const channel = client
    .channel(`conversation:${conversationId}`, { config: { private: true } })
    .on('broadcast', { event: 'INSERT' }, onMessage)
    .on('broadcast', { event: 'UPDATE' }, onReadReceipt)
    .subscribe(onStatus);

  return () => client.removeChannel(channel);
}

export async function subscribeToUserInbox({
  client,
  accessToken,
  userId,
  onConversationCreated,
  onMessageReceived,
  onStatus,
}) {
  if (!client || !accessToken || !userId) {
    throw new Error('An authenticated Supabase session and user are required for inbox Realtime.');
  }

  await client.realtime.setAuth(accessToken);
  const channel = client
    .channel(`user:${userId}`, { config: { private: true } })
    .on('broadcast', { event: 'conversation_created' }, onConversationCreated)
    .on('broadcast', { event: 'message_received' }, (payload) => {
      onMessageReceived?.(payload?.payload ?? payload);
    })
    .subscribe(onStatus);

  return () => client.removeChannel(channel);
}
