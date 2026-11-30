import { z } from 'zod';

export const resultSchema = z.object({ code: z.number(), message: z.string() });

export const memberSchema = z.object({
  profile_id: z.number(),
  name: z.string(), // "/steam/<id64>" ou "/xbox/..."
  alias: z.string(),
  personal_statgroup_id: z.number(),
  xp: z.number(),
  level: z.number(),
  leaderboardregion_id: z.number(),
  country: z.string(),
  clanlist_name: z.string().optional().default(''),
});

export const statGroupSchema = z.object({
  id: z.number(),
  name: z.string(),
  type: z.number(),
  members: z.array(memberSchema),
});

export const leaderboardStatSchema = z.object({
  statgroup_id: z.number(),
  leaderboard_id: z.number(),
  wins: z.number(),
  losses: z.number(),
  streak: z.number(),
  disputes: z.number(),
  drops: z.number(),
  rank: z.number(),
  ranktotal: z.number(),
  ranklevel: z.number(),
  rating: z.number(),
  regionrank: z.number(),
  regionranktotal: z.number(),
  lastmatchdate: z.number(),
  highestrank: z.number(),
  highestranklevel: z.number(),
  highestrating: z.number(),
});

export const personalStatResponse = z.object({
  result: resultSchema,
  statGroups: z.array(statGroupSchema).default([]),
  leaderboardStats: z.array(leaderboardStatSchema).default([]),
});

export const matchMemberSchema = z.object({
  matchhistory_id: z.number(),
  profile_id: z.number(),
  civilization_id: z.number(),
  statgroup_id: z.number(),
  teamid: z.number(),
  wins: z.number(),
  losses: z.number(),
  streak: z.number(),
  arbitration: z.number(),
  outcome: z.number(), // 1 = vitória, 0 = derrota (observado)
  oldrating: z.number(),
  newrating: z.number(),
  reporttype: z.number(),
});

export const matchSchema = z.object({
  id: z.number(),
  creator_profile_id: z.number(),
  mapname: z.string(),
  maxplayers: z.number(),
  matchtype_id: z.number(),
  description: z.string(),
  startgametime: z.number(),
  completiontime: z.number(),
  observertotal: z.number(),
  matchhistorymember: z.array(matchMemberSchema),
});

export const matchHistoryResponse = z.object({
  result: resultSchema,
  matchHistoryStats: z.array(matchSchema).default([]),
  profiles: z.array(memberSchema).default([]),
});

export const leaderboardResponse = z.object({
  result: resultSchema,
  statGroups: z.array(statGroupSchema).default([]),
  leaderboardStats: z.array(leaderboardStatSchema).default([]),
  rankTotal: z.number().optional(),
});

export type Member = z.infer<typeof memberSchema>;
export type LeaderboardStat = z.infer<typeof leaderboardStatSchema>;
export type ApiMatch = z.infer<typeof matchSchema>;
export type ApiMatchMember = z.infer<typeof matchMemberSchema>;

/** Lobby anunciado (findAdvertisements). Números vêm como string em matchmembers. */
export const advertisementSchema = z.object({
  id: z.number(),
  host_profile_id: z.number(),
  description: z.string().nullable().optional().default(''),
  passwordprotected: z.number().optional().default(0),
  maxplayers: z.number(),
  matchtype_id: z.number().optional().default(0),
  state: z.number().optional().default(0),
  matchmembers: z.array(z.object({ profile_id: z.coerce.number() })).optional().default([]),
});
export const advertisementsResponse = z.object({ result: resultSchema, matches: z.array(advertisementSchema) });
export type Advertisement = z.infer<typeof advertisementSchema>;

/** Clã do jogo (community/clan/getClanInfoFull). Rank: 1 = líder, 2 = oficial, 3 = membro. O ícone é asset do jogo: não exibir. */
export const clanMemberSchema = z.object({
  avatar: z.object({ profile_id: z.number(), alias: z.string(), name: z.string().optional().default('') }),
  membershipstatus: z.number().optional(),
  playerlistpermission_rank: z.number(),
});
export const clanInfoResponse = z.object({
  result: resultSchema,
  clan: z.object({
    id: z.number(),
    name: z.string(),
    fullname: z.string().optional().default(''),
    description: z.string().optional().default(''),
    membercount: z.number().optional().default(0),
    members: z.array(clanMemberSchema).optional().default([]),
  }).optional(),
});
export type ClanInfo = NonNullable<z.infer<typeof clanInfoResponse>['clan']>;
