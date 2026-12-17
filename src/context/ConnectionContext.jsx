import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  applyConnectionResponse,
  canManageConnections,
  connectionService,
  removeConnectionFromOverview,
} from '../services/connectionService.js';
import { useNotifications } from './NotificationContext.jsx';

const ConnectionContext = createContext(null);
const EMPTY_OVERVIEW = {
  connected: [],
  incoming: [],
  outgoing: [],
  peerStatusMap: {},
  connectedCount: 0,
  incomingCount: 0,
  outgoingCount: 0,
};

export function ConnectionProvider({ currentUser, children }) {
  const { connectionEventVersion = 0 } = useNotifications();
  const role = currentUser?.role || '';
  const userId = currentUser?.id || '';
  const canManage = Boolean(userId && canManageConnections(role));
  const [overview, setOverview] = useState(EMPTY_OVERVIEW);
  const [loading, setLoading] = useState(canManage);
  const [loadedForUser, setLoadedForUser] = useState('');
  const [error, setError] = useState('');
  const requestSequence = useRef(0);

  const loadConnections = useCallback(async () => {
    const requestId = ++requestSequence.current;
    if (!canManage) {
      setOverview(EMPTY_OVERVIEW);
      setLoading(false);
      setLoadedForUser('');
      setError('');
      return false;
    }

    setLoading(true);
    setError('');
    try {
      const result = await connectionService.list(role);
      if (requestId === requestSequence.current) {
        setOverview(result);
      }
      return true;
    } catch (loadError) {
      if (requestId === requestSequence.current) {
        setError(loadError.message || 'Could not load connections.');
      }
      return false;
    } finally {
      if (requestId === requestSequence.current) {
        setLoading(false);
        setLoadedForUser(userId);
      }
    }
  }, [canManage, role, userId]);

  useEffect(() => {
    requestSequence.current += 1;
    setOverview(EMPTY_OVERVIEW);
    setLoadedForUser('');
    if (!canManage) {
      setLoading(false);
      setError('');
      return undefined;
    }
    setLoading(true);
    void loadConnections();
    return undefined;
  }, [canManage, userId, loadConnections]);

  useEffect(() => {
    if (!canManage || connectionEventVersion <= 0) return;
    void loadConnections();
  }, [canManage, connectionEventVersion, loadConnections]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('vistara-peers-by-user');
        window.localStorage.removeItem('vistara-incoming-requests-v1');
      } catch (error) {
        console.warn('Could not clear obsolete connection data from localStorage.', error);
      }
    }
  }, []);

  const sendRequest = useCallback(
    async (targetUserId) => {
      const result = await connectionService.sendRequest(role, targetUserId);
      setOverview((current) => applyConnectionResponse(current, result));
      setError('');
      return result;
    },
    [role]
  );

  const acceptRequest = useCallback(
    async (targetUserId) => {
      const result = await connectionService.acceptRequest(role, targetUserId);
      setOverview((current) => applyConnectionResponse(current, result));
      setError('');
      return result;
    },
    [role]
  );

  const removeConnection = useCallback(
    async (targetUserId) => {
      await connectionService.remove(role, targetUserId);
      setOverview((current) => removeConnectionFromOverview(current, targetUserId));
      setError('');
    },
    [role]
  );

  const refreshConnectionStatus = useCallback(
    async (targetUserId) => {
      const result = await connectionService.getStatus(role, targetUserId);
      setOverview((current) => ({
        ...current,
        peerStatusMap: {
          ...current.peerStatusMap,
          [result.targetUserId]: result.viewerState,
        },
      }));
      return result;
    },
    [role]
  );

  const value = useMemo(
    () => ({
      canManage,
      loading: canManage && (loading || loadedForUser !== userId),
      error,
      overview,
      connected: overview.connected,
      incoming: overview.incoming,
      outgoing: overview.outgoing,
      peerStates: overview.peerStatusMap,
      getConnectionState: (targetUserId) =>
        overview.peerStatusMap[targetUserId] || 'NONE',
      loadConnections,
      sendRequest,
      acceptRequest,
      removeConnection,
      refreshConnectionStatus,
    }),
    [
      canManage,
      loading,
      loadedForUser,
      error,
      overview,
      loadConnections,
      sendRequest,
      acceptRequest,
      removeConnection,
      refreshConnectionStatus,
    ]
  );

  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>;
}

export function useConnections() {
  const context = useContext(ConnectionContext);
  if (!context) {
    throw new Error('useConnections must be used within a ConnectionProvider');
  }
  return context;
}
