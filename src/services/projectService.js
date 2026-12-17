import { apiClient } from './apiClient.js';

const PROJECTS_BASE = '/projects';

export function mapProjectResponse(project, currentUserId = '') {
  if (!project) return null;
  const supports = Array.isArray(project.alumniSupports) ? project.alumniSupports : [];
  return {
    id: project.id,
    ownerId: project.ownerId || '',
    ownerName: project.ownerName || '',
    ownerRole: String(project.ownerRole || '').toLowerCase(),
    ownerAvatar: project.ownerAvatarUrl || '',
    title: project.title || '',
    domain: project.domain || '',
    thumbnail: project.thumbnailUrl || null,
    videoUrl: project.videoUrl || '',
    screenshots: Array.isArray(project.screenshots)
      ? project.screenshots.map((s) => ({
          id: s.id,
          url: s.url || '',
          fileName: s.fileName || '',
          mimeType: s.mimeType || '',
          sizeBytes: s.sizeBytes ?? null,
          displayOrder: s.displayOrder ?? 0,
        }))
      : [],
    summary: project.summary || '',
    description: project.description || '',
    techStack: Array.isArray(project.techStack) ? project.techStack : [],
    team: Array.isArray(project.teamMembers) ? project.teamMembers : [],
    githubUrl: project.githubUrl || '',
    deploymentUrl: project.deploymentUrl || '',
    likesCount: Number(project.likesCount || 0),
    likedBy: project.likedByViewer && currentUserId ? [currentUserId] : [],
    owner: Boolean(project.owner),
    alumniSupport: supports.map((entry) => ({
      id: entry.alumniUserId || '',
      name: entry.name || '',
      roleType: entry.roleLabel || fromBackendSupportRole(entry.supportRole),
      company: entry.company || '',
      jobRole: entry.jobRole || '',
      joinedAt: entry.joinedAt || '',
    })),
    updatedAt: project.updatedAt || '',
    createdAt: project.createdAt || '',
  };
}

export function toBackendSupportRole(roleType) {
  const normalized = String(roleType || '').trim().toLowerCase();
  if (normalized === 'guided by') return 'GUIDED_BY';
  if (normalized === 'funded by') return 'FUNDED_BY';
  return 'MENTORED_BY';
}

export function fromBackendSupportRole(role) {
  const normalized = String(role || '').trim().toUpperCase();
  if (normalized === 'GUIDED_BY') return 'Guided by';
  if (normalized === 'FUNDED_BY') return 'Funded by';
  return 'Mentored by';
}

export function buildProjectPayload(formData, alumni = []) {
  const techStack = Array.isArray(formData.techStack)
    ? formData.techStack
    : String(formData.techStack || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);

  const alumniSupports = (Array.isArray(formData.alumniSupport)
    ? formData.alumniSupport
    : []
  ).map((entry) => {
    const matched = (alumni || []).find(
      (person) => person.name?.toLowerCase() === entry.name?.toLowerCase()
    );
    return {
      alumniUserId: matched?.id || entry.id || null,
      alumniName: entry.name || null,
      supportRole: toBackendSupportRole(entry.roleType),
    };
  });

  const payload = {
    title: String(formData.title || '').trim(),
    domain: String(formData.domain || '').trim(),
    summary: String(formData.summary || '').trim(),
    description: String(formData.description || '').trim(),
    techStack,
    teamMembers: Array.isArray(formData.teamMembers) ? formData.teamMembers : null,
    githubUrl: String(formData.githubUrl || '').trim(),
    deploymentUrl: String(formData.deploymentUrl || '').trim(),
    thumbnailUrl: String(formData.thumbnail || '').trim() || null,
    videoUrl: String(formData.videoUrl || '').trim() || null,
    alumniSupports,
  };
  if (formData.thumbnailStoragePath) {
    payload.thumbnailStoragePath = String(formData.thumbnailStoragePath).trim();
  }
  if (formData.videoStoragePath) {
    payload.videoStoragePath = String(formData.videoStoragePath).trim();
  }
  if (Array.isArray(formData.screenshots)) {
    payload.screenshots = formData.screenshots.map((s) => ({
      storagePath: s.storagePath || null,
      url: s.url || null,
      fileName: s.fileName || null,
      mimeType: s.mimeType || null,
      sizeBytes: s.sizeBytes ?? null,
    }));
  }
  return payload;
}

export async function listProjects(params = {}) {
  const { currentUserId = '', ...backendParams } = params;
  const page = await apiClient.get(PROJECTS_BASE, { params: backendParams });
  return {
    ...page,
    content: Array.isArray(page?.content)
      ? page.content.map((project) => mapProjectResponse(project, params.currentUserId))
      : [],
  };
}

export async function listProjectDomains() {
  const domains = await apiClient.get(`${PROJECTS_BASE}/domains`);
  return Array.isArray(domains) ? domains : [];
}

export async function getProjectDetails(id, currentUserId = '') {
  const project = await apiClient.get(`${PROJECTS_BASE}/${id}`);
  return mapProjectResponse(project, currentUserId);
}

export async function createProject(formData, alumni = [], currentUserId = '') {
  const created = await apiClient.post(PROJECTS_BASE, buildProjectPayload(formData, alumni));
  return mapProjectResponse(created, currentUserId);
}

export async function updateProject(id, formData, alumni = [], currentUserId = '') {
  const updated = await apiClient.put(
    `${PROJECTS_BASE}/${id}`,
    buildProjectPayload(formData, alumni)
  );
  return mapProjectResponse(updated, currentUserId);
}

export async function deleteProject(id) {
  await apiClient.delete(`${PROJECTS_BASE}/${id}`);
}

export async function toggleProjectLike(id) {
  return apiClient.post(`${PROJECTS_BASE}/${id}/like`);
}

export async function upsertProjectAlumniSupport(id, roleType) {
  const project = await apiClient.put(`${PROJECTS_BASE}/${id}/alumni-support`, {
    supportRole: toBackendSupportRole(roleType),
  });
  return mapProjectResponse(project);
}

export async function removeProjectAlumniSupport(id) {
  await apiClient.delete(`${PROJECTS_BASE}/${id}/alumni-support`);
}
