import { ArrowLeft } from "lucide-react";

export function SpaceBackButton({ onClick, disabled, label = "返回" }: {
  onClick: () => void; disabled?: boolean; label?: string;
}) {
  return <button type="button" className="space-return" disabled={disabled} onClick={onClick}>
    <ArrowLeft size={17} aria-hidden="true"/>{label}
  </button>;
}
