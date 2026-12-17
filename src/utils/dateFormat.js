export function formatLastUpdated(isoDate) {
  if (!isoDate) return 'Recently updated';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatDateTime(isoDate) {
  if (!isoDate) return 'Recently';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return String(isoDate);
  return parsed.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function getLocalTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isDeadlineExpired(deadlineDate) {
  if (!deadlineDate) return false;
  return getLocalTodayIso() > String(deadlineDate).slice(0, 10);
}

export function isTeammateRequestActive(person) {
  if (!person || !person.lookingForTeam) return false;
  if (!person.teammateDeadline) return false;
  return !isDeadlineExpired(person.teammateDeadline);
}
