'use strict';
// مكتبة الألقاب: بادجات بتظهر جنب اسم العضو، والأدمن هو اللي بيديها من اللوحة.
const TITLES = [
  { id: 'moallem', label: 'المعلم', tone: 'gold' },
  { id: 'founder', label: 'المؤسس', tone: 'gold' },
  { id: 'mohandes', label: 'المهندس', tone: 'teal' },
  { id: 'star', label: 'النجم', tone: 'teal' },
  { id: 'vip', label: 'VIP', tone: 'gold' },
];
const BY_ID = new Map(TITLES.map(t => [t.id, t]));
const titleOf = (id) => (id ? BY_ID.get(String(id)) || null : null);
const cleanTitle = (id) => (id && BY_ID.has(String(id)) ? String(id) : null);
module.exports = { TITLES, titleOf, cleanTitle };
