import './handoffBoot';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './i18n';
import './styles/index.css';
import { App } from './App';
import { listenForInstall } from './features/install/installState';
import { unmuteAdsOnFirstInteraction } from './features/home/adSound';
import { Intro } from './features/intro/Intro';
import { listenForAppLinks } from './lib/native/appLinks';
import { listenForClientErrors } from './lib/errorLog';
import { reportAppOpen } from './lib/appOpen';
import { setupNativeChrome } from './lib/native/chrome';
import { startLiveUpdates } from './lib/liveUpdate';
import { registerServiceWorker } from './pwa';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
// The old-browser notice in index.html checks this: the app's code loaded and ran.
(window as Window & { __fwStarted?: boolean }).__fwStarted = true;

listenForClientErrors();
listenForInstall();
unmuteAdsOnFirstInteraction();
listenForAppLinks();
registerServiceWorker();
// Android/iOS app: newer screens from the site without a new APK.
startLiveUpdates();
// Which version this device runs (once a day), to see how fast a release reaches phones.
reportAppOpen();
void setupNativeChrome();

createRoot(root).render(
  <StrictMode>
    <Intro />
    <App />
  </StrictMode>,
);
