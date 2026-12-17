export async function subscribeToNotifications({
  client,
  accessToken,
  userId,
  onEvent,
  onStatus,
}) {
  if (!client || !accessToken || !userId) {
    throw new Error('An authenticated Supabase session and user are required for notification Realtime.');
  }

  await client.realtime.setAuth(accessToken);
  const channel = client
    .channel(`notifications:${userId}`, { config: { private: true } })
    .on('broadcast', { event: 'INSERT' }, (payload) => onEvent?.('INSERT', payload?.payload ?? payload))
    .on('broadcast', { event: 'UPDATE' }, (payload) => onEvent?.('UPDATE', payload?.payload ?? payload))
    .on('broadcast', { event: 'DELETE' }, (payload) => onEvent?.('DELETE', payload?.payload ?? payload))
    .subscribe(onStatus);

  return () => client.removeChannel(channel);
}
