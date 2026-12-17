import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { useAppData } from '../context/AppDataContext';
import { useConnections } from '../context/ConnectionContext';
import { useToast } from '../hooks/useToast';
import { messagingService } from '../services/messagingService';
import { subscribeToConversation, subscribeToUserInbox } from '../services/messagingRealtime';
import { supabase } from '../services/supabaseClient';
import {
  appendOrMergeMessage,
  createOptimisticMessage,
  markOptimisticMessageFailed,
  mapRealtimeRecordToMessage,
  reconcileOptimisticMessage,
  retryOptimisticMessage,
} from '../utils/messagingState';
import './MessagesPage.css';

const HISTORY_PAGE_SIZE = 50;

function formatMessageTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function roleLabel(role) {
  return role === 'alumni' ? 'Alumni' : 'Student';
}

export function MessagesPage() {
  const { currentUser, authSession } = useAppData();
  const {
    connected,
    loadConnections,
    loading: connectionsLoading,
  } = useConnections();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [draft, setDraft] = useState('');
  const [mobileShowThread, setMobileShowThread] = useState(() => Boolean(searchParams.get('to')));
  const [conversations, setConversations] = useState([]);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [conversationError, setConversationError] = useState('');
  const [messages, setMessages] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyPage, setHistoryPage] = useState({ number: 0, totalPages: 0 });
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState('connecting');
  const threadEndRef = useRef(null);
  const historyRequestSequence = useRef(0);

  const refreshConversations = useCallback(async () => {
    const result = await messagingService.listConversations();
    setConversations(result);
    setConversationError('');
    return result;
  }, []);

  useEffect(() => {
    let active = true;
    setConversationsLoading(true);
    setConversations([]);
    if (!currentUser?.id) {
      setConversationsLoading(false);
      return undefined;
    }

    messagingService.listConversations()
      .then((result) => {
        if (active) {
          setConversations(result);
          setConversationError('');
        }
      })
      .catch((error) => {
        if (active) {
          setConversationError(error?.message || 'Unable to load conversations.');
        }
      })
      .finally(() => {
        if (active) setConversationsLoading(false);
      });

    return () => {
      active = false;
      historyRequestSequence.current += 1;
    };
  }, [currentUser?.id]);

  useEffect(() => {
    const accessToken = authSession?.access_token;
    if (!currentUser?.id || !accessToken || !supabase) return undefined;

    let active = true;
    let unsubscribe;
    subscribeToUserInbox({
      client: supabase,
      accessToken,
      userId: currentUser.id,
      onConversationCreated: () => {
        void refreshConversations().catch((error) => {
          setConversationError(error?.message || 'Unable to refresh conversations.');
        });
      },
      onMessageReceived: () => {
        void refreshConversations().catch((error) => {
          setConversationError(error?.message || 'Unable to refresh conversations.');
        });
      },
      onStatus: (status) => {
        if (active && (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')) {
          setConversationError('Live inbox updates are unavailable. Reload conversations to see new chats.');
        }
      },
    })
      .then((removeChannel) => {
        if (active) unsubscribe = removeChannel;
        else void removeChannel();
      })
      .catch((error) => {
        if (active) setConversationError(error?.message || 'Unable to subscribe to new conversations.');
        console.error('Unable to authenticate the messaging inbox Realtime connection.', error);
      });

    return () => {
      active = false;
      if (unsubscribe) void unsubscribe();
    };
  }, [authSession?.access_token, currentUser?.id, refreshConversations]);

  const contacts = useMemo(() => {
    const contactsById = new Map();
    conversations.forEach((conversation) => {
      contactsById.set(conversation.peer.id, {
        ...conversation.peer,
        conversationId: conversation.id,
        canSend: false,
        lastMessage: conversation.lastMessage,
        unreadCount: conversation.unreadCount,
        messageCount: conversation.messageCount,
      });
    });

    (connected || []).forEach((connection) => {
      const peer = connection.peer;
      if (!peer?.userId) return;
      const existing = contactsById.get(peer.userId);
      contactsById.set(peer.userId, {
        ...peer,
        id: peer.userId,
        role: String(peer.role || '').toLowerCase(),
        conversationId: existing?.conversationId || null,
        canSend: true,
        lastMessage: existing?.lastMessage || null,
        unreadCount: existing?.unreadCount || 0,
        messageCount: existing?.messageCount || 0,
        subtitle: peer.subtitle || '',
        targetUrl: peer.targetUrl || '',
      });
    });

    return [...contactsById.values()];
  }, [connected, conversations]);

  const filteredContacts = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return contacts.filter((contact) => {
      if (roleFilter !== 'all' && contact.role !== roleFilter) return false;
      return !query || `${contact.name} ${contact.subtitle || ''} ${roleLabel(contact.role)}`
        .toLowerCase()
        .includes(query);
    });
  }, [contacts, roleFilter, searchTerm]);

  const requestedContactId = searchParams.get('to');
  const selectedContact = useMemo(() => {
    if (requestedContactId) {
      const match = contacts.find((contact) => contact.id === requestedContactId);
      if (match) return match;
    }
    return filteredContacts[0] || contacts[0] || null;
  }, [contacts, filteredContacts, requestedContactId]);

  const selectedConversationId = selectedContact?.conversationId || null;

  useEffect(() => {
    if (requestedContactId) setMobileShowThread(true);
  }, [requestedContactId]);

  const loadHistory = useCallback(async (conversationId, page = 0, prepend = false, { background = false } = {}) => {
    if (!conversationId) return false;
    const requestId = ++historyRequestSequence.current;
    if (page === 0 && !background) setHistoryLoading(true);
    else if (page > 0) setLoadingOlder(true);
    if (!background) setHistoryError('');
    try {
      const result = await messagingService.getHistory(conversationId, page, HISTORY_PAGE_SIZE);
      if (requestId !== historyRequestSequence.current) return false;
      const chronological = result.content.slice().reverse();
      setMessages((current) => {
        if (!prepend && !background) return chronological;
        if (prepend) {
          const existingIds = new Set(current.map((message) => message.id));
          return [
            ...chronological.filter((message) => !existingIds.has(message.id)),
            ...current,
          ];
        }
        // Background refresh: preserve any in-flight or failed optimistic messages
        const localPending = current.filter(
          (message) => message.deliveryStatus === 'sending' || message.deliveryStatus === 'failed'
        );
        let merged = chronological;
        for (const pending of localPending) {
          if (!merged.some((item) => item.id === pending.id)) {
            merged = [...merged, pending];
          }
        }
        return merged;
      });
      setHistoryPage({
        number: Number(result.number) || 0,
        totalPages: Number(result.totalPages) || 0,
      });
      return true;
    } catch (error) {
      if (requestId === historyRequestSequence.current && !background) {
        setHistoryError(error?.message || 'Unable to load message history.');
      }
      return false;
    } finally {
      if (requestId === historyRequestSequence.current) {
        setHistoryLoading(false);
        setLoadingOlder(false);
      }
    }
  }, []);

  useEffect(() => {
    historyRequestSequence.current += 1;
    setMessages([]);
    setHistoryPage({ number: 0, totalPages: 0 });
    setHistoryError('');
    if (!selectedConversationId) {
      setHistoryLoading(false);
      return undefined;
    }

    let active = true;
    void loadHistory(selectedConversationId, 0).then(async (loaded) => {
      if (!active || !loaded) return;
      try {
        await messagingService.markRead(selectedConversationId);
      } catch (error) {
        if (active) setHistoryError(error?.message || 'Unable to update the read receipt.');
      }
      if (active) {
        await refreshConversations().catch((error) => {
          setConversationError(error?.message || 'Unable to refresh conversations.');
        });
      }
    });

    return () => {
      active = false;
      historyRequestSequence.current += 1;
    };
  }, [loadHistory, refreshConversations, selectedConversationId]);

  const refreshActiveHistoryBackground = useCallback(async () => {
    if (selectedConversationId) {
      await loadHistory(selectedConversationId, 0, false, { background: true });
    }
  }, [loadHistory, selectedConversationId]);

  useEffect(() => {
    const accessToken = authSession?.access_token;
    if (!selectedConversationId || !accessToken || !supabase) {
      setRealtimeStatus('unavailable');
      return undefined;
    }

    let active = true;
    let unsubscribe;
    setRealtimeStatus('connecting');

    subscribeToConversation({
      client: supabase,
      accessToken,
      conversationId: selectedConversationId,
      onMessage: (payload) => {
        const mapped = mapRealtimeRecordToMessage(payload, selectedContact);
        if (mapped) {
          setMessages((current) => appendOrMergeMessage(current, mapped));
        } else {
          void refreshActiveHistoryBackground();
        }
        const senderId = mapped?.senderId
          || payload?.payload?.record?.sender_user_id
          || payload?.record?.sender_user_id
          || payload?.new?.sender_user_id;
        if (!senderId || senderId !== currentUser?.id) {
          messagingService.markRead(selectedConversationId)
            .then(() => refreshConversations().catch((error) => {
              setConversationError(error?.message || 'Unable to refresh conversations.');
            }))
            .catch((error) => setHistoryError(error?.message || 'Unable to update the read receipt.'));
        }
      },
      onReadReceipt: () => {
        void refreshActiveHistoryBackground();
        void refreshConversations().catch((error) => {
          setConversationError(error?.message || 'Unable to refresh conversations.');
        });
      },
      onStatus: (status) => {
        if (!active) return;
        if (status === 'SUBSCRIBED') setRealtimeStatus('connected');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setRealtimeStatus('error');
        else if (status === 'CLOSED') setRealtimeStatus('disconnected');
        else setRealtimeStatus('connecting');
      },
    })
      .then((removeChannel) => {
        if (active) unsubscribe = removeChannel;
        else void removeChannel();
      })
      .catch((error) => {
        if (active) setRealtimeStatus('error');
        console.error('Unable to authenticate the messaging Realtime connection.', error);
      });

    return () => {
      active = false;
      if (unsubscribe) void unsubscribe();
    };
  }, [
    authSession?.access_token,
    currentUser?.id,
    refreshActiveHistoryBackground,
    refreshConversations,
    selectedContact,
    selectedConversationId,
  ]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, selectedContact?.id]);

  const handleSelectContact = (contactId) => {
    setMobileShowThread(true);
    setSearchParams({ to: contactId });
  };

  const deliverOptimisticMessage = useCallback(
    async ({ tempId, contact, text }) => {
      try {
        let conversationId = contact.conversationId;
        if (!conversationId) {
          const conversation = await messagingService.startConversation(contact.id);
          conversationId = conversation.id;
          await refreshConversations().catch((error) => {
            setConversationError(error?.message || 'Unable to refresh conversations.');
          });
        }
        const persisted = await messagingService.sendMessage(conversationId, text);
        setMessages((current) => reconcileOptimisticMessage(current, tempId, persisted));
        await refreshConversations().catch((error) => {
          setConversationError(error?.message || 'Unable to refresh conversations.');
        });
      } catch (error) {
        const errorMessage = error?.message || 'Unable to send this message.';
        setMessages((current) => markOptimisticMessageFailed(current, tempId, errorMessage));
        if (error?.status === 403) {
          await Promise.all([
            loadConnections(),
            refreshConversations().catch((refreshError) => {
              setConversationError(refreshError?.message || 'Unable to refresh conversations.');
            }),
          ]);
        }
        showToast({
          type: 'error',
          title: 'Message not sent',
          message: errorMessage,
        });
      }
    },
    [loadConnections, refreshConversations, showToast]
  );

  const handleSend = async (event) => {
    event.preventDefault();
    if (!selectedContact || !currentUser) return;

    const trimmed = draft.trim();
    if (!trimmed) {
      showToast({
        type: 'error',
        title: 'Message is empty',
        message: 'Type a message before sending.',
      });
      return;
    }
    if (!selectedContact.canSend) {
      showToast({
        type: 'error',
        title: 'Connection required',
        message: 'An accepted connection is required to send messages.',
      });
      return;
    }

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimistic = createOptimisticMessage({
      tempId,
      conversationId: selectedContact.conversationId,
      senderId: currentUser.id,
      senderName: currentUser.name || 'You',
      text: trimmed,
    });
    setHistoryError('');
    setDraft('');
    setMessages((current) => [...current, optimistic]);
    setSending(true);
    try {
      await deliverOptimisticMessage({ tempId, contact: selectedContact, text: trimmed });
    } finally {
      setSending(false);
    }
  };

  const handleRetryMessage = async (failedMessage) => {
    if (!selectedContact || !failedMessage?.id) return;
    setMessages((current) => retryOptimisticMessage(current, failedMessage.id));
    await deliverOptimisticMessage({
      tempId: failedMessage.id,
      contact: selectedContact,
      text: failedMessage.text,
    });
  };

  const handleLoadOlder = () => {
    if (selectedConversationId && historyPage.number + 1 < historyPage.totalPages) {
      void loadHistory(selectedConversationId, historyPage.number + 1, true);
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSend(event);
    }
  };

  const profileUrl = selectedContact?.role === 'alumni'
    ? `/alumni/${selectedContact.id}`
    : `/students/${selectedContact?.id}`;

  return (
    <section className="messages-fullscreen-page">
      <PageMeta
        title="Messages"
        description="Direct messaging and conversation history between students and alumni on Vistara."
      />
      <h1 className="sr-only">Messages</h1>

      <div className={`messages-shell ${mobileShowThread ? 'is-thread-open' : 'is-list-open'}`}>
        <aside className="messages-sidebar" aria-label="Conversations">
          <div className="messages-sidebar-head">
            <h2 className="messages-sidebar-title">Chats</h2>
            <label htmlFor="messages-contact-search" className="sr-only">
              Search connected students and alumni
            </label>
            <input
              id="messages-contact-search"
              type="search"
              className="form-input messages-search-input"
              placeholder="Search connected students & alumni..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
            <div className="messages-role-tabs" role="group" aria-label="Filter conversations">
              {[
                { key: 'all', label: 'All' },
                { key: 'student', label: 'Students' },
                { key: 'alumni', label: 'Alumni' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  className={`btn btn-sm messages-role-tab ${
                    roleFilter === tab.key ? 'btn-primary' : 'btn-outline'
                  }`}
                  onClick={() => setRoleFilter(tab.key)}
                  aria-pressed={roleFilter === tab.key}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="messages-contact-list" role="list">
            {conversationsLoading || connectionsLoading ? (
              <p className="card-muted messages-empty-list">Loading conversations...</p>
            ) : conversationError ? (
              <div className="messages-empty-list" role="alert">
                <p className="card-muted">{conversationError}</p>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => {
                  setConversationsLoading(true);
                  refreshConversations()
                    .catch((error) => setConversationError(error?.message || 'Unable to load conversations.'))
                    .finally(() => setConversationsLoading(false));
                }}>
                  Retry
                </button>
              </div>
            ) : filteredContacts.length === 0 ? (
              <p className="card-muted messages-empty-list">
                No conversations yet. Connect with a Student or Alumni to start messaging.
              </p>
            ) : (
              filteredContacts.map((person) => {
                const isActive = selectedContact?.id === person.id;
                return (
                  <button
                    key={person.id}
                    type="button"
                    role="listitem"
                    className={`messages-contact-item ${isActive ? 'is-active' : ''}`}
                    onClick={() => handleSelectContact(person.id)}
                  >
                    {person.avatar ? (
                      <img
                        src={person.avatar}
                        alt={`${person.name} avatar`}
                        width="44"
                        height="44"
                        loading="lazy"
                        className="messages-contact-avatar"
                      />
                    ) : (
                      <span className="messages-contact-avatar messages-avatar-fallback" aria-hidden="true">
                        {person.name?.charAt(0) || '?'}
                      </span>
                    )}
                    <div className="messages-contact-meta">
                      <div className="messages-contact-top">
                        <span className="messages-contact-name">{person.name}</span>
                        {(person.unreadCount > 0 || person.messageCount > 0) && (
                          <span className="messages-count-badge">
                            {person.unreadCount > 0 ? person.unreadCount : person.messageCount}
                          </span>
                        )}
                      </div>
                      <span className="messages-contact-sub">
                        {roleLabel(person.role)}{person.subtitle ? ` · ${person.subtitle}` : ''}
                      </span>
                      {person.lastMessage && (
                        <div className="messages-contact-preview-row">
                          <span className="messages-contact-preview">{person.lastMessage.text}</span>
                          <span className="messages-contact-time">
                            {formatMessageTime(person.lastMessage.createdAt)}
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <div className="messages-chat-panel">
          {selectedContact ? (
            <>
              <header className="messages-chat-header">
                <div className="messages-chat-person">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm messages-back-btn"
                    onClick={() => setMobileShowThread(false)}
                    aria-label="Back to chats list"
                  >
                    &larr; Chats
                  </button>
                  {selectedContact.avatar ? (
                    <img
                      src={selectedContact.avatar}
                      alt={`${selectedContact.name} portrait`}
                      width="48"
                      height="48"
                      loading="lazy"
                      className="messages-contact-avatar"
                    />
                  ) : (
                    <span className="messages-contact-avatar messages-avatar-fallback" aria-hidden="true">
                      {selectedContact.name?.charAt(0) || '?'}
                    </span>
                  )}
                  <div className="messages-chat-person-text">
                    <h2 className="messages-chat-name">{selectedContact.name}</h2>
                    <p className="messages-chat-role">
                      {roleLabel(selectedContact.role)}
                      {!selectedContact.canSend && selectedContact.conversationId
                        ? ' · Connection removed — history is read-only'
                        : selectedContact.subtitle
                          ? ` · ${selectedContact.subtitle}`
                          : ''}
                    </p>
                  </div>
                </div>
                <div className="messages-header-actions">
                  {selectedContact.conversationId && (
                    <span className={`messages-realtime-status is-${realtimeStatus}`} aria-live="polite">
                      {realtimeStatus === 'connected'
                        ? 'Live'
                        : realtimeStatus === 'unavailable'
                          ? 'Live updates unavailable'
                          : realtimeStatus === 'error'
                            ? 'Reconnecting...'
                            : realtimeStatus === 'disconnected'
                              ? 'Disconnected'
                              : 'Connecting...'}
                    </span>
                  )}
                  {selectedContact.targetUrl && (
                    <Link to={selectedContact.targetUrl} className="btn btn-outline btn-sm">
                      View Profile
                    </Link>
                  )}
                  {!selectedContact.targetUrl && selectedContact.id && (
                    <Link to={profileUrl} className="btn btn-outline btn-sm">
                      View Profile
                    </Link>
                  )}
                </div>
              </header>

              <div className="messages-thread" role="log" aria-live="polite" aria-label="Message history">
                {historyPage.number + 1 < historyPage.totalPages && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm messages-load-older"
                    onClick={handleLoadOlder}
                    disabled={loadingOlder}
                  >
                    {loadingOlder ? 'Loading...' : 'Load older messages'}
                  </button>
                )}
                {historyError && <p className="messages-error" role="alert">{historyError}</p>}
                {historyLoading ? (
                  <p className="card-muted messages-empty-thread">Loading message history...</p>
                ) : messages.length === 0 ? (
                  <div className="messages-empty-thread">
                    <p className="card-muted">
                      {selectedContact.conversationId
                        ? `No messages yet with ${selectedContact.name}.`
                        : `No conversation yet with ${selectedContact.name}. Say hello to start one.`}
                    </p>
                  </div>
                ) : (
                  messages.map((message) => {
                    const isMine = message.senderId === currentUser?.id;
                    const isSendingMsg = message.deliveryStatus === 'sending';
                    const isFailedMsg = message.deliveryStatus === 'failed';
                    const statusLabel = isSendingMsg
                      ? 'Sending...'
                      : isFailedMsg
                        ? 'Failed'
                        : message.readAt
                          ? 'Read'
                          : 'Sent';
                    return (
                      <div
                        key={message.id}
                        className={`message-bubble-row ${isMine ? 'is-mine' : 'is-theirs'}`}
                      >
                        <div className={`message-bubble ${isMine ? 'is-mine' : 'is-theirs'}${isSendingMsg ? ' is-sending' : ''}${isFailedMsg ? ' is-failed' : ''}`}>
                          <div className="message-meta">
                            <span className="message-sender">{isMine ? 'You' : message.senderName}</span>
                            <div className="message-meta-right">
                              <span className="message-time">{formatMessageTime(message.createdAt)}</span>
                              {isMine && (
                                <span
                                  className={`message-read-receipt${isSendingMsg ? ' is-sending' : ''}${isFailedMsg ? ' is-failed' : ''}`}
                                  aria-label={statusLabel}
                                >
                                  {statusLabel}
                                </span>
                              )}
                            </div>
                          </div>
                          <p className="message-text">{message.text}</p>
                          {isFailedMsg && (
                            <div className="message-delivery-error" role="alert">
                              <span>{message.errorMessage || 'Failed to send'}</span>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm message-retry-btn"
                                onClick={() => void handleRetryMessage(message)}
                              >
                                Retry
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={threadEndRef} />
              </div>

              <form className="messages-composer" onSubmit={handleSend}>
                <label htmlFor="message-draft-input" className="sr-only">
                  Message to {selectedContact.name}
                </label>
                <textarea
                  id="message-draft-input"
                  className="form-textarea messages-textarea"
                  rows={2}
                  placeholder={selectedContact.canSend
                    ? `Write a message to ${selectedContact.name}...`
                    : 'Reconnect to send a message.'}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={handleKeyDown}
                  disabled={!selectedContact.canSend}
                />
                <button
                  type="submit"
                  className="btn btn-primary messages-send-btn"
                  disabled={!selectedContact.canSend}
                >
                  Send
                </button>
              </form>
            </>
          ) : (
            <div className="messages-empty-thread">
              <p className="card-muted">
                Select a connected Student or Alumni, or reconnect to an existing conversation to send messages.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
