'use strict';

const POSITIONS = ['moderator', 'teacher'];
const STANDINGS = ['pending', 'member', 'lord', 'chancellor', 'admin'];

function rolesOf(user) {
  if (!user) return [];
  const roles = new Set([user.role]);
  for (const position of Array.isArray(user.positions) ? user.positions : []) {
    if (position) roles.add(position);
  }
  return [...roles].filter(Boolean);
}

function hasRole(user, role) {
  if (!user) return false;
  return user.role === role || (Array.isArray(user.positions) && user.positions.includes(role));
}

function hasAnyRole(user, roles) {
  return Boolean(user) && Array.isArray(roles) && roles.some((role) => hasRole(user, role));
}

function canAutoApprove(user) {
  return hasAnyRole(user, ['admin', 'chancellor']);
}

function setPosition(user, position, enabled) {
  if (!POSITIONS.includes(position)) return false;
  const positions = new Set(Array.isArray(user.positions) ? user.positions : []);
  if (enabled) positions.add(position);
  else {
    positions.delete(position);
    if (user.role === position) user.role = 'member';
  }
  user.positions = [...positions];
  return true;
}

module.exports = { POSITIONS, STANDINGS, rolesOf, hasRole, hasAnyRole, setPosition, canAutoApprove };
