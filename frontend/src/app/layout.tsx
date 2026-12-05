import type { Metadata } from 'next';
import { Atkinson_Hyperlegible, Bricolage_Grotesque } from 'next/font/google';
import { Header } from '@/components/Header';
import { Providers } from '@/components/Providers';
import { CHAIN_NAME, CONTRACT_ADDRESS } from '@/lib/chain';
import './globals.css';

const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', display: 'swap' });
const body = Atkinson_Hyperlegible({
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-body',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'ChainVote', template: '%s | ChainVote' },
  description: 'Elections where every vote is a public blockchain transaction anyone can verify.',
};

// Applies the saved theme before first paint so the page never flashes the wrong one.
const themeScript = `(function(){try{var t=localStorage.getItem('chainvote:theme');if(!t){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=t}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Providers>
          <Header />
          <main>{children}</main>
          <footer className="site-footer">
            <div className="container">
              <span>ChainVote runs on {CHAIN_NAME}. Votes are public transactions.</span>
              <span>
                Contract <span className="hash">{CONTRACT_ADDRESS}</span>
              </span>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
