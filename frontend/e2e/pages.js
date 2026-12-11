// Every page the sweep visits, with the account it is visited as.
// `:farm` and `:crop` are filled in from the run's own farm and crop.
export const PAGES = [
  // Guest
  { path: '/', as: 'guest' },
  { path: '/marketplace', as: 'guest' },
  { path: '/crop-recommendation', as: 'guest' },
  { path: '/crop-guidance', as: 'guest' },
  { path: '/wx', as: 'guest' },
  { path: '/yield-price', as: 'guest' },
  { path: '/about', as: 'guest' },
  { path: '/contact', as: 'guest' },
  { path: '/help', as: 'guest' },
  { path: '/privacy', as: 'guest' },
  { path: '/login', as: 'guest' },
  { path: '/register', as: 'guest' },
  { path: '/forgot-password', as: 'guest' },
  // Land owner
  { path: '/landowner/dashboard', as: 'owner' },
  { path: '/landowner/farms', as: 'owner' },
  { path: '/landowner/farms/add', as: 'owner' },
  { path: '/landowner/farms/:farm', as: 'owner' },
  { path: '/landowner/farms/edit/:farm', as: 'owner' },
  { path: '/landowner/crops', as: 'owner' },
  { path: '/landowner/crops/add', as: 'owner' },
  { path: '/landowner/crops/:crop', as: 'owner' },
  { path: '/landowner/cultivations', as: 'owner' },
  { path: '/landowner/settings', as: 'owner' },
  { path: '/landowner/help', as: 'owner' },
  { path: '/marketplace', as: 'owner' },
  // Trader
  { path: '/trader/dashboard', as: 'trader' },
  { path: '/trader/requests', as: 'trader' },
  { path: '/trader/orders', as: 'trader' },
  { path: '/trader/history', as: 'trader' },
  { path: '/trader/settings', as: 'trader' },
  { path: '/trader/help', as: 'trader' },
  { path: '/marketplace', as: 'trader' },
  // Dual role
  { path: '/role-select', as: 'dual' },
  // Imported account still on its shared password
  { path: '/change-password', as: 'flagged' },
  // Admin
  { path: '/admin/dashboard', as: 'admin' },
  { path: '/admin/users', as: 'admin' },
  { path: '/admin/users/create', as: 'admin' },
  { path: '/admin/users/import', as: 'admin' },
  { path: '/admin/marketplace', as: 'admin' },
  { path: '/admin/farms', as: 'admin' },
  { path: '/admin/farms/import', as: 'admin' },
  { path: '/admin/activity', as: 'admin' },
  { path: '/admin/feedback', as: 'admin' },
  { path: '/admin/reports', as: 'admin' },
  { path: '/admin/harvest-forecast', as: 'admin' },
  { path: '/admin/jobs', as: 'admin' },
  { path: '/admin/security', as: 'admin' },
];

export const pageKey = (p) => `${p.as} ${p.path}`;
