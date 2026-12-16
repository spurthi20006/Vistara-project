import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';

/**
 * Shared Like toggle button for posted student projects.
 */
export function ProjectLikeButton({ project }) {
  const { currentUser, likeProject } = useAppData();
  const { showToast } = useToast();
  const actorId = currentUser?.id || 'guest';
  const likedBy = Array.isArray(project?.likedBy) ? project.likedBy : [];
  const likesCount = Number(project?.likesCount || 0);
  const isLiked = likedBy.includes(actorId);

  const handleToggleLike = async () => {
    try {
      await likeProject(project.id);
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Unable to update like',
        message: error?.message || 'The project like could not be updated.',
      });
    }
  };

  return (
    <button
      type="button"
      className={`btn btn-sm ${isLiked ? 'btn-primary' : 'btn-outline'}`}
      aria-pressed={isLiked}
      onClick={handleToggleLike}
    >
      {isLiked ? '❤️ Liked' : '🤍 Like'} ({likesCount})
    </button>
  );
}
