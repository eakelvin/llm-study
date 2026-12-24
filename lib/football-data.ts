const BASE_URL = "https://api.football-data.org/v4";

type Json = Record<string, unknown>;

function asRecord(value: unknown): Json {
  return value && typeof value === "object" ? (value as Json) : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown) {
  return typeof value === "number" ? value : null;
}

async function footballFetch(path: string) {
  const token = process.env.FOOTBALL_DATA_ORG;
  if (!token) {
    throw new Error("FOOTBALL_DATA_ORG is missing.");
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    headers: { "X-Auth-Token": token },
    cache: "no-store",
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      asString(asRecord(payload).message) ||
      `Football data request failed (${response.status}).`;
    throw new Error(message);
  }

  return payload;
}

function teamName(value: unknown) {
  const team = asRecord(value);
  return asString(team.shortName) || asString(team.name);
}

function summarizeMatch(value: unknown) {
  const match = asRecord(value);
  const score = asRecord(match.score);
  const fullTime = asRecord(score.fullTime);
  return {
    id: asNumber(match.id),
    utcDate: asString(match.utcDate),
    status: asString(match.status),
    competition: asString(asRecord(match.competition).name),
    home: teamName(match.homeTeam),
    away: teamName(match.awayTeam),
    homeScore: asNumber(fullTime.home),
    awayScore: asNumber(fullTime.away),
  };
}

function query(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export async function listCompetitions() {
  const payload = asRecord(await footballFetch("/competitions"));
  return asArray(payload.competitions).map((item) => {
    const competition = asRecord(item);
    return {
      code: asString(competition.code),
      name: asString(competition.name),
      type: asString(competition.type),
    };
  });
}

export async function getStandings(competition: string) {
  const payload = asRecord(
    await footballFetch(`/competitions/${encodeURIComponent(competition)}/standings`),
  );
  const tables = asArray(payload.standings).map((item) => {
    const standing = asRecord(item);
    return {
      type: asString(standing.type),
      table: asArray(standing.table).map((row) => {
        const entry = asRecord(row);
        return {
          position: asNumber(entry.position),
          team: teamName(entry.team),
          played: asNumber(entry.playedGames),
          won: asNumber(entry.won),
          draw: asNumber(entry.draw),
          lost: asNumber(entry.lost),
          points: asNumber(entry.points),
          goalDifference: asNumber(entry.goalDifference),
        };
      }),
    };
  });

  return {
    competition: asString(asRecord(payload.competition).name) || competition,
    tables: tables.filter((table) => table.type === "TOTAL" || tables.length === 1),
  };
}

export async function getCompetitionMatches(input: {
  competition: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  matchday?: number;
}) {
  const payload = asRecord(
    await footballFetch(
      `/competitions/${encodeURIComponent(input.competition)}/matches${query({
        status: input.status,
        dateFrom: input.dateFrom,
        dateTo: input.dateTo,
        matchday: input.matchday,
      })}`,
    ),
  );

  return {
    competition: asString(asRecord(payload.competition).name) || input.competition,
    matches: asArray(payload.matches).slice(0, 20).map(summarizeMatch),
  };
}

export async function findTeam(name: string, competition?: string) {
  const path = competition
    ? `/competitions/${encodeURIComponent(competition)}/teams`
    : "/teams";
  const payload = asRecord(await footballFetch(path));
  const needle = name.trim().toLowerCase();

  return asArray(payload.teams)
    .map((item) => {
      const team = asRecord(item);
      return {
        id: asNumber(team.id),
        name: asString(team.name),
        shortName: asString(team.shortName),
        tla: asString(team.tla),
      };
    })
    .filter((team) =>
      [team.name, team.shortName, team.tla]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    )
    .slice(0, 8);
}

export async function getTeam(teamId: number) {
  const payload = asRecord(await footballFetch(`/teams/${teamId}`));
  return {
    id: asNumber(payload.id),
    name: asString(payload.name),
    shortName: asString(payload.shortName),
    venue: asString(payload.venue),
    clubColors: asString(payload.clubColors),
    coach: asString(asRecord(payload.coach).name),
    competitions: asArray(payload.runningCompetitions).map((item) =>
      asString(asRecord(item).name),
    ),
    squad: asArray(payload.squad).map((item) => {
      const player = asRecord(item);
      return {
        id: asNumber(player.id),
        name: asString(player.name),
        position: asString(player.position),
        nationality: asString(player.nationality),
        shirtNumber: asNumber(player.shirtNumber),
      };
    }),
  };
}

export async function getTeamMatches(input: {
  teamId: number;
  status?: string;
  limit?: number;
}) {
  const payload = asRecord(
    await footballFetch(
      `/teams/${input.teamId}/matches${query({
        status: input.status,
        limit: input.limit ?? 8,
      })}`,
    ),
  );

  return {
    matches: asArray(payload.matches).map(summarizeMatch),
  };
}

export async function findPlayer(name: string, teamId: number) {
  const team = await getTeam(teamId);
  const needle = name.trim().toLowerCase();
  return {
    team: team.shortName || team.name,
    players: team.squad.filter((player) =>
      player.name.toLowerCase().includes(needle),
    ),
  };
}

export async function getPerson(personId: number) {
  const payload = asRecord(await footballFetch(`/persons/${personId}`));
  const currentTeam = asRecord(payload.currentTeam);
  return {
    id: asNumber(payload.id),
    name: asString(payload.name),
    position: asString(payload.position),
    nationality: asString(payload.nationality),
    dateOfBirth: asString(payload.dateOfBirth),
    shirtNumber: asNumber(payload.shirtNumber),
    team: asString(currentTeam.shortName) || asString(currentTeam.name),
  };
}
