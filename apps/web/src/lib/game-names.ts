/**
 * Nomes de edifícios, unidades e tecnologias como o analyzer devolve (inglês) → português oficial do jogo.
 * Conferidos em 07/12/2026 no arquivo de textos PT-BR da instalação. Nome fora da lista aparece em inglês.
 */
const PT: Record<string, string> = {
  // edifícios
  Barracks: 'Quartel', 'Archery Range': 'Campo de Arqueiros', Stable: 'Estábulo', 'Siege Workshop': 'Oficina de Cerco',
  Blacksmith: 'Ferraria', Market: 'Mercado', 'Watch Tower': 'Torre de Vigia', Monastery: 'Mosteiro', Dock: 'Doca',
  'Town Center': 'Centro da Cidade', Castle: 'Castelo', University: 'Universidade', Outpost: 'Posto Avançado', Donjon: 'Donjon',
  // unidades
  'Scout Cavalry': 'Batedor a Cavalo', Archer: 'Arqueiro', Skirmisher: 'Escaramuçador', Militia: 'Milícia', Spearman: 'Lanceiro',
  Knight: 'Cavaleiro', 'Camel Rider': 'Cameleiro', 'Eagle Scout': 'Batedor Águia', 'Cavalry Archer': 'Arqueiro Montado',
  Monk: 'Monge', Mangonel: 'Manganela', Scorpion: 'Escorpião', 'Battering Ram': 'Aríete', Serjeant: 'Sargento',
  'Flemish Militia': 'Milícia Flamenga', 'Transport Ship': 'Navio de Transporte',
  // tecnologias
  'Castle Age': 'Idade dos Castelos', 'Imperial Age': 'Idade Imperial', 'Man-at-Arms': 'Homem de Armas',
  'Double-Bit Axe': 'Machado Duplo', 'Bow Saw': 'Serra em Arco', 'Horse Collar': 'Cabresto', 'Heavy Plow': 'Arado Forte',
  'Gold Mining': 'Mineração de Ouro', 'Stone Mining': 'Mineração de Pedra', Wheelbarrow: 'Carrinho de Mão',
  'Town Watch': 'Patrulha da Cidade', Fletching: 'Rêmige', Forging: 'Forja', 'Scale Mail Armor': 'Armadura de Escamas',
  'Scale Barding Armor': 'Barda de Escamas', 'Padded Archer Armor': 'Armadura de Arqueiro Acolchoada', Bloodlines: 'Linhagem',
  Husbandry: 'Pecuária', Supplies: 'Suprimentos', Gambesons: 'Perpontes', Arson: 'Incêndio', Squires: 'Escudeiros',
  'Light Cavalry': 'Cavalaria Ligeira', Domestication: 'Domesticação',
};

export const gameName = (name: string, lang: 'pt' | 'en') => (lang === 'pt' ? PT[name] ?? name : name);
