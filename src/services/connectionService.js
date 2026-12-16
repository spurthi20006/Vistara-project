import { apiClient } from './apiClient.js';

const CONNECTION_ROLES = new Set(['student', 'alumni']);
const VIEWER_STATES = new Set(['NONE', 'PENDING', 'INCOMING', 'CONNECTED']);

export function canManageConnections(role) {
  return CONNECTION_ROLES.has(String(role || '').toLowerCase());
}

function assertConnectionRole(role) {
  if (!canManageConnections(role)) {
    throw new Error('Only Student and Alumni accounts can manage connections.');
  }
}

function normalizeState(state) {
  const normalized = String(state || '').toUpperCase();
  return VIEWER_STATES.has(normalized) ? normalized : 'NONE';
}

function mapPeer(peer = {}) {
  return {
    id: peer.userId,
    userId: peer.userId,
    name: peer.fullName || '',
    role: String(peer.role || '').toLowerCase(),
    avatar: peer.avatarUrl || '',
    branchCode: peer.branchCode || '',
    department: peer.branchName || peer.branchCode || '',
    subtitle: peer.subtitle || '',
    targetUrl: peer.targetUrl || '',
  };
}

export function mapConnectionResponse(dto) {
  return {
    id: dto.connectionId,
    connectionId: dto.connectionId,
    status: String(dto.status || '').toUpperCase(),
    viewerState: normalizeState(dto.viewerState),
    requesterUserId: dto.requesterUserId,
    recipientUserId: dto.recipientUserId,
    peer: mapPeer(dto.peer),
    createdAt: dto.createdAt || null,
    updatedAt: dto.updatedAt || null,
  };
}

function mapConnectionList(items) {
  return Array.isArray(items) ? items.map(mapConnectionResponse) : [];
}

function mapOverview(dto = {}) {
  const connected = mapConnectionList(dto.connected);
  const incoming = mapConnectionList(dto.incoming);
  const outgoing = mapConnectionList(dto.outgoing);
  const peerStatusMap = {};
  if (dto.peerStatusMap && typeof dto.peerStatusMap === 'object') {
    Object.entries(dto.peerStatusMap).forEach(([userId, state]) => {
      peerStatusMap[userId] = normalizeState(state);
    });
  }

  return {
    connected,
    incoming,
    outgoing,
    peerStatusMap,
    connectedCount: Number(dto.connectedCount) || connected.length,
    incomingCount: Number(dto.incomingCount) || incoming.length,
    outgoingCount: Number(dto.outgoingCount) || outgoing.length,
  };
}

export function applyConnectionResponse(overview, response) {
  const current = overview || mapOverview();
  const peerId = response.peer.userId;
  const next = {
    ...current,
    connected: current.connected.filter((item) => item.peer.userId !== peerId),
    incoming: current.incoming.filter((item) => item.peer.userId !== peerId),
    outgoing: current.outgoing.filter((item) => item.peer.userId !== peerId),
    peerStatusMap: { ...current.peerStatusMap, [peerId]: response.viewerState },
  };

  if (response.viewerState === 'CONNECTED') next.connected.push(response);
  if (response.viewerState === 'INCOMING') next.incoming.push(response);
  if (response.viewerState === 'PENDING') next.outgoing.push(response);

  next.connectedCount = next.connected.length;
  next.incomingCount = next.incoming.length;
  next.outgoingCount = next.outgoing.length;
  return next;
}

export function removeConnectionFromOverview(overview, peerId) {
  const current = overview || mapOverview();
  const peerKey = String(peerId);
  const peerStatusMap = { ...current.peerStatusMap };
  delete peerStatusMap[peerKey];
  const connected = current.connected.filter((item) => String(item.peer.userId) !== peerKey);
  const incoming = current.incoming.filter((item) => String(item.peer.userId) !== peerKey);
  const outgoing = current.outgoing.filter((item) => String(item.peer.userId) !== peerKey);

  return {
    connected,
    incoming,
    outgoing,
    peerStatusMap,
    connectedCount: connected.length,
    incomingCount: incoming.length,
    outgoingCount: outgoing.length,
  };
}

export function createConnectionService(client = apiClient) {
  return {
    async list(role) {
      assertConnectionRole(role);
      return mapOverview(await client.get('/connections'));
    },

    async getStatus(role, targetUserId) {
      assertConnectionRole(role);
      const response = await client.get(`/connections/with/${encodeURIComponent(targetUserId)}`);
      return {
        targetUserId: response.targetUserId,
        connectionId: response.connectionId || null,
        viewerState: normalizeState(response.viewerState),
      };
    },

    async sendRequest(role, targetUserId) {
      assertConnectionRole(role);
      return mapConnectionResponse(
        await client.post(`/connections/requests/${encodeURIComponent(targetUserId)}`)
      );
    },

    async acceptRequest(role, targetUserId) {
      assertConnectionRole(role);
      return mapConnectionResponse(
        await client.post(`/connections/with/${encodeURIComponent(targetUserId)}/accept`)
      );
    },

    async remove(role, targetUserId) {
      assertConnectionRole(role);
      await client.delete(`/connections/with/${encodeURIComponent(targetUserId)}`);
    },
  };
}

export const connectionService = createConnectionService();
