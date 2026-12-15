/**
 * Manufacturer outreach templates (v0.7.0).
 *
 * Plain-text templates for manual use from the owner's own mail program. They
 * are deliberately cautious: The Rotten Potato is described as an emerging
 * independent publication, with no readership figures, partnerships or
 * endorsements claimed, and no promise of coverage or a score.
 *
 * Allowed placeholders: {{company}}, {{contact_name}}, {{sender_name}},
 * {{product_interest}}. Validation lives in src/lib/outreach.ts and runs in the
 * outreach tests and on every preview.
 */

import type { OutreachSegment } from '../src/lib/outreach';

export interface OutreachTemplate {
  id: string;
  segment: OutreachSegment;
  name: string;
  subject: string;
  body: string;
}

const POLICY = `How we work with review units:
- A loaned or gifted unit is disclosed on every article and on the product record.
- Sending a unit is never a guarantee of coverage, a score, or a favourable conclusion.
- We return loaned units on request or at the end of the agreed loan period.
- We do not sell scores, sponsored rankings or coverage. Manufacturers do not see articles before publication.
- If we get a fact wrong, send us the source and we correct the record in public.`;

export const OUTREACH_TEMPLATES: readonly OutreachTemplate[] = [
  {
    id: 'budget-hardware-review-unit',
    segment: 'budget_hardware',
    name: 'Budget hardware: review unit enquiry',
    subject: 'Review unit enquiry: {{company}} hardware and The Rotten Potato',
    body: `Hi {{contact_name}},

I'm {{sender_name}} from The Rotten Potato, an emerging independent technology publication. Our slogan is "Your favorite tech company's least favorite website." We cover hardware and software for people who want the evidence, not the press release.

I'm writing about {{product_interest}} from {{company}}. We would like to consider it for a product record and, where the evidence supports it, a SpudScore. SpudScore is a published review-aggregation method: we combine independent third-party reviews, store the sources, and show the confidence and limits next to every number. Products without enough evidence stay unrated rather than borrowing a number from somewhere else.

Our own testing arm, Potato Labs, publishes the hardware, commands, raw logs and limitations with every result. The lab programme is new, and its public pages say so.

${POLICY}

If you would like us to consider {{product_interest}}, reply with the exact model, specifications, current price and press kit. A unit is not required for coverage; if we have not handled the product, we will say so plainly.

Thanks,
{{sender_name}}
The Rotten Potato`,
  },
  {
    id: 'mini-pc-review-unit',
    segment: 'mini_pc',
    name: 'Mini PC company: review unit enquiry',
    subject: 'Mini PC review unit enquiry: {{company}} and The Rotten Potato',
    body: `Hi {{contact_name}},

I'm {{sender_name}} from The Rotten Potato, an emerging independent technology publication. We publish evidence-backed product records and plain-language testing for buyers who are tired of spec sheets.

I'm writing about {{product_interest}} from {{company}}. For mini PCs we care about the exact configuration: processor, memory type and speed, storage model, firmware version, and sustained behaviour rather than a short burst. If we run a Potato Labs test we publish the hardware, commands, raw output and limitations next to the result. SpudScore is kept separate: it is a published aggregation of independent third-party reviews, with the sources and confidence shown, and an unrated record when evidence is thin.

Our lab programme is new and small. We are honest about that, and we do not claim hands-on testing we have not done.

${POLICY}

If you can share {{product_interest}}, please include the exact SKU and configuration, BIOS/firmware version, price and press kit. We are also happy to hear which configurations reviewers usually receive, so we can state clearly which one we looked at.

Thanks,
{{sender_name}}
The Rotten Potato`,
  },
  {
    id: 'accessories-review-unit',
    segment: 'accessories',
    name: 'Computer accessory company: review enquiry',
    subject: 'Accessory review enquiry: {{company}} and The Rotten Potato',
    body: `Hi {{contact_name}},

I'm {{sender_name}} from The Rotten Potato, an emerging independent technology publication. We cover hardware, software and accessories with a simple rule: say what the evidence supports and say what it does not.

I'm writing about {{product_interest}} from {{company}}. For accessories, the useful details are usually compatibility, what works without extra software, what is in the box, and what breaks after a few months. Where we have enough independent evidence we show a SpudScore with its sources and limits; where we do not, the record stays unrated. Original Potato Labs tests publish their method and raw output, and the lab is upfront that it is still new.

${POLICY}

If you would like us to consider {{product_interest}}, please send the exact model, compatibility list, requirements or driver notes, current price and press kit. If a sample would help, tell us the loan terms; a unit is never required for coverage and never buys a conclusion.

Thanks,
{{sender_name}}
The Rotten Potato`,
  },
  {
    id: 'emerging-tech-intro',
    segment: 'emerging_tech',
    name: 'Emerging technology brand: introduction',
    subject: 'Coverage enquiry: {{company}} and The Rotten Potato',
    body: `Hi {{contact_name}},

I'm {{sender_name}} from The Rotten Potato, an emerging independent technology publication. We look for technology that is interesting on its merits, whether it comes from a large vendor or a small team, and we are explicit about what we have verified.

I'm interested in {{product_interest}} from {{company}}. Our readers get two separate things from us. SpudScore aggregates independent third-party reviews using a published method, with sources, recency rules and confidence shown beside every score; it is not a bought ranking and not a claim that we tested the product ourselves. Potato Labs is our own testing, where every number comes with the hardware, method, raw logs and limitations. The lab programme is new and its pages say exactly what has been run.

${POLICY}

If you want to introduce {{product_interest}}, reply with what the product does, who it is for, what is shipped today, the price, and links to technical documentation. If there is independent evidence we should read, send the links. We cannot promise coverage, and we would rather tell you that now.

Thanks,
{{sender_name}}
The Rotten Potato`,
  },
];

export function templatesForSegment(segment: OutreachSegment): OutreachTemplate[] {
  const matching = OUTREACH_TEMPLATES.filter((template) => template.segment === segment);
  return matching.length > 0 ? matching : [...OUTREACH_TEMPLATES];
}
