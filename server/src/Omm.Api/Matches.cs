using Npgsql;
using NpgsqlTypes;

namespace Omm.Api;

// Public match shapes. Players carry only public card data (stats and mastery are on every player card already).
public record MatchPlayer(Guid Id, string Handle, string Role, int Ovr, Stats Stats, Mastery[] Mastery);
public record MatchSide(Guid? ClubId, string Name, MatchPlayer[] Players);
public record MatchSetup(Guid Id, string Mode, int Seed, string Status, MatchSide Home, MatchSide Away);
public record MatchSummary(Guid Id, string Mode, string Opponent, string Status, string? Result,
    int? Kills, int? OppKills, int? DurationS, DateTime CreatedAt);
public record NewMatch(string? Mode);
/// Players: optional stat line per home starter (team ignored, champion = sim id), recorded on their profiles.
public record MatchReport(int Winner, int HomeKills, int AwayKills, int HomeTowers, int AwayTowers, int DurationS, PlayerLine[]? Players = null);
public record MatchResult<T>(T? Value, string? Error = null, string? Message = null, int Status = 200);

public class Matches(NpgsqlDataSource db, Market market, DraftCatalog catalog)
{
    static readonly string[] CpuNames = ["Harbor Lynx", "Static Owls", "Iron Pines", "Velvet Ruin", "Crater Kings",
        "Paper Tigers", "Low Orbit", "Glass Cannons", "Salt Mile", "North Lantern"];

    static MatchResult<T> Fail<T>(int status, string error, string message) => new(default, error, message, status);

    /// Creates a match for the club's current starting five. 'cpu' builds the away side from five public players
    /// (one per role, near the club's average OVR, never the club's own). Roster rows are not changed.
    public async Task<MatchResult<MatchSetup>> Create(Guid clubId, string? mode)
    {
        mode ??= "cpu";
        if (mode == "pvp") return Fail<MatchSetup>(501, "pvp_not_ready", "Online matches aren't open yet. Play the CPU for now.");
        if (mode != "cpu") return Fail<MatchSetup>(400, "bad_mode", "Mode must be cpu.");

        await using var conn = await db.OpenConnectionAsync();
        var club = await market.LoadClub(conn, null, clubId);
        if (club is null) return Fail<MatchSetup>(404, "club_not_found", "Club not found.");
        var missing = Market.Roles.Where((r, i) => club.Lineup[i] is null).ToArray();
        if (missing.Length > 0)
            return Fail<MatchSetup>(409, "lineup_incomplete", $"You need a starter for every role. Missing: {string.Join(", ", missing)}.");

        var homeIds = club.Lineup.Select(g => g!.Value).ToArray();
        var avg = (int)Math.Round(club.Roster.Where(p => homeIds.Contains(p.Id)).Average(p => p.Ovr));
        var awayIds = new List<Guid>();
        foreach (var role in Market.Roles)
        {
            Guid? pick = null;
            foreach (var spread in new[] { 3, 8, 99 })
            {
                await using var cmd = new NpgsqlCommand(@"select id from players
                    where role = @r and not retired and club_id is distinct from @c and ovr between @lo and @hi
                    order by random() limit 1", conn);
                cmd.Parameters.AddWithValue("r", role);
                cmd.Parameters.AddWithValue("c", clubId);
                cmd.Parameters.AddWithValue("lo", (short)(avg - spread));
                cmd.Parameters.AddWithValue("hi", (short)(avg + spread));
                if (await cmd.ExecuteScalarAsync() is Guid g) { pick = g; break; }
            }
            if (pick is null) return Fail<MatchSetup>(503, "no_opponent", "Couldn't build a CPU opponent.");
            awayIds.Add(pick.Value);
        }

        var seed = Random.Shared.Next(1, int.MaxValue);
        var awayName = CpuNames[Random.Shared.Next(CpuNames.Length)] + " (CPU)";
        Guid id;
        await using (var cmd = new NpgsqlCommand(@"insert into matches (mode, seed, home_club_id, away_name, home_lineup, away_lineup)
            values ('cpu', @s, @c, @n, @h, @a) returning id", conn))
        {
            cmd.Parameters.AddWithValue("s", seed);
            cmd.Parameters.AddWithValue("c", clubId);
            cmd.Parameters.AddWithValue("n", awayName);
            cmd.Parameters.Add(new NpgsqlParameter("h", NpgsqlDbType.Array | NpgsqlDbType.Uuid) { Value = homeIds });
            cmd.Parameters.Add(new NpgsqlParameter("a", NpgsqlDbType.Array | NpgsqlDbType.Uuid) { Value = awayIds.ToArray() });
            id = (Guid)(await cmd.ExecuteScalarAsync())!;
        }
        return new((await Get(conn, id))!);
    }

    public async Task<MatchSetup?> Get(Guid id)
    {
        await using var conn = await db.OpenConnectionAsync();
        return await Get(conn, id);
    }

    async Task<MatchSetup?> Get(NpgsqlConnection conn, Guid id)
    {
        string mode, status, awayName, homeName; int seed; Guid homeClub; Guid? awayClub; Guid[] home, away;
        await using (var cmd = new NpgsqlCommand(@"select m.mode, m.seed, m.status, m.home_club_id, m.away_club_id, m.away_name,
                m.home_lineup, m.away_lineup, c.name
            from matches m join clubs c on c.id = m.home_club_id where m.id = @id", conn))
        {
            cmd.Parameters.AddWithValue("id", id);
            await using var r = await cmd.ExecuteReaderAsync();
            if (!await r.ReadAsync()) return null;
            mode = r.GetString(0); seed = r.GetInt32(1); status = r.GetString(2); homeClub = r.GetGuid(3);
            awayClub = r.IsDBNull(4) ? null : r.GetGuid(4); awayName = r.GetString(5);
            home = r.GetFieldValue<Guid[]>(6); away = r.GetFieldValue<Guid[]>(7); homeName = r.GetString(8);
        }
        return new MatchSetup(id, mode, seed, status,
            new MatchSide(homeClub, homeName, await Players(conn, home)),
            new MatchSide(awayClub, awayName, await Players(conn, away)));
    }

    /// Players in the given order (role order), with stats and mastery. No hidden values.
    internal static async Task<MatchPlayer[]> Players(NpgsqlConnection conn, Guid[] ids)
    {
        var byId = new Dictionary<Guid, MatchPlayer>();
        await using (var cmd = new NpgsqlCommand(@"select id, handle, role, ovr, mec, lan, tf, mac, con, com from players where id = any(@ids)", conn))
        {
            cmd.Parameters.AddWithValue("ids", ids);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync())
                byId[r.GetGuid(0)] = new MatchPlayer(r.GetGuid(0), r.GetString(1), r.GetString(2), r.GetInt16(3),
                    new Stats(r.GetInt16(4), r.GetInt16(5), r.GetInt16(6), r.GetInt16(7), r.GetInt16(8), r.GetInt16(9)), []);
        }
        var mastery = new Dictionary<Guid, List<Mastery>>();
        await using (var cmd = new NpgsqlCommand(@"select player_id, champion_id, mastery from player_mastery
            where player_id = any(@ids) order by mastery desc", conn))
        {
            cmd.Parameters.AddWithValue("ids", ids);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync())
            {
                var pid = r.GetGuid(0);
                if (!mastery.TryGetValue(pid, out var list)) mastery[pid] = list = [];
                list.Add(new(r.GetString(1), r.GetInt16(2)));
            }
        }
        return ids.Where(byId.ContainsKey)
            .Select(i => byId[i] with { Mastery = mastery.TryGetValue(i, out var m) ? m.ToArray() : [] }).ToArray();
    }

    /// Records the result of a CPU match, once. The client runs the deterministic sim from the match seed and reports it.
    /// That is acceptable for exhibitions vs CPU; PvP must re-run the sim on the server from the seed and both locked inputs.
    public async Task<MatchResult<MatchSummary>> Report(Guid clubId, Guid matchId, MatchReport rep)
    {
        if (rep.Winner is not (0 or 1) || rep.DurationS is < 1 or > 3600
            || new[] { rep.HomeKills, rep.AwayKills, rep.HomeTowers, rep.AwayTowers }.Any(v => v is < 0 or > 999))
            return Fail<MatchSummary>(400, "bad_result", "That result doesn't look valid.");
        await using var conn = await db.OpenConnectionAsync();
        Guid[]? homeLineup = null;
        await using (var cmd = new NpgsqlCommand("select home_lineup from matches where id = @id and home_club_id = @c", conn))
        {
            cmd.Parameters.AddWithValue("id", matchId);
            cmd.Parameters.AddWithValue("c", clubId);
            if (await cmd.ExecuteScalarAsync() is Guid[] h) homeLineup = h;
        }
        if (homeLineup is not null && rep.Players is not null && LinesProblem(rep, homeLineup) is { } why)
            return Fail<MatchSummary>(400, "bad_lines", why);
        await using var tx = await conn.BeginTransactionAsync();
        await using (var cmd = new NpgsqlCommand(@"update matches m set status = 'done', winner = @w, home_kills = @hk, away_kills = @ak,
                home_towers = @ht, away_towers = @at, duration_s = @d, finished_at = now()
            where id = @id and home_club_id = @c and mode = 'cpu' and status = 'pending'
            returning m.finished_at, m.away_name, (select name from clubs where id = m.home_club_id)", conn, tx))
        {
            cmd.Parameters.AddWithValue("id", matchId);
            cmd.Parameters.AddWithValue("c", clubId);
            cmd.Parameters.AddWithValue("w", (short)rep.Winner);
            cmd.Parameters.AddWithValue("hk", (short)rep.HomeKills);
            cmd.Parameters.AddWithValue("ak", (short)rep.AwayKills);
            cmd.Parameters.AddWithValue("ht", (short)rep.HomeTowers);
            cmd.Parameters.AddWithValue("at", (short)rep.AwayTowers);
            cmd.Parameters.AddWithValue("d", rep.DurationS);
            DateTime? finished = null; string awayName = "", homeName = "";
            await using (var r = await cmd.ExecuteReaderAsync())
                if (await r.ReadAsync()) { finished = r.GetDateTime(0); awayName = r.GetString(1); homeName = r.GetString(2); }
            if (finished is { } at && rep.Players is { Length: > 0 })
                await PlayerStats.Record(conn, tx, null, matchId, "friendly", await PlayerStats.CurrentSplit(conn, tx),
                    [new(clubId, homeName), new(null, awayName)], rep.Winner, rep.DurationS, at, rep.Players.Select(l => l with { Team = 0 }));
            await tx.CommitAsync();
            if (finished is null)
            {
                var exists = await Get(conn, matchId);
                return exists is null || exists.Home.ClubId != clubId
                    ? Fail<MatchSummary>(404, "match_not_found", "Match not found.")
                    : Fail<MatchSummary>(409, "already_reported", "This match already has a result.");
            }
        }
        return new((await History(conn, clubId, 1, matchId)).Single());
    }

    /// Why a reported set of player lines can't be recorded, or null if it can: one line per home starter, real
    /// champions (no repeats), numbers a match can produce, and no more kills than the team got.
    string? LinesProblem(MatchReport rep, Guid[] homeLineup)
    {
        var ls = rep.Players!;
        if (ls.Length != homeLineup.Length || ls.Any(l => l is null) || !ls.Select(l => l.PlayerId).ToHashSet().SetEquals(homeLineup))
            return "Send one line for each of your five starters.";
        if (ls.Any(l => l.Champion is null || !catalog.Champions.ContainsKey(l.Champion)) || ls.Select(l => l.Champion).Distinct().Count() != ls.Length)
            return "Unknown or repeated champion.";
        if (ls.Any(l => l.Kills is < 0 or > 99 || l.Deaths is < 0 or > 99 || l.Assists is < 0 or > 99 || l.Cs is < 0 or > 2000
                || l.Gold is < 0 or > 200_000 || l.Damage is < 0 or > 5_000_000 || l.Healed is < 0 or > 5_000_000 || l.Level is < 1 or > 30
                || l.Items is { Length: > 6 } || (l.Items ?? []).Any(i => i is null || !catalog.Items.Contains(i))))
            return "A stat line doesn't look valid.";
        if (ls.Sum(l => l.Kills) > rep.HomeKills) return "More kills in the lines than the team got.";
        return null;
    }

    public async Task<MatchSummary[]> History(Guid clubId, int limit)
    {
        await using var conn = await db.OpenConnectionAsync();
        return await History(conn, clubId, Math.Clamp(limit, 1, 50), null);
    }

    /// Finished matches only, newest first, from the club's point of view.
    static async Task<MatchSummary[]> History(NpgsqlConnection conn, Guid clubId, int limit, Guid? only)
    {
        await using var cmd = new NpgsqlCommand(@"select m.id, m.mode, m.status, m.home_club_id = @c as is_home,
                case when m.home_club_id = @c then coalesce(ac.name, m.away_name) else hc.name end,
                m.winner, m.home_kills, m.away_kills, m.duration_s, m.created_at
            from matches m join clubs hc on hc.id = m.home_club_id left join clubs ac on ac.id = m.away_club_id
            where (m.home_club_id = @c or m.away_club_id = @c) and m.status = 'done' and (@only::uuid is null or m.id = @only)
            order by m.created_at desc limit @n", conn);
        cmd.Parameters.AddWithValue("c", clubId);
        cmd.Parameters.Add(new NpgsqlParameter("only", NpgsqlDbType.Uuid) { Value = (object?)only ?? DBNull.Value });
        cmd.Parameters.AddWithValue("n", limit);
        var list = new List<MatchSummary>();
        await using var r = await cmd.ExecuteReaderAsync();
        while (await r.ReadAsync())
        {
            var home = r.GetBoolean(3);
            int? hk = r.IsDBNull(6) ? null : r.GetInt16(6), ak = r.IsDBNull(7) ? null : r.GetInt16(7);
            string? result = r.IsDBNull(5) ? null : (r.GetInt16(5) == 0) == home ? "W" : "L";
            list.Add(new(r.GetGuid(0), r.GetString(1), r.GetString(4), r.GetString(2), result,
                home ? hk : ak, home ? ak : hk, r.IsDBNull(8) ? null : r.GetInt32(8), r.GetDateTime(9)));
        }
        return list.ToArray();
    }
}
