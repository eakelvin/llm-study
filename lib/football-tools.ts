import type { Tool } from "openai/resources/responses/responses";
import {
  findPlayer,
  findTeam,
  getCompetitionMatches,
  getPerson,
  getStandings,
  getTeam,
  getTeamMatches,
  listCompetitions,
} from "@/lib/football-data";

export const FOOTBALL_TOOLS: Tool[] = [
  {
    type: "function",
    name: "list_competitions",
    description: "List football competitions available from Football-Data.org.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
    strict: false,
  },
  {
    type: "function",
    name: "get_standings",
    description:
      "Get the current table for a league. Use competition codes such as PL, PD, BL1, SA, FL1, CL.",
    parameters: {
      type: "object",
      properties: {
        competition: {
          type: "string",
          description: "Competition code, for example PL for the Premier League.",
        },
      },
      required: ["competition"],
      additionalProperties: false,
    },
    strict: false,
  },
  {
    type: "function",
    name: "get_competition_matches",
    description: "Get fixtures or results for a competition.",
    parameters: {
      type: "object",
      properties: {
        competition: { type: "string" },
        status: {
          type: "string",
          description: "SCHEDULED, LIVE, IN_PLAY, PAUSED, or FINISHED.",
        },
        dateFrom: { type: "string", description: "YYYY-MM-DD" },
        dateTo: { type: "string", description: "YYYY-MM-DD" },
        matchday: { type: "number" },
      },
      required: ["competition"],
      additionalProperties: false,
    },
    strict: false,
  },
  {
    type: "function",
    name: "find_team",
    description: "Find a team by name and return its id.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string" },
        competition: {
          type: "string",
          description: "Optional competition code to narrow the search.",
        },
      },
      required: ["name"],
      additionalProperties: false,
    },
    strict: false,
  },
  {
    type: "function",
    name: "get_team",
    description: "Get team details and squad by team id.",
    parameters: {
      type: "object",
      properties: {
        teamId: { type: "number" },
      },
      required: ["teamId"],
      additionalProperties: false,
    },
    strict: false,
  },
  {
    type: "function",
    name: "get_team_matches",
    description: "Get recent or upcoming matches for a team.",
    parameters: {
      type: "object",
      properties: {
        teamId: { type: "number" },
        status: { type: "string" },
        limit: { type: "number" },
      },
      required: ["teamId"],
      additionalProperties: false,
    },
    strict: false,
  },
  {
    type: "function",
    name: "find_player",
    description: "Find a player in a team's squad by name.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string" },
        teamId: { type: "number" },
      },
      required: ["name", "teamId"],
      additionalProperties: false,
    },
    strict: false,
  },
  {
    type: "function",
    name: "get_person",
    description: "Get player or person details by person id.",
    parameters: {
      type: "object",
      properties: {
        personId: { type: "number" },
      },
      required: ["personId"],
      additionalProperties: false,
    },
    strict: false,
  },
];

function asRecord(value: unknown) {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

export async function runFootballTool(name: string, rawArgs: string) {
  const args = asRecord(JSON.parse(rawArgs || "{}"));

  try {
    if (name === "list_competitions") {
      return await listCompetitions();
    }
    if (name === "get_standings") {
      return await getStandings(String(args.competition ?? ""));
    }
    if (name === "get_competition_matches") {
      return await getCompetitionMatches({
        competition: String(args.competition ?? ""),
        status: typeof args.status === "string" ? args.status : undefined,
        dateFrom: typeof args.dateFrom === "string" ? args.dateFrom : undefined,
        dateTo: typeof args.dateTo === "string" ? args.dateTo : undefined,
        matchday: typeof args.matchday === "number" ? args.matchday : undefined,
      });
    }
    if (name === "find_team") {
      return await findTeam(
        String(args.name ?? ""),
        typeof args.competition === "string" ? args.competition : undefined,
      );
    }
    if (name === "get_team") {
      return await getTeam(Number(args.teamId));
    }
    if (name === "get_team_matches") {
      return await getTeamMatches({
        teamId: Number(args.teamId),
        status: typeof args.status === "string" ? args.status : undefined,
        limit: typeof args.limit === "number" ? args.limit : undefined,
      });
    }
    if (name === "find_player") {
      return await findPlayer(String(args.name ?? ""), Number(args.teamId));
    }
    if (name === "get_person") {
      return await getPerson(Number(args.personId));
    }
    return { error: `Unknown tool: ${name}` };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Football lookup failed.",
    };
  }
}
