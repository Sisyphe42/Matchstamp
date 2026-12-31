import { ArrowUpRight } from "lucide-react";

export function SplatoonOnboardingFinish({
  online,
  exit,
}: {
  online: boolean;
  exit: (destination?: string) => void;
}) {
  const action = (to: string, label: string) => (
    <button type="button" onClick={() => exit(to)}>
      {label}
      <ArrowUpRight size={13} />
    </button>
  );
  return (
    <>
      {action("file", "本地文件")}
      {action("manual", "手记一局")}
      {online && (
        <>
          {action("stat.ink", "stat.ink 同步")}
          {action("splashcat.ink", "Splashcat 同步")}
        </>
      )}
    </>
  );
}
