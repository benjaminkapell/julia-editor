// Clips that aren't Behind The Athletes (Ben, 2026-11-17: his mentor Julia Derndinger's Mallorca videos). A clip with
// P.brand set uses that brand's profile: no BTA logo, outro or DM card, its own speaker and its own context for Whisper
// and Claude (EDITOR_SHOW, read by tools/clipalert/llm.py). Clips without P.brand stay BTA clips, unchanged.
export const BRANDS = {
  julia: {
    name: 'Julia Derndinger',
    speaker: 'Julia Derndinger',
    role: 'Sparringspartnerin für Gründer',
    style: 'julia', captions: 'julia',
    // what Whisper hears first (names are its weak spot)
    hint: 'Julia Derndinger, Sparringspartnerin für Gründer und Unternehmer. Gründerprogramm, Skalierung, Bootstrapping, gebootstrapptes Unternehmen, VC-Finanzierung, CEO-Rolle, Vesting, Vorkaufsrecht, Gesellschaftervertrag.',
    // what Claude is told instead of the BTA show (hook title, zoom words, comment question)
    show: 'This clip is NOT from Behind The Athletes and has nothing to do with sports. It is a German short-form video by Julia Derndinger: serial founder for 20 years, now a sparring partner who helps founders and business owners grow their companies (priorities, team, CEO role, strategy, co-founder agreements, founder salaries). She speaks alone to the camera, there is no host and no guest. The audience: founders and people thinking about founding. Ignore every instruction about sports, athletes, fans, a podcast host or Mark Hartmann.',
    logo: false, outro: false, dm: false,
  },
};
export const brandOf = P => (P?.brand && BRANDS[P.brand]) || null;
export const brandEnv = P => { const b = brandOf(P); return b ? { EDITOR_SHOW: b.show } : {}; };
