// Proofstack Site Editor: settings for Peaceful Creation Patterns.
// Prices are deliberately NOT editable here: real prices live in Stripe (the Payment Links), and a price on the page
// that disagrees with the checkout price would be a bug. Change prices in Stripe first, then ask Claude to update the pages.
// h = { esc, attr } escapes text and attribute values.

export default {
  siteName: 'Peaceful Creation Patterns',
  timeZone: 'America/Chicago',
  freePublishes: 20, // Netlify credit plan: each publish is one deploy (about 15 credits)
  support: { name: 'Christian at Proofstack', phone: '(573) 418-0527', tel: '+15734180527', email: 'christian@proofstackai.com' },

  // Pages the editor may read and rewrite (every page that carries the notice marker).
  pages: ['index.html', 'patterns.html', 'tutorials.html', 'about.html', 'contact.html', 'legal.html', 'mid-missouri-quilting.html'],

  sections: ['faq', 'photos', 'announcement'],

  faq: {
    page: 'index.html', // <!-- edit:faq --> ... <!-- /edit:faq --> and the FAQPage search data in the page head
    item: (f, h) => `\n<details><summary>${h.esc(f.q)}</summary><p>${h.esc(f.a)}</p></details>`,
    end: '\n'
  },

  // Colors for the pop-up notice, from the site's own CSS variables.
  announcement: { background: 'var(--indigo,#141a42)', color: 'var(--canvas,#efe8da)' },

  photoRule: 'Only post photos you have the right to use, and that everyone shown has agreed to.'
};
