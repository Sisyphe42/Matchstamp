import type { ComponentType } from "react";
import type { Lesson, Scene } from "../compat/onboarding";
import type { ProfileV2 } from "./model";

export type GuideCourse = {
  id: string;
  title: string;
  summary: string;
  lessons: Lesson[];
  legacySteps?: readonly string[];
  icon?: string;
  stepTheme?: (step: Lesson) => string;
  createPracticeVault?: (original: any, guide: string) => any;
  finishActions?: ComponentType<{
    online: boolean;
    exit: (destination?: string) => void;
  }>;
  practiceProfile?: () => Partial<ProfileV2>;
};

export type TourActionHandler = (
  lesson: Lesson,
  ctx: {
    scene: Scene;
    element: Element | null;
    advance: () => void;
    profile: ProfileV2;
  },
) => boolean | void | (() => void);

export type GuideFinishProps = {
  courseId: string;
  onExit: () => void;
  onSelectProfile?: () => void;
  onOpenSettings?: () => void;
};

export type HelpRule = {
  id: string;
  scene: Scene | string;
  selector: string;
  title: string;
  body: string;
  order?: number;
};

export type HelpTopic = {
  target?: HTMLElement;
  name: string;
  detail: string;
};

export type GameOnboardingAdapter = {
  pageForScene?: (scene: Scene) => string | undefined;
  courses?: GuideCourse[];
  handleAction?: TourActionHandler;
  finishView?: ComponentType<GuideFinishProps>;
};

export type GamePageHelpAdapter = {
  pageIntros?: Record<string, string>;
  descriptions?: [string, string, string][];
  activeControls?: string[];
  gameSettingsDetail?: (webMode: boolean) => string;
  rules?: HelpRule[];
  resolve?: (
    target: Element,
    page: Scene | string,
  ) => HelpTopic | HelpRule | undefined;
};
