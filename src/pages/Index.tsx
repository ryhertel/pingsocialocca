import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { useAnalytics } from '@/hooks/useAnalytics';
import { useNavigate } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { useHaptics } from '@/hooks/useHaptics';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { PullIndicator } from '@/components/ping/PullIndicator';
import { FaceCanvas } from '@/components/ping/FaceCanvas';
import { StatusChip } from '@/components/ping/StatusChip';
import { ChatStack } from '@/components/ping/ChatStack';
import { DockedChat } from '@/components/ping/DockedChat';
import { Composer } from '@/components/ping/Composer';
import { ControlBar, MobileMenu } from '@/components/ping/ControlBar';
import { ConnectModal } from '@/components/ping/ConnectModal';
import { OpenClawSetupModal } from '@/components/ping/OpenClawSetupModal';
import { SettingsPanel } from '@/components/ping/SettingsPanel';
import { DiagnosticsPanel } from '@/components/ping/DiagnosticsPanel';
import { WelcomeDialog } from '@/components/ping/WelcomeDialog';
import { OnboardingTour } from '@/components/ping/OnboardingTour';
import { WebhookPanel } from '@/components/ping/WebhookPanel';
import { ClaimChannelModal } from '@/components/ping/ClaimChannelModal';
import { EventFeed } from '@/components/ping/EventFeed';
import { KeyboardShortcutsHelp } from '@/components/ping/KeyboardShortcutsHelp';
import { PrivacyLockCard } from '@/components/ping/PrivacyLockCard';
import { usePrivacyLock } from '@/hooks/usePrivacyLock';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { usePingStore } from '@/stores/usePingStore';
import { useIngestStore } from '@/stores/useIngestStore';
import { startSecureStream, stopSecureStream, fetchRecentEventsSecure } from '@/lib/ingest/realtime';
import { issueReadToken } from '@/lib/ingest/privateReadClient';
import { startScriptedDemo, stopScriptedDemo, stopAmbientReel } from '@/lib/demoScriptEngine';
import { useIsMobile } from '@/hooks/use-mobile';
import { useLandscape } from '@/hooks/use-landscape';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription,
} from '@/components/ui/drawer';
import {
  Tooltip, TooltipContent, TooltipTrigger,
} from '@/components/ui/tooltip';
import { PingWordmark } from '@/components/landing/PingWordmark';
import { ReadoutPanel } from '@/components/ping/ReadoutPanel';
import { StatusReadings } from '@/components/ping/StatusReadings';

const Index = () => {
  const navigate = useNavigate();
  useAnalytics();
  const [showConnect, setShowConnect] = useState(false);
  const [showOpenClaw, setShowOpenClaw] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [showLandscapeChat, setShowLandscapeChat] = useState(false);
  const [showWebhookPanel, setShowWebhookPanel] = useState(false);
  const [showEventFeed, setShowEventFeed] = useState(false);
  const [showClaimChannel, setShowClaimChannel] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showTour, setShowTour] = useState(false);

  useKeyboardShortcuts({
    onSettings: () => setShowSettings(true),
    onShortcutsHelp: () => setShowShortcuts(true),
  });

  const isMobile = useIsMobile();
  const isLandscape = useLandscape();
  const messages = usePingStore((s) => s.messages);
  const channelKey = useIngestStore((s) => s.channelKey);
  const ingestSecret = useIngestStore((s) => s.ingestSecret);
  const readToken = useIngestStore((s) => s.readToken);
  const writeToken = useIngestStore((s) => s.writeToken);
  const setReadToken = useIngestStore((s) => s.setReadToken);
  const chatLayout = useSettingsStore((s) => s.chatLayout);
  const isLocked = useSettingsStore((s) => s.isLocked);

  const isDocked = chatLayout === 'docked' && !isMobile;

  // Secure stream lifecycle.
  //
  // The read token is minted once and cached, never re-minted on mount:
  // issue-read-token stores a single hash per channel, so minting here silently
  // invalidated every other open tab (and burned a token on every dev reload).
  // A rejected token is renewed from inside the stream instead, on a real 401.
  useEffect(() => {
    if (!channelKey) return;
    let cancelled = false;
    const boot = async () => {
      if (!readToken) {
        if (!writeToken && !ingestSecret) return;
        const minted = await issueReadToken(channelKey, {
          writeToken: writeToken || undefined,
          ingestSecret: ingestSecret || undefined,
        });
        if (cancelled || !minted) return;
        setReadToken(minted);
        return; // storing it re-runs this effect with the token in hand
      }
      if (!isLocked) await fetchRecentEventsSecure(channelKey, readToken);
      if (cancelled) return;
      startSecureStream(channelKey, readToken);
    };
    boot();
    return () => { cancelled = true; stopSecureStream(); };
  }, [channelKey, readToken, writeToken, ingestSecret, setReadToken, isLocked]);

  useEffect(() => {
    if (!localStorage.getItem('ping:welcomeSeen')) setShowAbout(true);
  }, []);

  useEffect(() => {
    const handler = () => setShowOpenClaw(true);
    window.addEventListener('ping:openClawSetup', handler);
    return () => window.removeEventListener('ping:openClawSetup', handler);
  }, []);

  useEffect(() => {
    const handler = () => setShowWebhookPanel(true);
    window.addEventListener('ping:openWebhookPanel', handler);
    return () => window.removeEventListener('ping:openWebhookPanel', handler);
  }, []);

  useEffect(() => {
    const handler = () => setShowClaimChannel(true);
    window.addEventListener('ping:claimChannel', handler);
    return () => window.removeEventListener('ping:claimChannel', handler);
  }, []);

  useEffect(() => {
    const handler = () => setShowTour(true);
    window.addEventListener('ping:startTour', handler);
    return () => window.removeEventListener('ping:startTour', handler);
  }, []);
  const connectionMode = useSettingsStore((s) => s.connectionMode);
  const isDemoMode = connectionMode === 'demo';

  // Opened locked: until the PIN is entered there is no telling whether this browser
  // has its own channel, so do not play made-up events on its face.
  const openedLocked = isLocked && !channelKey;

  useEffect(() => {
    if (connectionMode === 'demo' && !openedLocked) startScriptedDemo();
    return () => stopScriptedDemo();
  }, [connectionMode, openedLocked]);

  // Someone with a channel of their own is watching real events. The ambient
  // reel is for first-time visitors; left running, it prints made-up events into
  // the readout between real ones.
  useEffect(() => {
    if (writeToken) stopAmbientReel();
  }, [writeToken, connectionMode, openedLocked]);

  usePrivacyLock();
  const privacyLockNeedsPin = useSettingsStore((s) => s.privacyLockNeedsPin);
  const dismissPinNotice = useSettingsStore((s) => s.dismissPinNotice);

  useEffect(() => {
    if (!privacyLockNeedsPin) return;
    toast.info('Privacy Lock now needs a PIN. It is off until you choose one in Settings.', { duration: 12000 });
    dismissPinNotice();
  }, [privacyLockNeedsPin, dismissPinNotice]);

  const controlProps = {
    onConnect: () => setShowConnect(true),
    onOpenClaw: () => setShowOpenClaw(true),
    onSettings: () => setShowSettings(true),
    onDiagnostics: () => setShowDiagnostics(true),
    onAbout: () => setShowAbout(true),
    onWebhooks: () => setShowWebhookPanel(true),
    onEventFeed: () => setShowEventFeed(true),
    onConnectors: () => navigate('/connectors'),
    onDocs: () => navigate('/docs'),
  };
  const { vibrate } = useHaptics();

  const handleRefresh = useCallback(async () => {
    vibrate('success');
    window.location.reload();
  }, [vibrate]);

  const { containerRef: pullRef, pulling, pullDistance, refreshing } = usePullToRefresh({
    onRefresh: handleRefresh,
    disabled: !isMobile,
  });

  const landscapeHideChat = isMobile && isLandscape;

  // Locked: the face keeps reacting, but no panel, dialog or menu is rendered, so
  // nothing with an event, a message or a token in it is on the page.
  if (isLocked) {
    return (
      <div ref={pullRef} className="h-[100svh] flex flex-col overflow-hidden bg-background select-none">
        <h1 className="sr-only">Ping is locked</h1>
        <header
          className="flex-none flex items-center gap-3 px-4 lg:px-5 py-2 z-10 border-b border-border/50"
          style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
        >
          <PingWordmark />
          <StatusChip />
        </header>
        <main className="flex-1 min-h-0 flex flex-col">
          <div className="relative flex-1 min-h-0"><FaceCanvas /></div>
          <div className="flex-none flex justify-center px-4 pt-4" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}>
            <PrivacyLockCard />
          </div>
        </main>
      </div>
    );
  }

  return (
    <div ref={pullRef} className="h-[100svh] flex flex-col overflow-hidden bg-background select-none [&_.chat-selectable]:select-text">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:top-2 focus:left-2 focus:px-4 focus:py-2 focus:bg-primary focus:text-primary-foreground focus:rounded-md focus:text-sm focus:font-medium">
        Skip to content
      </a>
      <h1 className="sr-only">Ping — a face for your notifications</h1>
      {/* Header */}
      <header
        className="flex-none flex items-center justify-between gap-4 px-4 lg:px-5 py-2 z-10 border-b border-border/50"
        style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/')}
            aria-label="Ping home"
            className="shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <PingWordmark />
          </button>
          <StatusChip />
          {isDemoMode && !writeToken && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge
                  variant="outline"
                  className="font-mono text-[10px] tracking-[0.08em] px-2 py-0.5 border-border/60 text-muted-foreground cursor-help hidden sm:inline-flex"
                >
                  DEMO · SCRIPTED
                </Badge>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs max-w-[200px]">
                This demo is scripted to show the experience — not a real AI.
              </TooltipContent>
            </Tooltip>
          )}
          {/* After claiming, this is how you find your URL and email address again. */}
          {writeToken ? (
            <Button variant="outline" size="sm" onClick={() => setShowClaimChannel(true)} className="h-8 rounded-full px-3 text-xs shrink-0">
              My channel
            </Button>
          ) : (
            <Button size="sm" onClick={() => setShowClaimChannel(true)} className="h-8 rounded-full px-3 text-xs shrink-0">
              Make it mine
            </Button>
          )}
        </div>
        <StatusReadings className="hidden xl:flex" />
        <div className="shrink-0">
          {isMobile ? (
            <MobileMenu {...controlProps} />
          ) : (
            <ControlBar {...controlProps} />
          )}
        </div>
      </header>

      {/* Main — face + chat */}
      <main id="main-content" className="flex-1 min-h-0 relative flex lg:gap-5 lg:p-5">
        <PullIndicator pulling={pulling} pullDistance={pullDistance} refreshing={refreshing} threshold={80} />
        {/* Face area. On a large screen it sits in the device, as on the home page;
            on a phone the face keeps the whole screen. */}
        <div className="relative flex-1 min-w-0 app-device" data-tour="face">
          <div className="relative h-full w-full app-device-screen">
          <FaceCanvas />
          {!isDocked && !landscapeHideChat && <ChatStack />}

          {/* Landscape chat toggle button */}
          {landscapeHideChat && messages.length > 0 && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowLandscapeChat(true)}
              aria-label="Open chat"
              className="absolute bottom-2 right-2 z-10 h-9 w-9 rounded-full bg-muted/60 backdrop-blur-sm text-foreground hover:bg-muted/80"
            >
              <MessageCircle className="h-4 w-4" />
            </Button>
          )}
          </div>
        </div>

        {/* Docked chat panel, or the readout when chat stays on the face */}
        {isDocked ? (
          <div className="w-80 shrink-0 border-l border-border/30 bg-card/50 backdrop-blur-md flex flex-col lg:border lg:border-border/60 lg:rounded-3xl lg:overflow-hidden">
            <DockedChat className="flex-1 min-h-0" />
          </div>
        ) : (
          <ReadoutPanel onClaim={() => setShowClaimChannel(true)} className="hidden lg:flex w-[460px] xl:w-[520px] shrink-0" />
        )}
      </main>

      {/* Footer — composer */}
      <footer
        className="flex-none z-10"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <Composer />
      </footer>

      {/* Landscape chat drawer */}
      <Drawer open={showLandscapeChat} onOpenChange={setShowLandscapeChat}>
        <DrawerContent className="max-h-[50vh]">
          <DrawerHeader className="sr-only">
            <DrawerTitle>Chat</DrawerTitle>
            <DrawerDescription>Message history</DrawerDescription>
          </DrawerHeader>
          <div className="px-4 pb-4 overflow-y-auto max-h-[40vh]">
            <ChatStack />
          </div>
        </DrawerContent>
      </Drawer>

      {/* Modals */}
      <ConnectModal
        open={showConnect}
        onOpenChange={setShowConnect}
        onOpenWebhooks={() => setShowWebhookPanel(true)}
      />
      <OpenClawSetupModal open={showOpenClaw} onOpenChange={setShowOpenClaw} />
      <SettingsPanel open={showSettings} onOpenChange={setShowSettings} />
      <DiagnosticsPanel open={showDiagnostics} onOpenChange={setShowDiagnostics} />
      <WelcomeDialog
        open={showAbout}
        onOpenChange={(v) => {
          setShowAbout(v);
          if (!v && !localStorage.getItem('ping:tourSeen')) {
            setTimeout(() => setShowTour(true), 400);
          }
        }}
      />
      <WebhookPanel open={showWebhookPanel} onOpenChange={setShowWebhookPanel} />
      <ClaimChannelModal open={showClaimChannel} onOpenChange={setShowClaimChannel} />
      <EventFeed open={showEventFeed} onOpenChange={setShowEventFeed} />
      <KeyboardShortcutsHelp open={showShortcuts} onOpenChange={setShowShortcuts} />
      <OnboardingTour open={showTour} onComplete={() => setShowTour(false)} />
    </div>
  );
};

export default Index;
