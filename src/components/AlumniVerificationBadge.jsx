import {
  ALUMNI_STATUS_META,
  ALUMNI_VERIFICATION_STATUS,
  normalizeAlumniVerificationStatus,
} from '../utils/alumniVerification';

export function AlumniVerificationBadge({
  record,
  status: explicitStatus,
  showNonApproved = false,
  compact = false,
}) {
  const normalized = explicitStatus
    ? normalizeAlumniVerificationStatus({ verificationStatus: explicitStatus })
    : normalizeAlumniVerificationStatus(record);

  if (normalized === ALUMNI_VERIFICATION_STATUS.APPROVED) {
    return (
      <span
        className="tag badge-success"
        aria-label="Verified Alumni"
        title="Verified Alumni — approved by Vistara administrator"
      >
        ✓ {compact ? 'Verified' : ALUMNI_STATUS_META.APPROVED.profileLabel}
      </span>
    );
  }

  if (!showNonApproved) {
    return null;
  }

  const meta = ALUMNI_STATUS_META[normalized] || ALUMNI_STATUS_META.PENDING;
  return (
    <span
      className={`tag ${meta.badgeClass}`}
      aria-label={meta.profileLabel}
      title={
        normalized === ALUMNI_VERIFICATION_STATUS.REJECTED
          ? 'Alumni verification application was rejected by an administrator'
          : 'Alumni verification application is awaiting administrator review'
      }
    >
      {compact ? meta.label : meta.profileLabel}
    </span>
  );
}
