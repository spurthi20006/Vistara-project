import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const requiredEnvironment = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
  'VISTARA_REALTIME_TEST_PARTICIPANT_TOKEN',
  'VISTARA_REALTIME_TEST_NONPARTICIPANT_TOKEN',
  'VISTARA_REALTIME_TEST_CONVERSATION_ID',
];
const integrationConfigured = requiredEnvironment.every((key) => process.env[key]);

function waitForJoin(channel, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Realtime channel authorization timed out.')), timeoutMs);
    channel.subscribe((status, error) => {
      if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearTimeout(timer);
        resolve({ status, error });
      }
    });
  });
}

test('Supabase Realtime authorizes participant joins and rejects non-participants', {
  skip: !integrationConfigured
    ? `Set ${requiredEnvironment.join(', ')} to run Supabase Realtime integration.`
    : false,
}, async () => {
  const options = {
    auth: { persistSession: false, autoRefreshToken: false },
  };
  const participant = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_ANON_KEY, options);
  const nonParticipant = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_ANON_KEY, options);
  const topic = `conversation:${process.env.VISTARA_REALTIME_TEST_CONVERSATION_ID}`;
  const participantChannel = participant.channel(topic, { config: { private: true } });
  const nonParticipantChannel = nonParticipant.channel(topic, { config: { private: true } });

  try {
    await participant.realtime.setAuth(process.env.VISTARA_REALTIME_TEST_PARTICIPANT_TOKEN);
    await nonParticipant.realtime.setAuth(process.env.VISTARA_REALTIME_TEST_NONPARTICIPANT_TOKEN);

    const participantJoin = waitForJoin(participantChannel);
    const nonParticipantJoin = waitForJoin(nonParticipantChannel);
    const [participantResult, nonParticipantResult] = await Promise.all([
      participantJoin,
      nonParticipantJoin,
    ]);

    assert.equal(participantResult.status, 'SUBSCRIBED');
    assert.notEqual(nonParticipantResult.status, 'SUBSCRIBED');
  } finally {
    await Promise.all([
      participant.removeChannel(participantChannel),
      nonParticipant.removeChannel(nonParticipantChannel),
    ]);
  }
});
