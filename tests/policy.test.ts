import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../src/policy.ts';

const A = (role: p.Role, studentId: string | null = null): p.Actor => ({userId: 'u', workspaceId: 'w', kind: role === 'private_teacher' ? 'private' : 'academy', role, studentId});

test('matriz de permisos rol × acción (denegación por defecto)', () => {
  const roles: p.Role[] = ['private_teacher', 'academy_admin', 'academy_teacher', 'student', 'family'];
  const expect: Record<string, Record<p.Role, boolean>> = {
    gestionarAlumnos: {private_teacher: true, academy_admin: true, academy_teacher: false, student: false, family: false},
    listarAlumnos: {private_teacher: true, academy_admin: true, academy_teacher: false, student: false, family: false},
    verAccesos: {private_teacher: true, academy_admin: true, academy_teacher: false, student: false, family: false},
    invitarDocente: {private_teacher: false, academy_admin: true, academy_teacher: false, student: false, family: false},
    invitarAlumno: {private_teacher: true, academy_admin: true, academy_teacher: false, student: false, family: false},
    invitarFamilia: {private_teacher: true, academy_admin: true, academy_teacher: false, student: false, family: false},
  };
  for (const r of roles) {
    const a = A(r, r === 'student' || r === 'family' ? 's1' : null);
    assert.equal(p.canManageStudents(a), expect.gestionarAlumnos![r], `gestionar ${r}`);
    assert.equal(p.canListStudents(a), expect.listarAlumnos![r], `listar ${r}`);
    assert.equal(p.canSeeMembers(a), expect.verAccesos![r], `accesos ${r}`);
    assert.equal(p.canInvite(a, 'academy_teacher'), expect.invitarDocente![r], `docente ${r}`);
    assert.equal(p.canInvite(a, 'student'), expect.invitarAlumno![r], `alumno ${r}`);
    assert.equal(p.canInvite(a, 'family'), expect.invitarFamilia![r], `familia ${r}`);
    for (const x of ['academy_admin', 'private_teacher'] as p.Role[]) assert.equal(p.canInvite(a, x), false, `nadie invita ${x}`);
  }
});

test('alumno y familiar solo acceden a su propio alumno', () => {
  for (const r of ['student', 'family'] as const) {
    assert.equal(p.canViewStudent(A(r, 's1'), 's1'), true);
    assert.equal(p.canViewStudent(A(r, 's1'), 's2'), false);
  }
  assert.equal(p.canViewStudent(A('academy_teacher'), 's1'), false);
});

test('no se puede dar de baja a uno mismo ni a administradores', () => {
  const admin = A('academy_admin');
  assert.equal(p.canRevoke(admin, 'academy_teacher', 'otro'), true);
  assert.equal(p.canRevoke(admin, 'academy_teacher', 'u'), false);
  assert.equal(p.canRevoke(admin, 'academy_admin', 'otro'), false);
  assert.equal(p.canRevoke(A('academy_teacher'), 'student', 'otro'), false);
});
