import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import './ProjectAlumniSupport.css';

export const ALUMNI_PROJECT_ROLES = [
  { value: 'Mentored by', icon: '🎓', label: 'Mentored by' },
  { value: 'Guided by', icon: '🧭', label: 'Guided by' },
  { value: 'Funded by', icon: '💼', label: 'Funded by' },
];

/**
 * Displays Alumni support attribution ("Mentored by", "Guided by", "Funded by")
 * on a student project and allows logged-in alumni to join, switch role, or leave.
 */
export function ProjectAlumniSupport({
  project,
  showJoinControls = true,
  compact = false,
}) {
  const { currentUser, joinProjectAsAlumni, leaveProjectAsAlumni } = useAppData();
  const { showToast } = useToast();

  const supportList = Array.isArray(project?.alumniSupport) ? project.alumniSupport : [];
  const isAlumni = currentUser?.role === 'alumni';
  const canJoin = Boolean(showJoinControls && isAlumni && project?.ownerId !== currentUser?.id);
  const myEntry = isAlumni ? supportList.find((item) => item.id === currentUser.id) : null;

  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState(myEntry?.roleType || 'Mentored by');

  if (supportList.length === 0 && !canJoin) {
    return null;
  }

  const handleOpenPicker = () => {
    setSelectedRole(myEntry?.roleType || 'Mentored by');
    setIsPickerOpen(true);
  };

  const handleConfirmJoin = async () => {
    try {
      const joined = await joinProjectAsAlumni(project.id, selectedRole);
      if (!joined) return;
      setIsPickerOpen(false);
      showToast({
        type: 'success',
        title: myEntry ? 'Support role updated' : 'Joined project',
        message: `Listed on "${project.title}" as: ${joined.roleType} ${joined.name}.`,
      });
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Unable to update project support',
        message: error?.message || 'Your support role could not be updated.',
      });
    }
  };

  const handleLeave = async () => {
    try {
      await leaveProjectAsAlumni(project.id);
      setIsPickerOpen(false);
      showToast({
        type: 'info',
        title: 'Removed from project',
        message: `You are no longer listed on "${project.title}".`,
      });
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Unable to leave project',
        message: error?.message || 'Your support attribution could not be removed.',
      });
    }
  };

  return (
    <div className={`project-alumni-support-box ${compact ? 'is-compact' : ''}`}>
      {supportList.length > 0 && (
        <div className="project-support-badges" aria-label="Alumni project support">
          {supportList.map((entry, idx) => {
            const roleMeta = ALUMNI_PROJECT_ROLES.find((r) => r.value === entry.roleType);
            const icon = roleMeta ? roleMeta.icon : '🎓';
            const badgeContent = (
              <>
                <span aria-hidden="true">{icon}</span>
                <span>
                  {entry.roleType} <strong>{entry.name}</strong>
                  {!compact && entry.company ? ` (${entry.company})` : ''}
                </span>
              </>
            );
            return entry.id ? (
              <Link
                key={`${entry.id}-${entry.roleType}-${idx}`}
                to={`/alumni/${entry.id}`}
                className="project-support-badge"
              >
                {badgeContent}
              </Link>
            ) : (
              <span
                key={`${entry.name}-${entry.roleType}-${idx}`}
                className="project-support-badge"
              >
                {badgeContent}
              </span>
            );
          })}
        </div>
      )}

      {canJoin && !isPickerOpen && (
        <div className="project-alumni-join-bar">
          {myEntry ? (
            <>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleOpenPicker}
              >
                Change Role ({myEntry.roleType})
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleLeave}
              >
                Leave Project
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-outline btn-sm project-join-btn"
              onClick={handleOpenPicker}
            >
              + Join Project (Mentor / Guide / Fund)
            </button>
          )}
        </div>
      )}

      {canJoin && isPickerOpen && (
        <div className="project-join-panel" role="region" aria-label="Select alumni support role">
          <p className="project-join-title">
            How would you like to support this project?
          </p>
          <div className="project-join-role-pills" role="group" aria-label="Support type">
            {ALUMNI_PROJECT_ROLES.map((opt) => {
              const active = selectedRole === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={`btn btn-sm ${active ? 'btn-primary' : 'btn-outline'}`}
                  aria-pressed={active}
                  onClick={() => setSelectedRole(opt.value)}
                >
                  <span aria-hidden="true">{opt.icon}</span> {opt.label}
                </button>
              );
            })}
          </div>
          <p className="project-join-preview">
            Will appear on this project as:{' '}
            <strong>
              {selectedRole} {currentUser.name}
            </strong>
          </p>
          <div className="project-alumni-join-bar">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleConfirmJoin}
            >
              Confirm
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setIsPickerOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
