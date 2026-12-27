import { answer, type MilaAnswer, type MilaData } from './answer';
import { classify, emergencyReply, referralReply, type CareContact, type Lang } from './safety';

export interface NurseContext {
  lang: Lang;
  contacts: CareContact[];
  /** What is on the phone; Mila answers from it. */
  data: MilaData;
  today?: Date;
}

/**
 * Decides how the nurse answers. The scope guard always runs first, on the device; then the
 * answer comes from the data on the phone. Nothing is sent anywhere.
 * TODO(phase 3): with consent, send redacted text (see privacy/redact.ts) to the cloud model.
 */
export function respond(text: string, ctx: NurseContext): MilaAnswer {
  switch (classify(text)) {
    case 'emergency':
      return { body: emergencyReply(ctx.lang), links: [] };
    case 'medical_opinion':
      return { body: referralReply(ctx.lang, ctx.contacts), links: [] };
    default:
      return answer(text, ctx.data, ctx.lang, ctx.today ?? new Date());
  }
}
