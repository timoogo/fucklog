export const routes = [
  { name: 'accueil', path: '/' },
  { name: 'dossiers', path: '/dossiers' },
  { name: 'dossier', path: '/dossiers/1-un-remboursement-promis-puis-le-grand-silence' },
  { name: 'données', path: '/data' },
  { name: 'carte', path: '/map' },
  { name: 'organisation', path: '/organisations/novatelecom' },
  { name: 'espace contributeurs', path: '/admin/complaints' },
  { name: 'page introuvable', path: '/page-inexistante', status: 404 },
] as const
