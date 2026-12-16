export type Role = 'private_teacher' | 'academy_admin' | 'academy_teacher' | 'student' | 'family';
export interface Actor { userId: string; workspaceId: string; kind: 'private' | 'academy'; role: Role; studentId: string | null }

export const ROLE_LABEL: Record<Role, string> = {
  private_teacher: 'Profesor particular', academy_admin: 'Administración de la academia',
  academy_teacher: 'Profesor de la academia', student: 'Alumno', family: 'Familiar',
};
export const staff = (r: Role) => r === 'private_teacher' || r === 'academy_admin';

const INVITABLE: Record<Role, Role[]> = {
  private_teacher: ['student', 'family'],
  academy_admin: ['academy_teacher', 'student', 'family'],
  academy_teacher: [], student: [], family: [],
};
export const invitableRoles = (a: Actor) => INVITABLE[a.role];
export const canInvite = (a: Actor, role: Role) => INVITABLE[a.role].includes(role);

/** Roles que el actor puede dar de baja (nunca a sí mismo ni a otro administrador). */
export const canRevoke = (a: Actor, targetRole: Role, targetUserId: string) =>
  targetUserId !== a.userId && INVITABLE[a.role].includes(targetRole);

export const canManageStudents = (a: Actor) => staff(a.role);
// Fase 1: el profesor de academia aún no tiene grupos, por tanto no ve ningún alumno (denegación por defecto).
export const canViewStudent = (a: Actor, studentId: string) =>
  staff(a.role) || ((a.role === 'student' || a.role === 'family') && a.studentId === studentId);
export const canListStudents = (a: Actor) => staff(a.role);
export const canSeeMembers = (a: Actor) => staff(a.role);
