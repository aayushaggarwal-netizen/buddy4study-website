import './globals.css';
import Toaster from '@/lib/Toaster';

export const metadata = {
  title: { default: 'Buddy4Study', template: '%s' },
  description: 'Admissions, scholarships, loans, offers, and jobs — matched to one student profile.',
  icons: { icon: '/b4s-logo.png' },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Nunito:wght@600;700;800&family=Cabin+Sketch:wght@700&display=swap"
        />
      </head>
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
