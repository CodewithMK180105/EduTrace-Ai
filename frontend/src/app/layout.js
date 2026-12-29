import '@fontsource-variable/dm-sans';
import '@fontsource-variable/fraunces/wght-italic.css';
import { AuthProvider } from '@/context/AuthContext';
import { CoinsProvider } from '@/context/CoinsContext';
import Navbar from '@/components/layout/Navbar';
import { InterfaceProvider } from '@/components/ui/Interface';
import './globals.css';

export const metadata = {
  title: 'EduTrace — Your study workspace',
  description:
    'Study lectures and PDFs, ask questions and practise with assessments based on your material.',
  icons: { icon: '/mark.svg' },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{document.documentElement.dataset.theme=localStorage.getItem('edu-theme')==='dark'?'dark':'light'}catch{}",
          }}
        />
        <AuthProvider>
          <CoinsProvider>
            <InterfaceProvider>
              <a className="skip" href="#content">
                Skip to content
              </a>
              <Navbar />
              <main className="main-content" id="content">
                {children}
              </main>
            </InterfaceProvider>
          </CoinsProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
