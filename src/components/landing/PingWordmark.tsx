import pingFace from '@/assets/ping-face.webp';
import pingWordmark from '@/assets/ping-wordmark.png';

export function PingWordmark() {
  return (
    <span className="inline-flex items-center gap-2">
      <img src={pingFace} alt="" width={42} height={26} className="w-[42px] shrink-0" />
      <img src={pingWordmark} alt="Ping" width={47} height={21} className="ping-wordmark h-[21px] w-auto translate-y-0.5" />
    </span>
  );
}
