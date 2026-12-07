/**
 * Treino de hotkeys (docs/TREINO.md §4): ações do jogo, tecla padrão de cada uma e os exercícios.
 * As teclas padrão são as do perfil "Definitive Edition" do jogo (conferidas em 07/12/2026 no `hotkeys.json` da
 * instalação). A tecla é guardada pelo `KeyboardEvent.code` (posição física), então vale em qualquer layout de teclado.
 * Nomes de ação e de exercício ficam em messages/parts/hotkeys.*.json.
 */
export type Binding = { code: string; ctrl?: boolean; shift?: boolean; alt?: boolean };

const k = (code: string, mods = ''): Binding => ({
  code,
  ...(mods.includes('c') ? { ctrl: true } : {}),
  ...(mods.includes('s') ? { shift: true } : {}),
  ...(mods.includes('a') ? { alt: true } : {}),
});

export const GROUPS = ['select', 'villager', 'eco', 'mil', 'tc', 'prod', 'market', 'techs', 'army'] as const;
export type Group = (typeof GROUPS)[number];

export const ACTIONS = {
  // ir para / selecionar
  goTc: { g: 'select', d: k('KeyH') },
  goBarracks: { g: 'select', d: k('KeyB', 'c') },
  goRange: { g: 'select', d: k('KeyA', 'c') },
  goStable: { g: 'select', d: k('KeyL', 'c') },
  goSiege: { g: 'select', d: k('KeyK', 'c') },
  goBlacksmith: { g: 'select', d: k('KeyS', 'c') },
  goMarket: { g: 'select', d: k('KeyM', 'c') },
  goMill: { g: 'select', d: k('KeyI', 'c') },
  goLumber: { g: 'select', d: k('KeyZ', 'c') },
  goMining: { g: 'select', d: k('KeyG', 'c') },
  goUniversity: { g: 'select', d: k('KeyU', 'c') },
  goMonastery: { g: 'select', d: k('KeyY', 'c') },
  goCastle: { g: 'select', d: k('KeyV', 'c') },
  allTcs: { g: 'select', d: k('KeyH', 'cs') },
  allBarracks: { g: 'select', d: k('KeyB', 'cs') },
  allRanges: { g: 'select', d: k('KeyA', 'cs') },
  allStables: { g: 'select', d: k('KeyL', 'cs') },
  idleVil: { g: 'select', d: k('Period') },
  allIdleVils: { g: 'select', d: k('Period', 's') },
  idleMil: { g: 'select', d: k('Comma') },
  groupCreate: { g: 'select', d: k('Digit1', 'c') },
  groupSelect: { g: 'select', d: k('Digit1') },
  // aldeão: menus de construção
  buildEco: { g: 'villager', d: k('KeyQ') },
  buildMil: { g: 'villager', d: k('KeyW') },
  // edifícios econômicos
  house: { g: 'eco', d: k('KeyQ') },
  mill: { g: 'eco', d: k('KeyW') },
  miningCamp: { g: 'eco', d: k('KeyE') },
  lumberCamp: { g: 'eco', d: k('KeyR') },
  farm: { g: 'eco', d: k('KeyA') },
  blacksmith: { g: 'eco', d: k('KeyS') },
  market: { g: 'eco', d: k('KeyD') },
  monastery: { g: 'eco', d: k('KeyF') },
  university: { g: 'eco', d: k('KeyG') },
  townCenter: { g: 'eco', d: k('KeyZ') },
  // edifícios militares
  barracks: { g: 'mil', d: k('KeyQ') },
  range: { g: 'mil', d: k('KeyW') },
  stable: { g: 'mil', d: k('KeyE') },
  siegeWorkshop: { g: 'mil', d: k('KeyR') },
  outpost: { g: 'mil', d: k('KeyA') },
  palisade: { g: 'mil', d: k('KeyS') },
  stoneWall: { g: 'mil', d: k('KeyD') },
  tower: { g: 'mil', d: k('KeyF') },
  gate: { g: 'mil', d: k('KeyZ') },
  palisadeGate: { g: 'mil', d: k('KeyX') },
  castle: { g: 'mil', d: k('KeyC') },
  // Centro da Cidade
  villager: { g: 'tc', d: k('KeyQ') },
  loom: { g: 'tc', d: k('KeyA') },
  wheelbarrow: { g: 'tc', d: k('KeyS') },
  ageUp: { g: 'tc', d: k('KeyZ') },
  townBell: { g: 'tc', d: k('KeyB') },
  backToWork: { g: 'tc', d: k('KeyF') },
  // produção militar
  militia: { g: 'prod', d: k('KeyQ') },
  spearman: { g: 'prod', d: k('KeyW') },
  archer: { g: 'prod', d: k('KeyQ') },
  skirmisher: { g: 'prod', d: k('KeyW') },
  cavArcher: { g: 'prod', d: k('KeyE') },
  scout: { g: 'prod', d: k('KeyQ') },
  knight: { g: 'prod', d: k('KeyW') },
  camel: { g: 'prod', d: k('KeyE') },
  ram: { g: 'prod', d: k('KeyQ') },
  mangonel: { g: 'prod', d: k('KeyW') },
  scorpion: { g: 'prod', d: k('KeyE') },
  // mercado
  sellFood: { g: 'market', d: k('KeyD') },
  sellWood: { g: 'market', d: k('KeyS') },
  sellStone: { g: 'market', d: k('KeyF') },
  buyFood: { g: 'market', d: k('KeyC') },
  buyWood: { g: 'market', d: k('KeyX') },
  buyStone: { g: 'market', d: k('KeyV') },
  // tecnologias
  farmUp: { g: 'techs', d: k('KeyQ') },
  woodUp: { g: 'techs', d: k('KeyQ') },
  goldUp: { g: 'techs', d: k('KeyQ') },
  meleeUp: { g: 'techs', d: k('KeyQ') },
  arrowUp: { g: 'techs', d: k('KeyA') },
  militiaUp: { g: 'techs', d: k('KeyA') },
  // exército
  patrol: { g: 'army', d: k('KeyQ') },
  attackMove: { g: 'army', d: k('KeyR') },
  standGround: { g: 'army', d: k('KeyD') },
  aggressive: { g: 'army', d: k('KeyA') },
  defensive: { g: 'army', d: k('KeyS') },
  noAttack: { g: 'army', d: k('KeyF') },
  lineForm: { g: 'army', d: k('KeyZ') },
  boxForm: { g: 'army', d: k('KeyX') },
  staggeredForm: { g: 'army', d: k('KeyC') },
  flankForm: { g: 'army', d: k('KeyV') },
  stop: { g: 'army', d: k('KeyG') },
} as const satisfies Record<string, { g: Group; d: Binding }>;

export type ActionId = keyof typeof ACTIONS;
export const ACTION_IDS = Object.keys(ACTIONS) as ActionId[];

export const SETS = ['eco', 'military', 'defense', 'army', 'all'] as const;
export type SetId = (typeof SETS)[number];
/** O que o jogador já tem selecionado quando o exercício começa. */
export type Ctx = 'none' | 'villager' | 'army';
export type Prompt = { id: string; set: Exclude<SetId, 'all'>; ctx: Ctx; steps: ActionId[] };

const rep = (a: ActionId, n: number): ActionId[] => Array.from({ length: n }, () => a);
const p = (id: string, set: Prompt['set'], ctx: Ctx, steps: ActionId[]): Prompt => ({ id, set, ctx, steps });

export const PROMPTS: Prompt[] = [
  // economia
  p('vil1', 'eco', 'none', ['goTc', 'villager']),
  p('vil2', 'eco', 'none', ['goTc', 'villager', 'villager']),
  p('loom', 'eco', 'none', ['goTc', 'loom']),
  p('wheelbarrow', 'eco', 'none', ['goTc', 'wheelbarrow']),
  p('ageUp', 'eco', 'none', ['goTc', 'ageUp']),
  p('house', 'eco', 'villager', ['buildEco', 'house']),
  p('farm', 'eco', 'villager', ['buildEco', 'farm']),
  p('mill', 'eco', 'villager', ['buildEco', 'mill']),
  p('lumberCamp', 'eco', 'villager', ['buildEco', 'lumberCamp']),
  p('miningCamp', 'eco', 'villager', ['buildEco', 'miningCamp']),
  p('blacksmith', 'eco', 'villager', ['buildEco', 'blacksmith']),
  p('market', 'eco', 'villager', ['buildEco', 'market']),
  p('monastery', 'eco', 'villager', ['buildEco', 'monastery']),
  p('university', 'eco', 'villager', ['buildEco', 'university']),
  p('townCenter', 'eco', 'villager', ['buildEco', 'townCenter']),
  p('idleHouse', 'eco', 'none', ['idleVil', 'buildEco', 'house']),
  p('idleFarm', 'eco', 'none', ['idleVil', 'buildEco', 'farm']),
  p('farmUp', 'eco', 'none', ['goMill', 'farmUp']),
  p('woodUp', 'eco', 'none', ['goLumber', 'woodUp']),
  p('goldUp', 'eco', 'none', ['goMining', 'goldUp']),
  p('sellStone', 'eco', 'none', ['goMarket', 'sellStone']),
  p('buyFood', 'eco', 'none', ['goMarket', 'buyFood']),
  // produção militar
  p('barracks', 'military', 'villager', ['buildMil', 'barracks']),
  p('range', 'military', 'villager', ['buildMil', 'range']),
  p('stable', 'military', 'villager', ['buildMil', 'stable']),
  p('siegeWorkshop', 'military', 'villager', ['buildMil', 'siegeWorkshop']),
  p('militia3', 'military', 'none', ['goBarracks', ...rep('militia', 3)]),
  p('spear3', 'military', 'none', ['goBarracks', ...rep('spearman', 3)]),
  p('militiaUp', 'military', 'none', ['goBarracks', 'militiaUp']),
  p('archer5', 'military', 'none', ['goRange', ...rep('archer', 5)]),
  p('skirm5', 'military', 'none', ['goRange', ...rep('skirmisher', 5)]),
  p('allRangesArcher', 'military', 'none', ['allRanges', ...rep('archer', 2)]),
  p('scout2', 'military', 'none', ['goStable', ...rep('scout', 2)]),
  p('knight3', 'military', 'none', ['goStable', ...rep('knight', 3)]),
  p('camel2', 'military', 'none', ['goStable', ...rep('camel', 2)]),
  p('allStablesKnight', 'military', 'none', ['allStables', ...rep('knight', 2)]),
  p('mangonel', 'military', 'none', ['goSiege', 'mangonel']),
  p('ram2', 'military', 'none', ['goSiege', ...rep('ram', 2)]),
  p('arrowUp', 'military', 'none', ['goBlacksmith', 'arrowUp']),
  p('meleeUp', 'military', 'none', ['goBlacksmith', 'meleeUp']),
  // muro e defesa
  p('palisade', 'defense', 'villager', ['buildMil', 'palisade']),
  p('palisadeGate', 'defense', 'villager', ['buildMil', 'palisadeGate']),
  p('stoneWall', 'defense', 'villager', ['buildMil', 'stoneWall']),
  p('gate', 'defense', 'villager', ['buildMil', 'gate']),
  p('tower', 'defense', 'villager', ['buildMil', 'tower']),
  p('outpost', 'defense', 'villager', ['buildMil', 'outpost']),
  p('castle', 'defense', 'villager', ['buildMil', 'castle']),
  p('idlePalisade', 'defense', 'none', ['idleVil', 'buildMil', 'palisade']),
  p('townBell', 'defense', 'none', ['goTc', 'townBell']),
  p('backToWork', 'defense', 'none', ['goTc', 'backToWork']),
  p('defSpear', 'defense', 'none', ['goBarracks', ...rep('spearman', 2)]),
  // controle de exército
  p('patrol', 'army', 'army', ['patrol']),
  p('attackMove', 'army', 'army', ['attackMove']),
  p('standGround', 'army', 'army', ['standGround']),
  p('defensive', 'army', 'army', ['defensive']),
  p('aggressive', 'army', 'army', ['aggressive']),
  p('noAttack', 'army', 'army', ['noAttack']),
  p('lineForm', 'army', 'army', ['lineForm']),
  p('boxForm', 'army', 'army', ['boxForm']),
  p('staggeredForm', 'army', 'army', ['staggeredForm']),
  p('flankForm', 'army', 'army', ['flankForm']),
  p('stop', 'army', 'army', ['stop']),
  p('groupCreate', 'army', 'army', ['groupCreate']),
  p('groupSelect', 'army', 'none', ['groupSelect']),
  p('idleMil', 'army', 'none', ['idleMil']),
  p('groupAttackMove', 'army', 'none', ['groupSelect', 'attackMove']),
  p('groupFlank', 'army', 'none', ['groupSelect', 'flankForm']),
];

export const promptsOf = (set: SetId) => (set === 'all' ? PROMPTS : PROMPTS.filter((x) => x.set === set));

export const sameBinding = (a: Binding, b: Binding) =>
  a.code === b.code && !!a.ctrl === !!b.ctrl && !!a.shift === !!b.shift && !!a.alt === !!b.alt;

/** Teclas que só modificam: sozinhas não contam como tentativa. */
export const MODIFIER_CODES = new Set(['ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'CapsLock', '']);

/** Ctrl+W/T/N (com ou sem Shift): o navegador fecha ou abre aba antes de a página receber a tecla. */
export const isReserved = (b: Binding) => !!b.ctrl && ['KeyW', 'KeyT', 'KeyN'].includes(b.code);

const CODE_LABEL: Record<string, string> = {
  Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Minus: '-', Equal: '=', Backquote: '`', Space: 'Space', Delete: 'Del', Backspace: 'Backspace', Enter: 'Enter', Tab: 'Tab',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
};
/** Rótulo da tecla pela posição no teclado americano (o mesmo que o jogo mostra). */
export function keyLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return CODE_LABEL[code] ?? code;
}
export const bindingParts = (b: Binding): string[] => [...(b.ctrl ? ['Ctrl'] : []), ...(b.shift ? ['Shift'] : []), ...(b.alt ? ['Alt'] : []), keyLabel(b.code)];

/** Valida o que veio do localStorage: só entra ação conhecida com `code` em texto. */
export function cleanKeys(raw: unknown): Partial<Record<ActionId, Binding>> {
  const out: Partial<Record<ActionId, Binding>> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const id of ACTION_IDS) {
    const v = (raw as Record<string, unknown>)[id];
    if (!v || typeof v !== 'object') continue;
    const b = v as Record<string, unknown>;
    if (typeof b.code !== 'string' || b.code.length === 0 || b.code.length > 24) continue;
    out[id] = { code: b.code, ...(b.ctrl === true ? { ctrl: true } : {}), ...(b.shift === true ? { shift: true } : {}), ...(b.alt === true ? { alt: true } : {}) };
  }
  return out;
}
