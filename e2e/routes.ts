export const routes = [
  { name: 'accueil', path: '/' },
  { name: 'dossiers', path: '/dossiers' },
  { name: 'dossier', path: '/dossiers/1-un-remboursement-promis-puis-le-grand-silence' },
  { name: 'données', path: '/data' },
  { name: 'carte', path: '/map' },
  { name: 'organisation', path: '/organisations/novatelecom' },
  { name: 'espace contributeurs', path: '/admin/complaints' },
  { name: 'connexion', path: '/connexion' },
  { name: 'inscription', path: '/inscription' },
  { name: 'page introuvable', path: '/page-inexistante', status: 404 },
] as const

/** Pages privées, vérifiées connecté avec le compte administrateur de test. */
export const privateRoutes = [
  { name: 'mes dossiers', path: '/mes-dossiers' },
  { name: 'mon compte', path: '/compte' },
  { name: 'administration', path: '/admin' },
  { name: 'agents et API', path: '/admin/debug' },
  { name: 'organismes', path: '/admin/organismes' },
] as const
