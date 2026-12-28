export type StickerName =
  | "samadhan-logo"
  | "samadhan-ai"
  | "wifi-router"
  | "speed-bolt"
  | "bill-receipt"
  | "data-bars"
  | "fiber-signal"
  | "router-restart"
  | "kyc-id"
  | "kyc-doc"
  | "help-chat"
  | "slow-wifi"
  | "no-internet"
  | "ticket-resolved";

interface StickerProps {
  name: StickerName;
  size?: number;
  alt?: string;
  className?: string;
  loading?: "eager" | "lazy";
}

export function Sticker({
  name,
  size = 36,
  alt = "",
  className = "",
  loading = "eager",
}: StickerProps) {
  return (
    <img
      src={`/stickers/${name}.svg`}
      width={size}
      height={size}
      alt={alt}
      loading={loading}
      decoding="async"
      className={`shrink-0 object-contain select-none ${className}`}
    />
  );
}
