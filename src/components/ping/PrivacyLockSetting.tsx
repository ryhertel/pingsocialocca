import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { PIN_PATTERN } from '@/lib/privacyPin';
import { useSettingsStore } from '@/stores/useSettingsStore';

const digits = (value: string) => value.replace(/\D/g, '');

/** The Privacy Lock switch. Turning it on asks for the PIN that will unlock it. */
export function PrivacyLockSetting() {
  const privacyLock = useSettingsStore((s) => s.privacyLock);
  const enable = useSettingsStore((s) => s.enablePrivacyLock);
  const disable = useSettingsStore((s) => s.disablePrivacyLock);
  const [choosing, setChoosing] = useState(false);
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setChoosing(false);
    setPin('');
    setAgain('');
  };

  const onToggle = async (on: boolean) => {
    if (on) {
      setChoosing(true);
      return;
    }
    reset();
    if (privacyLock && !(await disable())) toast.error('Could not turn off Privacy Lock. Please try again.');
  };

  const mismatch = again.length >= pin.length && again.length > 0 && again !== pin;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || !PIN_PATTERN.test(pin) || pin !== again) return;
    setSaving(true);
    const saved = await enable(pin);
    setSaving(false);
    if (saved) reset();
    else toast.error('Could not save the PIN. Check that this browser allows site data.');
  };

  return (
    <>
      <div className="flex items-center justify-between">
        <div>
          <span className="text-sm">Privacy Lock</span>
          <p className="text-[10px] text-muted-foreground">Encrypts your chats, channel access and bridge address. Asks for your PIN after inactivity and each time Ping opens or reloads.</p>
        </div>
        <Switch aria-label="Privacy Lock" checked={privacyLock || choosing} onCheckedChange={onToggle} />
      </div>
      {choosing && !privacyLock && (
        <form onSubmit={submit} className="space-y-2">
          <Label htmlFor="new-pin" className="text-sm font-normal">Choose a PIN (4 to 8 digits)</Label>
          <Input
            id="new-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={8} autoFocus
            value={pin} onChange={(e) => setPin(digits(e.target.value))} className="bg-muted/40 border-border/50"
          />
          <Label htmlFor="confirm-pin" className="text-sm font-normal">Enter it again</Label>
          <Input
            id="confirm-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={8}
            aria-invalid={mismatch}
            value={again} onChange={(e) => setAgain(digits(e.target.value))} className="bg-muted/40 border-border/50"
          />
          {mismatch && <p role="alert" className="text-xs text-destructive">The PINs do not match.</p>}
          <Button type="submit" size="sm" className="w-full" disabled={saving || !PIN_PATTERN.test(pin) || pin !== again}>
            {saving ? 'Saving…' : 'Turn on Privacy Lock'}
          </Button>
        </form>
      )}
    </>
  );
}
