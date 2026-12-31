import { remaining } from "./time";

export function PeriodProgress({
  period: { start, end },
  now,
}: {
  period: { start: number; end: number };
  now: number;
}) {
  return (
    <>
      <span className="rotationLeft">{remaining(end, now)}</span>
      <span className="rotationProgress" aria-hidden="true">
        <span style={{ width: ((now - start) / (end - start)) * 100 + "%" }} />
      </span>
    </>
  );
}
