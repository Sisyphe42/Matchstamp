import { createContext, type RefObject } from "react";
import type { ReviewTarget } from "../model";

export type Subject = { kind: ReviewTarget; id: string; time?: number };
export type LaunchReview = (subject?: Subject) => void;
export const AiLauncher = createContext<RefObject<LaunchReview | null> | null>(
  null,
);
