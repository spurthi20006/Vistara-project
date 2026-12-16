const ROLE_LABEL_MAP = {
  STUDENT: 'Student',
  ALUMNI: 'Alumni Mentor',
  COMMUNITY: 'Community',
  ADMIN: 'Administrator',
};

const DEFAULT_AVATAR_BY_ROLE = {
  student: '/images/avatar-5.webp',
  alumni: '/images/avatar-1.webp',
  community: '/images/project-campus-pulse.webp',
  admin: '',
};

/**
 * Maps Spring Boot CurrentUserResponse (/api/v1/users/me) into the frontend user shape.
 * Authoritative role always comes from backend `me.role`.
 */
export function mapCurrentUserFromBackend(me) {
  if (!me || !me.role) {
    return null;
  }

  const backendRole = String(me.role).trim().toUpperCase();
  const role = backendRole.toLowerCase();
  const roleLabel = ROLE_LABEL_MAP[backendRole] || 'Member';
  const student = me.studentProfile || null;
  const alumni = me.alumniProfile || null;

  const base = {
    id: me.id,
    supabaseUserId: me.supabaseUserId,
    communityId: me.communityId || null,
    name: me.fullName || 'Vistara Member',
    email: me.email || '',
    role,
    backendRole,
    roleLabel,
    accountStatus: me.accountStatus || 'ACTIVE',
    avatar: me.avatarUrl || DEFAULT_AVATAR_BY_ROLE[role] || '/images/avatar-5.webp',
    createdAt: me.createdAt || '',
  };

  if (role === 'student' && student) {
    return {
      ...base,
      usn: student.usn || '',
      branchCode: student.branchCode || '',
      department: student.branchName || student.branchCode || '',
      year: student.academicYear || '',
      yearOrBatch: student.academicYear || '',
      graduationYear: student.graduationYear ?? null,
      bio: student.bio || '',
      skills: Array.isArray(student.skills) ? student.skills : [],
      interests: Array.isArray(student.interests) ? student.interests : [],
      linkedinUrl: student.linkedinUrl || '',
      githubUrl: student.githubUrl || '',
      portfolioUrl: student.portfolioUrl || '',
      resumeUrl: student.resumeUrl || '',
      resumeName: student.resumeFileName || '',
      lookingForTeam: Boolean(student.lookingForTeam),
      preferredTrack: student.preferredTrack || '',
      teammateDeadline: student.teammateDeadline || '',
      teammateNote: student.teammateNote || '',
      teammateVisibility: student.teammateVisibility
        ? String(student.teammateVisibility).toLowerCase()
        : 'public',
      teammateDepartments: Array.isArray(student.teammateBranches) ? student.teammateBranches : [],
      verificationStatus: student.verificationStatus || 'UNVERIFIED',
      certificates: Array.isArray(student.certificates)
        ? student.certificates.map((cert) => ({
            ...cert,
            credentialUrl: cert?.credentialUrl || cert?.url || '',
            url: cert?.credentialUrl || cert?.url || '',
            issueDate: cert?.issueDate || '',
          }))
        : [],
      experiences: Array.isArray(student.experiences)
        ? student.experiences.map((exp) => ({
            ...exp,
            roleTitle: exp?.roleTitle || exp?.role || '',
            role: exp?.roleTitle || exp?.role || '',
            durationLabel: exp?.durationLabel || exp?.duration || '',
            duration: exp?.durationLabel || exp?.duration || '',
          }))
        : [],
      updatedAt: student.updatedAt || '',
    };
  }

  if (role === 'alumni' && alumni) {
    return {
      ...base,
      usn: alumni.usn || '',
      branchCode: alumni.branchCode || '',
      department: alumni.branchName || alumni.branchCode || '',
      graduationYear: alumni.graduationYear ?? null,
      yearOrBatch: alumni.graduationYear ? `Class of ${alumni.graduationYear}` : '',
      company: alumni.company || '',
      jobRole: alumni.jobRole || '',
      location: alumni.location || '',
      bio: alumni.bio || '',
      skills: Array.isArray(alumni.skills) ? alumni.skills : [],
      mentorshipTopics: Array.isArray(alumni.mentorshipTopics) ? alumni.mentorshipTopics : [],
      linkedinUrl: alumni.linkedinUrl || '',
      githubUrl: alumni.githubUrl || '',
      portfolioUrl: alumni.portfolioUrl || '',
      verificationStatus: alumni.verificationStatus || 'PENDING',
      verificationNote: alumni.verificationNote || '',
      submittedAt: alumni.submittedAt || '',
      updatedAt: alumni.updatedAt || '',
    };
  }

  if (role === 'community') {
    return {
      ...base,
      department: 'Campus Community',
      yearOrBatch: 'Campus Community',
    };
  }

  if (role === 'admin') {
    return {
      ...base,
      department: 'Campus Administration',
    };
  }

  return base;
}
