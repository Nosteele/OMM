using System.Text.Json.Nodes;
using Microsoft.Extensions.Options;
using Npgsql;
using NpgsqlTypes;

namespace Omm.Api;

// Player profile shapes. Everything here is computed from finished matches (player_match_stats) and public moves
// (player_moves): no hidden values.
/// Totals over a set of games. Avg* and CsPerMin are per game / per minute, rounded to one decimal; Kda = (K+A)/max(1,D).
public record StatLine(int Games, int Wins, int Losses, int WinRate, int Kills, int Deaths, int Assists,
    double AvgKills, double AvgDeaths, double AvgAssists, double Kda, double AvgCs, double CsPerMin, int AvgGold, int AvgDamage);
public record SeasonStats(int? Season, string[] Teams, StatLine Stats, SeasonLeague[] Leagues);
/// A league week the player played in (regular season or playoffs), for the season breakdown: which league, the week
/// of the Season, and the team they played for there.
public record SeasonLeague(Guid LeagueId, int Week, string Name, Guid? ClubId, string Team);
public record ChampionStats(string Champion, StatLine Stats, DateTime LastPlayed);
/// A spell at a club. Kind "signed" = a contract (wage, seasons, how it ended: release, expire, retire, or null while
/// still there); "cpu" = games for a CPU side in the league (house teams use public players without signing them).
public record TeamStint(Guid? ClubId, string Name, string Kind, DateTime From, DateTime? To, string? Ended, int? Wage, int? Seasons,
    StatLine Stats);
public record GameLine(Guid? FixtureId, Guid? MatchId, string Kind, int? Season, string Team, string Opponent, bool Win, string Role,
    string Champion, int Kills, int Deaths, int Assists, int Cs, int Gold, int Damage, int Level, string[] Items, int DurationS, DateTime PlayedAt);
public record PlayerCareer(Guid PlayerId, string Scope, StatLine Totals, SeasonStats[] Seasons, ChampionStats[] Champions,
    TeamStint[] Teams, GameLine[] Recent);

/// Side of a finished match, for recording lines. Team 0 = home.
public record LineSide(Guid? ClubId, string Name);

public class PlayerStats(NpgsqlDataSource db, SimRunner sim, ILogger<PlayerStats> log)
{
    public static readonly string[] Scopes = ["all", "league", "friendly"];
    public const int RecentGames = 20;

    // =====================================================================================================
    // Recording
    // =====================================================================================================

    /// Inserts one row per line (skipping players that no longer exist). Idempotent per match: a second call for the
    /// same fixture or match changes nothing. Role is the player's role now (roles don't change between matches).
    public static async Task Record(NpgsqlConnection conn, NpgsqlTransaction? tx, Guid? fixtureId, Guid? matchId, string kind,
        int? splitId, LineSide[] sides, int winner, int durationS, DateTime playedAt, IEnumerable<PlayerLine> lines)
    {
        await using var batch = new NpgsqlBatch(conn, tx);
        foreach (var l in lines)
        {
            if (l.Team is not (0 or 1)) continue;
            var me = sides[l.Team]; var them = sides[1 - l.Team];
            var cmd = new NpgsqlBatchCommand(@"insert into player_match_stats (player_id, fixture_id, match_id, kind, split_id, club_id,
                    team_name, opponent, role, champion_id, win, kills, deaths, assists, cs, gold, damage, healed, level, items, duration_s, played_at)
                select p.id, @f, @m, @k, @s, @c, @tn, @op, p.role, @ch, @w, @ki, @de, @as, @cs, @go, @dm, @he, @lv, @it, @d, @at
                from players p where p.id = @p
                on conflict do nothing");
            var ps = cmd.Parameters;
            ps.Add(new NpgsqlParameter("f", NpgsqlDbType.Uuid) { Value = (object?)fixtureId ?? DBNull.Value });
            ps.Add(new NpgsqlParameter("m", NpgsqlDbType.Uuid) { Value = (object?)matchId ?? DBNull.Value });
            ps.AddWithValue("k", kind);
            ps.Add(new NpgsqlParameter("s", NpgsqlDbType.Integer) { Value = (object?)splitId ?? DBNull.Value });
            ps.Add(new NpgsqlParameter("c", NpgsqlDbType.Uuid) { Value = (object?)me.ClubId ?? DBNull.Value });
            ps.AddWithValue("tn", me.Name);
            ps.AddWithValue("op", them.Name);
            ps.AddWithValue("ch", l.Champion);
            ps.AddWithValue("w", l.Team == winner);
            ps.AddWithValue("ki", (short)Math.Clamp(l.Kills, 0, 999));
            ps.AddWithValue("de", (short)Math.Clamp(l.Deaths, 0, 999));
            ps.AddWithValue("as", (short)Math.Clamp(l.Assists, 0, 999));
            ps.AddWithValue("cs", (short)Math.Clamp(l.Cs, 0, 9999));
            ps.AddWithValue("go", Math.Max(0, l.Gold));
            ps.AddWithValue("dm", Math.Max(0, l.Damage));
            ps.AddWithValue("he", Math.Max(0, l.Healed));
            ps.AddWithValue("lv", (short)Math.Clamp(l.Level, 1, 99));
            ps.AddWithValue("it", l.Items ?? []);
            ps.AddWithValue("d", durationS);
            ps.AddWithValue("at", DateTime.SpecifyKind(playedAt, DateTimeKind.Utc));
            ps.AddWithValue("p", l.PlayerId);
            batch.BatchCommands.Add(cmd);
        }
        if (batch.BatchCommands.Count > 0) await batch.ExecuteNonQueryAsync();
    }

    /// The Split running now (latest drawn), for friendlies. Null before the first draw.
    public static async Task<int?> CurrentSplit(NpgsqlConnection conn, NpgsqlTransaction? tx)
    {
        await using var cmd = new NpgsqlCommand("select id from splits order by starts_at desc, id desc limit 1", conn, tx);
        return await cmd.ExecuteScalarAsync() is int id ? id : null;
    }

    // =====================================================================================================
    // Backfill
    // =====================================================================================================

    /// League fixtures played before lines were recorded: re-run each stored input with the current sim, and keep the
    /// lines only if the replay reproduces the stored result (winner, kills, towers, duration). Fixtures that don't
    /// reproduce (played on an older sim) are marked done without lines. Returns how many fixtures it looked at.
    public async Task<int> Backfill(int max = 500, CancellationToken ct = default)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        var todo = new List<(Guid Id, int Split, string Stage, Guid? Hc, Guid? Ac, string Hn, string An, int W, int Hk, int Ak, int Ht, int At, int D, DateTime At2, string? Input)>();
        await using (var cmd = new NpgsqlCommand(@"select f.id, l.split_id, f.stage, f.home_club_id, f.away_club_id,
                coalesce(f.home_name, ''), coalesce(f.away_name, ''), f.winner, f.home_kills, f.away_kills, f.home_towers, f.away_towers,
                f.duration_s, coalesce(f.played_at, f.kickoff_at), f.input::text
            from fixtures f join leagues l on l.id = f.league_id
            where f.status = 'done' and not f.stats_done order by f.kickoff_at limit @n", conn))
        {
            cmd.Parameters.AddWithValue("n", max);
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
                todo.Add((r.GetGuid(0), r.GetInt32(1), r.GetString(2), r.IsDBNull(3) ? null : r.GetGuid(3), r.IsDBNull(4) ? null : r.GetGuid(4),
                    r.GetString(5), r.GetString(6), r.GetInt16(7), r.GetInt16(8), r.GetInt16(9), r.GetInt16(10), r.GetInt16(11),
                    r.GetInt32(12), r.GetDateTime(13), r.IsDBNull(14) ? null : r.GetString(14)));
        }
        var done = 0;
        foreach (var f in todo)
        {
            PlayerLine[] lines = [];
            if (f.Input is not null)
            {
                try
                {
                    var input = JsonNode.Parse(f.Input)!;
                    // The stored input carries the replay record (result, sim version); createMatch only needs the match.
                    if (input is JsonObject o) { o.Remove("result"); o.Remove("simVersion"); }
                    var o2 = await sim.Replay(input, ct);
                    if (o2.Winner == f.W && o2.HomeKills == f.Hk && o2.AwayKills == f.Ak && o2.HomeTowers == f.Ht
                        && o2.AwayTowers == f.At && o2.DurationS == f.D)
                        lines = o2.Lines;
                }
                catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
                catch (Exception e) { log.LogWarning(e, "Stats backfill: fixture {Fixture} didn't replay", f.Id); }
            }
            await using var tx = await conn.BeginTransactionAsync(ct);
            if (lines.Length > 0)
            {
                await Record(conn, tx, f.Id, null, f.Stage == "regular" ? "league" : "playoff", f.Split,
                    [new(f.Hc, f.Hn), new(f.Ac, f.An)], f.W, f.D, f.At2, lines);
                done++;
            }
            await using (var mark = new NpgsqlCommand("update fixtures set stats_done = true where id = @id", conn, tx))
            {
                mark.Parameters.AddWithValue("id", f.Id);
                await mark.ExecuteNonQueryAsync(ct);
            }
            await tx.CommitAsync(ct);
        }
        if (todo.Count > 0) log.LogInformation("Stats backfill: {Done} of {Count} past league matches reproduced", done, todo.Count);
        return todo.Count;
    }

    // =====================================================================================================
    // Reading
    // =====================================================================================================

    record Row(Guid? FixtureId, Guid? MatchId, string Kind, int? Season, Guid? ClubId, string Team, string Opponent, string Role,
        string Champion, bool Win, int Kills, int Deaths, int Assists, int Cs, int Gold, int Damage, int Level, string[] Items,
        int DurationS, DateTime PlayedAt);

    record MoveRow(Guid ClubId, string Club, string Kind, int Wage, int Seasons, DateTime At);

    /// Career profile: totals, per Season, per champion, per club (contracts and CPU spells), and the latest games.
    /// scope: all | league (regular season and playoffs) | friendly. Null if the player doesn't exist.
    public async Task<PlayerCareer?> Career(Guid playerId, string? scope)
    {
        scope = Scopes.Contains(scope) ? scope! : "all";
        await using var conn = await db.OpenConnectionAsync();
        await using (var cmd = new NpgsqlCommand("select 1 from players where id = @id", conn))
        {
            cmd.Parameters.AddWithValue("id", playerId);
            if (await cmd.ExecuteScalarAsync() is null) return null;
        }

        var rows = new List<Row>();
        await using (var cmd = new NpgsqlCommand(@"select s.fixture_id, s.match_id, s.kind, se.number, s.club_id, s.team_name, s.opponent,
                s.role, s.champion_id, s.win, s.kills, s.deaths, s.assists, s.cs, s.gold, s.damage, s.level, s.items, s.duration_s, s.played_at
            from player_match_stats s left join splits sp on sp.id = s.split_id left join seasons se on se.id = sp.season_id
            where s.player_id = @p and (@scope = 'all' or (@scope = 'friendly') = (s.kind = 'friendly'))
            order by s.played_at desc, s.id desc", conn))
        {
            cmd.Parameters.AddWithValue("p", playerId);
            cmd.Parameters.AddWithValue("scope", scope);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync())
                rows.Add(new(r.IsDBNull(0) ? null : r.GetGuid(0), r.IsDBNull(1) ? null : r.GetGuid(1), r.GetString(2),
                    r.IsDBNull(3) ? null : r.GetInt32(3), r.IsDBNull(4) ? null : r.GetGuid(4), r.GetString(5), r.GetString(6),
                    r.GetString(7), r.GetString(8), r.GetBoolean(9), r.GetInt16(10), r.GetInt16(11), r.GetInt16(12), r.GetInt16(13),
                    r.GetInt32(14), r.GetInt32(15), r.GetInt16(16), r.GetFieldValue<string[]>(17), r.GetInt32(18),
                    DateTime.SpecifyKind(r.GetDateTime(19), DateTimeKind.Utc)));
        }

        var moves = new List<MoveRow>();
        await using (var cmd = new NpgsqlCommand(@"select m.club_id, c.name, m.kind, m.wage, m.seasons, m.created_at
            from player_moves m join clubs c on c.id = m.club_id where m.player_id = @p order by m.created_at, m.id", conn))
        {
            cmd.Parameters.AddWithValue("p", playerId);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync())
                moves.Add(new(r.GetGuid(0), r.GetString(1), r.GetString(2), r.GetInt32(3), r.GetInt16(4),
                    DateTime.SpecifyKind(r.GetDateTime(5), DateTimeKind.Utc)));
        }

        var leagues = new List<(int Season, SeasonLeague League)>();
        await using (var cmd = new NpgsqlCommand(@"select distinct on (f.league_id) se.number, f.league_id, sp.week, l.tier, l.number, l.starter,
                s.club_id, s.team_name
            from player_match_stats s join fixtures f on f.id = s.fixture_id join leagues l on l.id = f.league_id
            join splits sp on sp.id = l.split_id join seasons se on se.id = sp.season_id
            where s.player_id = @p order by f.league_id, s.played_at desc", conn))
        {
            cmd.Parameters.AddWithValue("p", playerId);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync())
            {
                var tier = r.GetInt16(3);
                var name = r.GetBoolean(5) ? "Starter League" : $"{Ladder.TierName(tier)} League {r.GetInt32(4)}";
                leagues.Add((r.GetInt32(0), new(r.GetGuid(1), r.GetInt16(2), name, r.IsDBNull(6) ? null : r.GetGuid(6), r.GetString(7))));
            }
        }
        var seasons = rows.GroupBy(r => r.Season)
            .OrderByDescending(g => g.Key ?? int.MaxValue)
            .Select(g => new SeasonStats(g.Key, g.Select(r => r.Team).Distinct().ToArray(), Sum(g),
                leagues.Where(l => l.Season == g.Key).Select(l => l.League).OrderBy(l => l.Week).ToArray())).ToArray();
        var champions = rows.GroupBy(r => r.Champion)
            .Select(g => new ChampionStats(g.Key, Sum(g), g.Max(r => r.PlayedAt)))
            .OrderByDescending(c => c.Stats.Games).ThenByDescending(c => c.LastPlayed).ToArray();
        var recent = rows.Take(RecentGames).Select(r => new GameLine(r.FixtureId, r.MatchId, r.Kind, r.Season, r.Team, r.Opponent, r.Win,
            r.Role, r.Champion, r.Kills, r.Deaths, r.Assists, r.Cs, r.Gold, r.Damage, r.Level, r.Items, r.DurationS, r.PlayedAt)).ToArray();
        return new(playerId, scope, Sum(rows), seasons, champions, Teams(moves, rows), recent);
    }

    /// Contracts from the move log (a sign opens a spell; release, expire or retire closes it), each with the games
    /// played for that club during it, plus CPU sides the player turned out for. Newest first.
    static TeamStint[] Teams(List<MoveRow> moves, List<Row> rows)
    {
        var spells = new List<(Guid Club, string Name, DateTime From, DateTime? To, string? Ended, int Wage, int Seasons)>();
        foreach (var m in moves)
        {
            var open = spells.FindLastIndex(s => s.To is null && s.Ended is null);
            if (m.Kind == "sign")
            {
                if (open >= 0) spells[open] = spells[open] with { To = m.At, Ended = "release" };   // missing close: treat as left
                spells.Add((m.ClubId, m.Club, m.At, null, null, m.Wage, m.Seasons));
            }
            else if (open >= 0 && spells[open].Club == m.ClubId)
                spells[open] = spells[open] with { To = m.At, Ended = m.Kind };
        }
        // Each club game goes to the spell at that club it fell in (by time), else the nearest spell at that club.
        var byStint = new List<Row>[spells.Count];
        for (var i = 0; i < spells.Count; i++) byStint[i] = [];
        var orphans = new List<Row>();
        foreach (var r in rows.Where(r => r.ClubId is not null))
        {
            var idx = -1;
            for (var i = 0; i < spells.Count; i++)
            {
                if (spells[i].Club != r.ClubId) continue;
                if (idx < 0) idx = i;
                if (spells[i].From <= r.PlayedAt) idx = i;
            }
            if (idx >= 0) byStint[idx].Add(r); else orphans.Add(r);
        }
        var list = spells.Select((s, i) => new TeamStint(s.Club, s.Name, "signed", s.From, s.To, s.Ended, s.Wage, s.Seasons, Sum(byStint[i])))
            .ToList();
        // Games for a club with no contract on record (moves from before the log existed).
        list.AddRange(orphans.GroupBy(r => r.ClubId).Select(g => new TeamStint(g.Key, g.First().Team, "signed",
            g.Min(r => r.PlayedAt), g.Max(r => r.PlayedAt), null, null, null, Sum(g))));
        list.AddRange(rows.Where(r => r.ClubId is null).GroupBy(r => r.Team).Select(g => new TeamStint(null, g.Key, "cpu",
            g.Min(r => r.PlayedAt), g.Max(r => r.PlayedAt), null, null, null, Sum(g))));
        return list.OrderByDescending(t => t.To is null && t.Kind == "signed" ? DateTime.MaxValue : t.To ?? t.From)
            .ThenByDescending(t => t.From).ToArray();
    }

    static StatLine Sum(IEnumerable<Row> games)
    {
        int n = 0, w = 0, k = 0, d = 0, a = 0, cs = 0, dur = 0; long gold = 0, dmg = 0;
        foreach (var g in games) { n++; if (g.Win) w++; k += g.Kills; d += g.Deaths; a += g.Assists; cs += g.Cs; gold += g.Gold; dmg += g.Damage; dur += g.DurationS; }
        double Avg(double v) => n == 0 ? 0 : Math.Round(v / n, 1);
        return new(n, w, n - w, n == 0 ? 0 : (int)Math.Round(100.0 * w / n), k, d, a, Avg(k), Avg(d), Avg(a),
            Math.Round((k + a) / (double)Math.Max(1, d), 2), Avg(cs), dur == 0 ? 0 : Math.Round(cs / (dur / 60.0), 1),
            n == 0 ? 0 : (int)Math.Round(gold / (double)n), n == 0 ? 0 : (int)Math.Round(dmg / (double)n));
    }
}

/// Runs the stats backfill once at startup (in the background, so the API is up straight away).
public class StatsBackfill(PlayerStats stats, IOptions<LeagueOptions> options, ILogger<StatsBackfill> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        if (!options.Value.AutoTick) return;   // tests call Backfill directly
        try { while (!ct.IsCancellationRequested && await stats.Backfill(200, ct) > 0) { } }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { }
        catch (Exception e) { log.LogError(e, "Stats backfill failed"); }
    }
}
