import { apiClient } from './apiClient.js';

function mapMessage(message = {}) {
  return {
    id: message.id,
    conversationId: message.conversationId,
    senderId: message.senderId,
    senderName: message.senderName || '',
    senderRole: String(message.senderRole || '').toLowerCase(),
    text: message.text || '',
    createdAt: message.createdAt || '',
    readAt: message.readAt || null,
  };
}

function mapConversation(conversation = {}) {
  const peer = conversation.peer || {};
  return {
    id: conversation.id,
    conversationId: conversation.id,
    peer: {
      id: peer.userId,
      userId: peer.userId,
      name: peer.fullName || '',
      role: String(peer.role || '').toLowerCase(),
      avatar: peer.avatarUrl || '',
    },
    canSend: Boolean(conversation.canSend),
    lastMessage: conversation.lastMessage ? mapMessage(conversation.lastMessage) : null,
    unreadCount: Number(conversation.unreadCount) || 0,
    messageCount: Number(conversation.messageCount) || 0,
    updatedAt: conversation.updatedAt || '',
  };
}

export function createMessagingService(client = apiClient) {
  return {
    async listConversations() {
      const result = await client.get('/conversations');
      return Array.isArray(result) ? result.map(mapConversation) : [];
    },

    async startConversation(targetUserId) {
      const result = await client.post('/conversations', { targetUserId });
      return mapConversation(result);
    },

    async getHistory(conversationId, page = 0, size = 50) {
      const result = await client.get(
        `/conversations/${encodeURIComponent(conversationId)}/messages`,
        { params: { page, size } }
      );
      return {
        ...result,
        content: Array.isArray(result?.content) ? result.content.map(mapMessage) : [],
      };
    },

    async sendMessage(conversationId, text) {
      const result = await client.post(
        `/conversations/${encodeURIComponent(conversationId)}/messages`,
        { text }
      );
      return mapMessage(result);
    },

    markRead(conversationId) {
      return client.request(`/conversations/${encodeURIComponent(conversationId)}/read`, {
        method: 'PATCH',
      });
    },
  };
}

export const messagingService = createMessagingService();
