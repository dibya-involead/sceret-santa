const headers = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'X-Robots-Tag', value: 'noindex' },
];
export default {
  poweredByHeader: false,
  turbopack: { root: import.meta.dirname },
  async headers() { return [{ source: '/:path*', headers }]; },
};
