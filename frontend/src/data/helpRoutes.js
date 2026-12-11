// What the Help button does on every route: the page-by-role table.
//   'tour' = the page has its own guided tour (useHelpTour)
//   'link' = no tour; the button links to the Help page
//   'none' = no button (Help pages for guests, and admin pages without a tour)
export const HELP_ROUTES = {
  '/': 'tour', // guests only; signed-in visitors get the link
  '/marketplace': 'tour',
  '/crop-recommendation': 'tour',
  '/crop-guidance': 'tour',
  '/wx': 'tour',
  '/yield-price': 'tour',
  '/about': 'link',
  '/contact': 'link',
  '/help': 'none',
  '/privacy': 'link',
  '/login': 'link',
  '/register': 'link',
  '/verify-code': 'link',
  '/forgot-password': 'link',
  '/reset-password': 'link',
  '/role-select': 'link',
  '/change-password': 'link',

  '/landowner/dashboard': 'tour',
  '/landowner/farms': 'tour',
  '/landowner/farms/add': 'link',
  '/landowner/farms/edit/:id': 'link',
  '/landowner/farms/:id': 'link',
  '/landowner/crops': 'tour',
  '/landowner/crops/add': 'link',
  '/landowner/crops/:id': 'link',
  '/landowner/cultivations': 'tour',
  '/landowner/settings': 'tour',
  '/landowner/help': 'tour',

  '/trader/dashboard': 'tour',
  '/trader/requests': 'tour',
  '/trader/orders': 'tour',
  '/trader/history': 'tour',
  '/trader/settings': 'tour',
  '/trader/help': 'tour',

  '/admin/dashboard': 'tour',
  '/admin/users': 'none',
  '/admin/users/create': 'none',
  '/admin/users/import': 'none',
  '/admin/marketplace': 'none',
  '/admin/farms': 'none',
  '/admin/farms/import': 'none',
  '/admin/activity': 'none',
  '/admin/feedback': 'none',
  '/admin/reports': 'none',
  '/admin/harvest-forecast': 'none',
  '/admin/jobs': 'none',
  '/admin/security': 'none',
};

export const HELP_LABEL = { en: 'Need Help', si: 'උදව් අවශ්‍යද?', ta: 'உதவி வேண்டுமா?' };

// Where the button links to when the page shows no tour.
export function helpPathFor(pathname) {
  if (pathname === '/help' || pathname.startsWith('/admin')) return null;
  if (pathname.startsWith('/landowner')) return '/landowner/help';
  if (pathname.startsWith('/trader')) return '/trader/help';
  return '/help';
}
