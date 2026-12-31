import type { ComponentType } from "react";
import type { Actions, AiReview, Profile, ReviewTarget } from "../compat/model";

export type CredentialScope = { profileId: string; site: string };
export type SealedCredential = {
  version: 1;
  salt: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
};

export type ModuleServices = {
  ReviewList: ComponentType<Pick<Actions, "profile" | "update"> & {
    target?: ReviewTarget;
    id?: string;
    open?: (review: AiReview) => void;
    jump?: (time: number) => void;
    pause?: () => number;
  }>;
  HighlightNotes: ComponentType<Pick<Actions, "profile" | "openHighlight"> & {
    battleId?: string;
  }>;
  LicenseNotice: ComponentType<{
    id: string | readonly string[];
    title: string;
    fallback?: string;
  }>;
  detachNote(profile: Profile, id: string): void;
  removeReviews(profile: Profile, target: ReviewTarget, id: string): void;
  media: {
    clock(seconds: number): string;
    status(profileId: string, mediaId: string): "ready" | "error" | "unknown";
    file(profileId: string, mediaId: string): File | undefined;
    cacheDemoFile(profileId: string, mediaId: string, file: File): void;
    fingerprint(file: Blob): Promise<string>;
  };
  credentials: {
    savedCredential(scope: CredentialScope): Promise<SealedCredential | undefined>;
    saveCredential(scope: CredentialScope, sealed: SealedCredential, signal: AbortSignal): Promise<void>;
    forgetCredential(scope: CredentialScope): Promise<void>;
    sealCredential(scope: CredentialScope, token: string, passphrase: string): Promise<SealedCredential>;
    openCredential(scope: CredentialScope, sealed: SealedCredential, passphrase: string): Promise<string>;
  };
};

let services: Readonly<ModuleServices> | undefined;

export function bindModuleServices(value: ModuleServices) {
  services = Object.freeze({
    ...value,
    media: Object.freeze(value.media),
    credentials: Object.freeze(value.credentials),
  });
}

export function moduleServices(): Readonly<ModuleServices> {
  if (!services) throw new Error("宿主尚未连接模块服务");
  return services;
}
