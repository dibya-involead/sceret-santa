import './globals.css';
export const metadata = { title: 'Involead Secret Santa', description: 'Involead Secret Santa gift exchange' };
export const viewport = { width: 'device-width', initialScale: 1 };
export default function Layout({ children }) {
  return <html lang="en"><head>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Caprasimo&family=Figtree:wght@400;600;700&display=swap" />
  </head><body>{children}</body></html>;
}
