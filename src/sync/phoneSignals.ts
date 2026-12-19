/** What the browser may say about the network. Chrome on Android has it; Safari doesn't. */
export type NetworkInformation = Pick<EventTarget, 'addEventListener' | 'removeEventListener'> & {
  readonly type?: string;
};

/** What `followPhone` reads of the browser. */
export type PhonePage = {
  readonly window: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  readonly document: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>;
  readonly navigator: Pick<Navigator, 'onLine'> & { readonly connection?: NetworkInformation };
};

export type PhoneSignals = {
  /** The phone is back online after having no network, so its old connection is dead. */
  readonly onOnline: () => void;
  /** The phone moved to another kind of network, so its connection may be dead. */
  readonly onNetworkChange: () => void;
  /** The page shows again, as when the phone is unlocked. */
  readonly onWake: () => void;
  /** The page no longer shows, as when another tab or app covers it. */
  readonly onHide: () => void;
  /** Someone touched the page, or the network said something less telling. It's often called. */
  readonly onStir: () => void;
  /** The page is closing, or going where the back button may bring it back from. */
  readonly onLeave: () => void;
};

/**
 * Follows what the phone says that a connection should hear of, until the function it returns is
 * called. No one signal is enough: moving from Wi-Fi to mobile data often fires no `online`, and
 * Safari never says the network changed.
 */
export function followPhone(page: PhonePage, signals: PhoneSignals): () => void {
  const { window, document, navigator } = page;
  const network = navigator.connection;
  let networkType = network?.type;

  function onOnline(event: Readonly<Event>) {
    // droppableSocket.ts sends one of its own, for Convex's client.
    if (event.isTrusted) signals.onOnline();
  }
  function onNetwork() {
    // It also says so when the same network only gets faster or slower.
    if (network?.type === networkType) {
      signals.onStir();
      return;
    }
    networkType = network?.type;
    signals.onNetworkChange();
  }
  function onVisibility() {
    if (document.hidden) signals.onHide();
    else signals.onWake();
  }
  function onPageShow(event: Readonly<Pick<PageTransitionEvent, 'persisted'>>) {
    if (event.persisted) signals.onWake();
  }

  window.addEventListener('online', onOnline);
  window.addEventListener('pointerdown', signals.onStir);
  window.addEventListener('pagehide', signals.onLeave);
  window.addEventListener('pageshow', onPageShow);
  document.addEventListener('visibilitychange', onVisibility);
  // A page the browser froze may come back with no word that it shows again.
  document.addEventListener('resume', signals.onWake);
  network?.addEventListener('change', onNetwork);
  return () => {
    window.removeEventListener('online', onOnline);
    window.removeEventListener('pointerdown', signals.onStir);
    window.removeEventListener('pagehide', signals.onLeave);
    window.removeEventListener('pageshow', onPageShow);
    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('resume', signals.onWake);
    network?.removeEventListener('change', onNetwork);
  };
}
