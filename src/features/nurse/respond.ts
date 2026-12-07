import { classify, emergencyReply, referralReply, type CareContact, type Lang } from './safety';

export interface NurseContext {
  lang: Lang;
  contacts: CareContact[];
  fallback: string;
}

/**
 * Decides how the nurse answers. The scope guard always runs first, on the device.
 * TODO(phase 3): answer allowed questions from local data, and with consent
 * send redacted text (see privacy/redact.ts) to the cloud model.
 */
export async function respond(text: string, ctx: NurseContext): Promise<string> {
  switch (classify(text)) {
    case 'emergency':
      return emergencyReply(ctx.lang);
    case 'medical_opinion':
      return referralReply(ctx.lang, ctx.contacts);
    default:
      return ctx.fallback;
  }
}
