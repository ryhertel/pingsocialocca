import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { usePrivacyLock } from '@/hooks/usePrivacyLock';
import { PIN_PATTERN, forgetPin, pinState } from '@/lib/privacyPin';
import { useIngestStore } from '@/stores/useIngestStore';
import { usePingStore } from '@/stores/usePingStore';
import { useSettingsStore } from '@/stores/useSettingsStore';

/** Without the PIN the only way back in is to erase what the lock was hiding. */
function eraseAndRestart() {
  usePingStore.getState().clearMessages();
  const ingest = useIngestStore.getState();
  ingest.disconnect();
  ingest.regenerateChannelKey();
  forgetPin();
  window.location.reload();
}

export function PrivacyLockCard() {
  const unlock = useSettingsStore((s) => s.unlock);
  const [pin, setPin] = useState('');
  const [checking, setChecking] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [retryAt, setRetryAt] = useState(() => pinState().retryAt);
  const [now, setNow] = useState(() => Date.now());

  const waitSeconds = Math.max(0, Math.ceil((retryAt - now) / 1000));
  const waiting = waitSeconds > 0;

  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [waiting]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (checking || waiting || !PIN_PATTERN.test(pin)) return;
    setChecking(true);
    setWrong(false);
    const result = await unlock(pin);
    if (result.ok === false) {
      setPin('');
      setWrong(true);
      setNow(Date.now());
      setRetryAt(result.retryAt);
      setChecking(false);
    }
  };

  const message = waiting
    ? `Too many wrong PINs. Try again in ${waitSeconds}s.`
    : wrong ? 'That PIN is not right.' : 'Enter your PIN to unlock.';

  return (
    <form onSubmit={submit} className="flex w-full max-w-xs flex-col items-center gap-3 rounded-3xl border border-border/60 bg-card p-6 text-center">
      <Lock className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
      <p id="privacy-pin-message" role="status" className={wrong || waiting ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
        {message}
      </p>
      <Input
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={8}
        autoFocus
        aria-label="PIN"
        aria-describedby="privacy-pin-message"
        value={pin}
        disabled={waiting}
        onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
        className="text-center"
      />
      <Button type="submit" className="w-full" disabled={checking || waiting || !PIN_PATTERN.test(pin)}>
        {checking ? 'Checking…' : 'Unlock'}
      </Button>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button type="button" variant="link" size="sm" className="text-muted-foreground">Forgot PIN?</Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Erase this browser's Ping data?</AlertDialogTitle>
            <AlertDialogDescription>
              Your PIN cannot be recovered. Erasing removes the chat history and this browser's access to your
              channel, including its webhook URL and email address. If you have not saved those elsewhere, you
              will need to set up a new channel.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={eraseAndRestart} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Erase and start over
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}

/** Covers a page that shows channel details while Ping is locked. */
export function PrivacyLockGate({ children }: { children: ReactNode }) {
  usePrivacyLock();
  const isLocked = useSettingsStore((s) => s.isLocked);
  if (!isLocked) return <>{children}</>;
  return (
    <main className="flex min-h-[100svh] items-center justify-center bg-background p-4">
      <h1 className="sr-only">Ping is locked</h1>
      <PrivacyLockCard />
    </main>
  );
}
