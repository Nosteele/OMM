using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Options;
using Npgsql;
using NpgsqlTypes;

namespace Omm.Api;

// ---------- Public shapes ----------

public record SplitInfo(int Id, int Season, int Week, string State, DateTimeOffset StartsAt, DateTimeOffset EndsAt);
public record SeatInfo(int Seat, int Pot, Guid? ClubId, string Name, bool Cpu);
public record TableRow(int Place, int Seat, Guid? ClubId, string Name, bool Cpu, int Wins, int Losses, int Points, int KillDiff, string Zone);
public record FixtureSide(int Seat, Guid? ClubId, string Name, bool Cpu);
public record FixtureInfo(Guid Id, Guid LeagueId, string Stage, int Round, int Game, DateTimeOffset KickoffAt, string Status,
    FixtureSide Home, FixtureSide Away, int? Winner, int? HomeKills, int? AwayKills, int? HomeTowers, int? AwayTowers, int? DurationS);
public record FixtureDetail(FixtureInfo Fixture, JsonNode? Input);
public record LeagueView(Guid Id, string Name, int Tier, string TierName, SplitInfo Split, SeatInfo[] Seats, TableRow[] Table,
    FixtureInfo[] Fixtures, bool Starter, PlayoffBracket? Playoffs);
/// One side of a playoff series: its seed (regular-season place 1-4) and games won in the series so far.
public record PlayoffSide(int Seat, int Seed, Guid? ClubId, string Name, bool Cpu, int Wins);
/// A playoff series. Stage semi (round 1 = 1st v 4th, round 2 = 2nd v 3rd), final, third. Status: tbd (sides not known yet),
/// scheduled, live (a game played, not decided), done. Games = the series' fixture ids in order, games not needed left out.
public record PlayoffSeries(string Stage, int Round, string Name, int BestOf, DateTimeOffset KickoffAt, string Status,
    PlayoffSide? Home, PlayoffSide? Away, int? WinnerSeat, Guid[] Games);
public record PlayoffPlace(int Place, int Seat, Guid? ClubId, string Name, bool Cpu);
/// A league's playoffs. State: projected (regular season still running: the bracket if the table ended now), semis, finals, done.
/// Champion once the final is won; Places (1st-8th: playoff results, then 5th-8th of the table) once everything is decided.
public record PlayoffBracket(string State, PlayoffSeries[] Series, PlayoffSide? Champion, PlayoffPlace[]? Places);
public record ClubLeague(SplitInfo? Split, bool InLeague, string? Message, int Tier, string TierName, LeagueView? League,
    bool Revealed, FixtureInfo? Next, DateTimeOffset? LocksAt, int Balance, GamePlan GamePlan, DraftPlan? DraftPlan,
    bool Starter, DateTimeOffset? NextDrawAt);
public record LadderTier(int Tier, string Name, int Leagues, int Clubs, int CpuSeats);
public record LadderInfo(SplitInfo? Split, DateTimeOffset Now, LadderTier[] Tiers);
/// Playoff: champion, runner-up, third, fourth (lost the third-place game), or null (missed the playoffs, or a Starter League).
/// LeagueId opens the whole league, bracket included, with GET /api/leagues/{id}.
public record SplitResult(int Season, int Week, int Tier, string TierName, int Place, int Wins, int Losses, string Move, int Coins, bool Starter,
    Guid LeagueId, string? Playoff);
public record LedgerEntry(int Amount, string Reason, DateTimeOffset At);
/// Titles: playoff championships won on the ladder (Starter Leagues don't count).
public record ClubHistory(SplitResult[] Splits, LedgerEntry[] Ledger, int Titles);

/// The league ladder: the weekly draw, kickoffs simmed on the server, playoffs, Sunday-night rollover with
/// promotion, relegation and money, and the Season break (aging, contracts, retirements).
/// Every step is idempotent and runs under a Postgres advisory lock, so restarts and extra instances are safe.
public class LeagueService(NpgsqlDataSource db, SimRunner sim, Market market, LeagueClock clock, DraftCatalog draftCatalog,
    IOptions<LeagueOptions> options, ILogger<LeagueService> log)
{
    const long LockKey = 0x0_4D4D_4C47;   // "OMLG"
    static readonly string[] Roles = Market.Roles;
    static readonly string[] CpuNames = ["Harbor Lynx", "Static Owls", "Iron Pines", "Velvet Ruin", "Crater Kings", "Paper Tigers",
        "Low Orbit", "Glass Cannons", "Salt Mile", "North Lantern", "Quiet Forge", "Copper Gulls", "Ember Row", "Tidewater",
        "Night Ferry", "Ash Meadow", "Brass Hollow", "Cold Harbor", "Drift Wolves", "Hollow Pines", "Lucky Static", "Red Quarry"];

    LeagueOptions O => options.Value;
    TimeZoneInfo Tz => Ladder.Zone(O.TimeZone);
    public DateTimeOffset Now => clock.Now;

    // =====================================================================================================
    // The clock
    // =====================================================================================================

    /// Runs every step that is due at the league's "now", repeating until nothing is left to do.
    /// Returns false if another instance holds the lock.
    public async Task<bool> Tick(CancellationToken ct = default)
    {
        await using var lockConn = await db.OpenConnectionAsync(ct);
        await using (var cmd = new NpgsqlCommand("select pg_try_advisory_lock(@k)", lockConn))
        {
            cmd.Parameters.AddWithValue("k", LockKey);
            if (!(bool)(await cmd.ExecuteScalarAsync(ct))!) return false;
        }
        try
        {
            for (var i = 0; i < 500 && await Step(Now, ct); i++) { }
        }
        finally
        {
            await using var cmd = new NpgsqlCommand("select pg_advisory_unlock(@k)", lockConn);
            cmd.Parameters.AddWithValue("k", LockKey);
            await cmd.ExecuteScalarAsync(CancellationToken.None);
        }
        return true;
    }

    async Task<bool> Step(DateTimeOffset now, CancellationToken ct)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        var split = await LatestSplit(conn);
        if (split is null || split.State == "closed")
        {
            await NewSplit(conn, split, now);
            return true;
        }
        if (now < split.StartsAt) return false;   // drawn and sealed; nothing kicks off before Monday

        if (await SimDue(conn, split, now, ct)) return true;

        if (split.State == "regular" && await Count(conn, "select count(*) from fixtures f join leagues l on l.id = f.league_id where l.split_id = @s and not l.starter and f.stage = 'regular' and f.status = 'scheduled'", split.Id) == 0)
        {
            await SeedPlayoffs(conn, split);
            return true;
        }
        if (split.State == "playoffs" && await CreateFinals(conn, split)) return true;

        if (now >= split.EndsAt)
        {
            await Rollover(conn, split, now);
            return true;
        }
        return false;
    }

    // =====================================================================================================
    // Splits and the draw
    // =====================================================================================================

    async Task NewSplit(NpgsqlConnection conn, SplitInfo? prev, DateTimeOffset now)
    {
        var thisWeek = Ladder.WeekStart(now, Tz);
        var startsAt = prev is null ? thisWeek : Ladder.WeekStart(prev.StartsAt.AddDays(7.5), Tz);
        int seasonNo, week;
        if (prev is null) { seasonNo = 1; week = 1; }
        else if (prev.Week >= Ladder.SplitsPerSeason) { seasonNo = prev.Season + 1; week = 1; }
        else { seasonNo = prev.Season; week = prev.Week + 1; }
        if (startsAt < thisWeek)
        {
            // The server was off for whole weeks: skip ahead instead of replaying them. The Season moves on with the calendar.
            var skipped = (int)Math.Round((thisWeek - startsAt).TotalDays / 7);
            startsAt = thisWeek;
            var idx = (week - 1) + skipped;
            seasonNo += idx / Ladder.SplitsPerSeason; week = idx % Ladder.SplitsPerSeason + 1;
        }

        await using var tx = await conn.BeginTransactionAsync();
        int seasonId;
        await using (var cmd = new NpgsqlCommand(@"insert into seasons (number, starts_at) values (@n, @at)
            on conflict (number) do update set number = excluded.number returning id", conn, tx))
        {
            cmd.Parameters.AddWithValue("n", seasonNo);
            cmd.Parameters.AddWithValue("at", startsAt);
            seasonId = (int)(await cmd.ExecuteScalarAsync())!;
        }
        int splitId;
        await using (var cmd = new NpgsqlCommand(@"insert into splits (season_id, week, starts_at, ends_at) values (@s, @w, @a, @e) returning id", conn, tx))
        {
            cmd.Parameters.AddWithValue("s", seasonId);
            cmd.Parameters.AddWithValue("w", (short)week);
            cmd.Parameters.AddWithValue("a", startsAt);
            cmd.Parameters.AddWithValue("e", Ladder.At(startsAt, Ladder.Rollover, Tz));
            splitId = (int)(await cmd.ExecuteScalarAsync())!;
        }
        await Draw(conn, tx, splitId, startsAt);
        await tx.CommitAsync();
        log.LogInformation("Drew Season {Season} week {Week} (split {Split})", seasonNo, week, splitId);
    }

    record DrawClub(Guid Id, int Tier, int Place, double Strength);

    /// Places every active club on the pyramid, top down by (tier, last place, strength), then draws each tier's leagues
    /// from pots and writes the 7 regular rounds. CPU house clubs fill the empty seats.
    async Task Draw(NpgsqlConnection conn, NpgsqlTransaction tx, int splitId, DateTimeOffset weekStart)
    {
        var clubs = new List<DrawClub>();
        await using (var cmd = new NpgsqlCommand(@"
            select c.id, coalesce(l.tier, 6), coalesce(l.last_place, 9),
                   coalesce((select sum(m) from (select max(p.ovr) m from players p where p.club_id = c.id group by p.role) x), 0)
                   + 40 * (5 - (select count(distinct p.role) from players p where p.club_id = c.id))
            from clubs c left join club_ladder l on l.club_id = c.id
            where coalesce(l.active, true)", conn, tx))
        {
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync())
                clubs.Add(new(r.GetGuid(0), r.GetInt16(1), r.GetInt16(2), Convert.ToDouble(r.GetValue(3)) / 5));
        }
        if (clubs.Count == 0) return;   // nobody to place: an empty Split, nothing to sim
        var ranked = clubs.OrderBy(c => c.Tier).ThenBy(c => c.Place).ThenByDescending(c => c.Strength).ThenBy(c => c.Id).ToList();
        var pyramid = Ladder.Pyramid(ranked.Count);
        var rng = new Random(splitId * 7919 + 17);
        var rounds = Ladder.RoundRobin();
        var used = 0;
        for (var tier = 0; tier < pyramid.Length; tier++)
        {
            var leagues = pyramid[tier];
            var isLast = tier == pyramid.Length - 1;
            var take = isLast ? ranked.Count - used : Math.Min(leagues * Ladder.Seats, ranked.Count - used);
            var inTier = ranked.Skip(used).Take(take).ToList();
            used += take;
            var cpuTarget = inTier.Count > 0 ? (int)Math.Round(inTier.Average(c => c.Strength)) : 55;
            var draw = Ladder.PotDraw(inTier, leagues, rng);
            for (var j = 0; j < leagues; j++)
            {
                Guid leagueId;
                await using (var cmd = new NpgsqlCommand("insert into leagues (split_id, tier, number) values (@s, @t, @n) returning id", conn, tx))
                {
                    cmd.Parameters.AddWithValue("s", splitId);
                    cmd.Parameters.AddWithValue("t", (short)tier);
                    cmd.Parameters.AddWithValue("n", j + 1);
                    leagueId = (Guid)(await cmd.ExecuteScalarAsync())!;
                }
                var names = CpuNames.OrderBy(_ => rng.Next()).ToList();
                for (var seat = 0; seat < Ladder.Seats; seat++)
                {
                    var (club, pot) = draw[j][seat];
                    Guid[]? cpuLineup = null; string? cpuName = null;
                    if (club is null)
                    {
                        cpuName = names[seat] + " CPU";
                        cpuLineup = await CpuFive(conn, tx, cpuTarget, null);
                    }
                    await using var cmd = new NpgsqlCommand(@"insert into league_seats (league_id, split_id, seat, pot, club_id, cpu_name, cpu_lineup)
                        values (@l, @s, @seat, @pot, @c, @n, @cl)", conn, tx);
                    cmd.Parameters.AddWithValue("l", leagueId);
                    cmd.Parameters.AddWithValue("s", splitId);
                    cmd.Parameters.AddWithValue("seat", (short)seat);
                    cmd.Parameters.AddWithValue("pot", (short)pot);
                    cmd.Parameters.Add(new NpgsqlParameter("c", NpgsqlDbType.Uuid) { Value = (object?)club?.Id ?? DBNull.Value });
                    cmd.Parameters.Add(new NpgsqlParameter("n", NpgsqlDbType.Text) { Value = (object?)cpuName ?? DBNull.Value });
                    cmd.Parameters.Add(new NpgsqlParameter("cl", NpgsqlDbType.Array | NpgsqlDbType.Uuid) { Value = (object?)cpuLineup ?? DBNull.Value });
                    await cmd.ExecuteNonQueryAsync();
                }
                for (var r = 0; r < rounds.Length; r++)
                    for (var m = 0; m < rounds[r].Length; m++)   // regular games are numbered 1-4 within their round
                        await InsertFixture(conn, tx, leagueId, "regular", r + 1, m + 1, Ladder.RoundKickoff(weekStart, r + 1, Tz),
                            rounds[r][m].Home, rounds[r][m].Away);
            }
            foreach (var c in inTier)
            {
                await using var cmd = new NpgsqlCommand(@"insert into club_ladder (club_id, tier) values (@c, @t)
                    on conflict (club_id) do update set tier = excluded.tier, updated_at = now()", conn, tx);
                cmd.Parameters.AddWithValue("c", c.Id);
                cmd.Parameters.AddWithValue("t", (short)tier);
                await cmd.ExecuteNonQueryAsync();
            }
        }
    }

    static async Task InsertFixture(NpgsqlConnection conn, NpgsqlTransaction? tx, Guid league, string stage, int round, int game,
        DateTimeOffset kickoff, int home, int away)
    {
        await using var cmd = new NpgsqlCommand(@"insert into fixtures (league_id, stage, round, game, kickoff_at, home_seat, away_seat)
            values (@l, @st, @r, @g, @k, @h, @a) on conflict do nothing", conn, tx);
        cmd.Parameters.AddWithValue("l", league);
        cmd.Parameters.AddWithValue("st", stage);
        cmd.Parameters.AddWithValue("r", (short)round);
        cmd.Parameters.AddWithValue("g", (short)game);
        cmd.Parameters.AddWithValue("k", kickoff);
        cmd.Parameters.AddWithValue("h", (short)home);
        cmd.Parameters.AddWithValue("a", (short)away);
        await cmd.ExecuteNonQueryAsync();
    }

    /// Five public players, one per role, near the target OVR (the same way CPU exhibition opponents are built).
    /// They are never signed. `skipRoles` limits it to the roles still needed (trialists).
    static async Task<Guid[]> CpuFive(NpgsqlConnection conn, NpgsqlTransaction? tx, int target, string[]? onlyRoles)
    {
        var ids = new List<Guid>();
        foreach (var role in onlyRoles ?? Roles)
        {
            foreach (var spread in new[] { 3, 8, 99 })
            {
                await using var cmd = new NpgsqlCommand(@"select id from players
                    where role = @r and not retired and ovr between @lo and @hi order by random() limit 1", conn, tx);
                cmd.Parameters.AddWithValue("r", role);
                cmd.Parameters.AddWithValue("lo", (short)Math.Max(1, target - spread));
                cmd.Parameters.AddWithValue("hi", (short)Math.Min(99, target + spread));
                if (await cmd.ExecuteScalarAsync() is Guid g) { ids.Add(g); break; }
            }
        }
        return ids.ToArray();
    }

    // =====================================================================================================
    // Kickoffs
    // =====================================================================================================

    record Due(Guid Id, Guid League, string Stage, int Round, int Game, int Home, int Away);

    /// Sims every fixture whose kickoff has passed. Series games run in order and stop once a side has won.
    async Task<bool> SimDue(NpgsqlConnection conn, SplitInfo split, DateTimeOffset now, CancellationToken ct)
    {
        var due = new List<Due>();
        await using (var cmd = new NpgsqlCommand(@"select f.id, f.league_id, f.stage, f.round, f.game, f.home_seat, f.away_seat
            from fixtures f join leagues l on l.id = f.league_id
            where l.split_id = @s and f.status = 'scheduled' and f.kickoff_at <= @now
            order by f.kickoff_at, f.league_id, f.stage, f.round, f.game", conn))
        {
            cmd.Parameters.AddWithValue("s", split.Id);
            cmd.Parameters.AddWithValue("now", now);
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
                due.Add(new(r.GetGuid(0), r.GetGuid(1), r.GetString(2), r.GetInt16(3), r.GetInt16(4), r.GetInt16(5), r.GetInt16(6)));
        }
        if (due.Count == 0) return false;
        // One task per series (or per regular game); the sim pool caps how many run at once.
        var groups = due.GroupBy(d => d.Stage == "regular" ? (object)d.Id : (d.League, d.Stage, d.Round));
        await Task.WhenAll(groups.Select(g => SimSeries(split, g.OrderBy(d => d.Game).ToList(), ct)));
        return true;
    }

    async Task SimSeries(SplitInfo split, List<Due> games, CancellationToken ct)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        foreach (var g in games)
        {
            if (g.Stage != "regular" && await SeriesWinner(conn, g.League, g.Stage, g.Round) is not null)
            {
                await using var skip = new NpgsqlCommand("update fixtures set status = 'skipped' where id = @id and status = 'scheduled'", conn);
                skip.Parameters.AddWithValue("id", g.Id);
                await skip.ExecuteNonQueryAsync(ct);
                continue;
            }
            await SimOne(conn, split, g, ct);
        }
    }

    record Side(Guid? ClubId, string Name, SimTeam Team);

    async Task<Side> LoadSide(NpgsqlConnection conn, Guid league, int seat)
    {
        Guid? clubId; string? cpuName; Guid[]? cpuLineup;
        await using (var cmd = new NpgsqlCommand("select club_id, cpu_name, cpu_lineup from league_seats where league_id = @l and seat = @s", conn))
        {
            cmd.Parameters.AddWithValue("l", league);
            cmd.Parameters.AddWithValue("s", (short)seat);
            await using var r = await cmd.ExecuteReaderAsync();
            await r.ReadAsync();
            clubId = r.IsDBNull(0) ? null : r.GetGuid(0);
            cpuName = r.IsDBNull(1) ? null : r.GetString(1);
            cpuLineup = r.IsDBNull(2) ? null : r.GetFieldValue<Guid[]>(2);
        }
        if (clubId is { } cid && await market.LoadClub(conn, null, cid) is { } club)
        {
            // Autopilot: the saved five (best OVR fills any gap). A role with nobody gets a trialist 10 below the team average.
            var ids = club.Lineup.Where(x => x is not null).Select(x => x!.Value).ToList();
            var starters = club.Roster.Where(p => ids.Contains(p.Id)).ToList();
            var missing = Roles.Where((_, i) => club.Lineup[i] is null).ToArray();
            if (missing.Length > 0)
            {
                var avg = starters.Count > 0 ? (int)Math.Round(starters.Average(p => p.Ovr)) : 55;
                ids.AddRange(await CpuFive(conn, null, avg - 10, missing));
            }
            var players = await Matches.Players(conn, ids.ToArray());
            var plan = await Plan(conn, cid);
            var draft = await Draft(conn, cid);
            return new(cid, club.Name, new SimTeam(club.Name, Ordered(players), plan, draft is { IsEmpty: false } ? draft : null));
        }
        var cpuPlayers = await Matches.Players(conn, cpuLineup ?? []);
        var name = cpuName ?? "CPU";
        var cpuPlan = new GamePlan(GamePlan.Aggrs[Math.Abs(name.GetHashCode()) % 3], GamePlan.Focuses[Math.Abs(name.Length) % 3]);
        return new(null, name, new SimTeam(name, Ordered(cpuPlayers), cpuPlan));
    }

    static MatchPlayer[] Ordered(MatchPlayer[] ps) => ps.OrderBy(p => Array.IndexOf(Roles, p.Role)).ToArray();

    async Task SimOne(NpgsqlConnection conn, SplitInfo split, Due g, CancellationToken ct)
    {
        var home = await LoadSide(conn, g.League, g.Home);
        var away = await LoadSide(conn, g.League, g.Away);
        var seed = Random.Shared.Next(1, int.MaxValue);
        var o = await sim.Run(seed, home.Team, away.Team, ct);

        await using var tx = await conn.BeginTransactionAsync(ct);
        await using (var cmd = new NpgsqlCommand(@"update fixtures set status = 'done', winner = @w, home_kills = @hk, away_kills = @ak,
                home_towers = @ht, away_towers = @at, duration_s = @d, home_club_id = @hc, away_club_id = @ac, home_name = @hn, away_name = @an,
                input = @in, played_at = now(), stats_done = true
            where id = @id and status = 'scheduled' returning played_at", conn, tx))
        {
            cmd.Parameters.AddWithValue("id", g.Id);
            cmd.Parameters.AddWithValue("w", (short)o.Winner);
            cmd.Parameters.AddWithValue("hk", (short)o.HomeKills);
            cmd.Parameters.AddWithValue("ak", (short)o.AwayKills);
            cmd.Parameters.AddWithValue("ht", (short)o.HomeTowers);
            cmd.Parameters.AddWithValue("at", (short)o.AwayTowers);
            cmd.Parameters.AddWithValue("d", o.DurationS);
            cmd.Parameters.Add(new NpgsqlParameter("hc", NpgsqlDbType.Uuid) { Value = (object?)home.ClubId ?? DBNull.Value });
            cmd.Parameters.Add(new NpgsqlParameter("ac", NpgsqlDbType.Uuid) { Value = (object?)away.ClubId ?? DBNull.Value });
            cmd.Parameters.AddWithValue("hn", home.Name);
            cmd.Parameters.AddWithValue("an", away.Name);
            cmd.Parameters.Add(new NpgsqlParameter("in", NpgsqlDbType.Jsonb) { Value = o.Input.ToJsonString() });
            if (await cmd.ExecuteScalarAsync(ct) is not DateTime playedAt) { await tx.RollbackAsync(ct); return; }
            // Player profiles: every player's line from this game, both sides (CPU seats too).
            await PlayerStats.Record(conn, tx, g.Id, null, g.Stage == "regular" ? "league" : "playoff", split.Id,
                [new(home.ClubId, home.Name), new(away.ClubId, away.Name)], o.Winner, o.DurationS, playedAt, o.Lines);
        }
        var winner = o.Winner == 0 ? home : away;
        if (winner.ClubId is { } wid)
        {
            var tier = await TierOfLeague(conn, tx, g.League);
            await Credit(conn, tx, wid, split.Id, Ladder.WinCoins[tier], g.Stage == "regular" ? $"Win, round {g.Round}" : $"Playoff win ({g.Stage})");
        }
        await tx.CommitAsync(ct);
    }

    static async Task<int> TierOfLeague(NpgsqlConnection conn, NpgsqlTransaction? tx, Guid league)
    {
        await using var cmd = new NpgsqlCommand("select tier from leagues where id = @l", conn, tx);
        cmd.Parameters.AddWithValue("l", league);
        return Convert.ToInt32(await cmd.ExecuteScalarAsync());
    }

    static async Task Credit(NpgsqlConnection conn, NpgsqlTransaction tx, Guid club, int? split, int amount, string reason)
    {
        if (amount == 0) return;
        await using var cmd = new NpgsqlCommand(@"insert into club_ledger (club_id, split_id, amount, reason) values (@c, @s, @a, @r);
            update clubs set balance = balance + @a where id = @c;", conn, tx);
        cmd.Parameters.AddWithValue("c", club);
        cmd.Parameters.Add(new NpgsqlParameter("s", NpgsqlDbType.Integer) { Value = (object?)split ?? DBNull.Value });
        cmd.Parameters.AddWithValue("a", amount);
        cmd.Parameters.AddWithValue("r", reason);
        await cmd.ExecuteNonQueryAsync();
    }

    // =====================================================================================================
    // Playoffs
    // =====================================================================================================

    static async Task<List<Ladder.Game>> RegularGames(NpgsqlConnection conn, NpgsqlTransaction? tx, Guid league)
    {
        var list = new List<Ladder.Game>();
        await using var cmd = new NpgsqlCommand(@"select home_seat, away_seat, winner, home_kills, away_kills, duration_s from fixtures
            where league_id = @l and stage = 'regular' and status = 'done'", conn, tx);
        cmd.Parameters.AddWithValue("l", league);
        await using var r = await cmd.ExecuteReaderAsync();
        while (await r.ReadAsync())
            list.Add(new(r.GetInt16(0), r.GetInt16(1), r.GetInt16(2), r.GetInt16(3), r.GetInt16(4), r.GetInt32(5)));
        return list;
    }

    /// The Split's leagues. `ladderOnly` leaves out Starter Leagues (no playoffs, no promotion or relegation).
    static async Task<List<Guid>> LeaguesOf(NpgsqlConnection conn, NpgsqlTransaction? tx, int split, bool ladderOnly = false)
    {
        var ids = new List<Guid>();
        await using var cmd = new NpgsqlCommand($"select id from leagues where split_id = @s {(ladderOnly ? "and not starter" : "")} order by tier, number", conn, tx);
        cmd.Parameters.AddWithValue("s", split);
        await using var r = await cmd.ExecuteReaderAsync();
        while (await r.ReadAsync()) ids.Add(r.GetGuid(0));
        return ids;
    }

    async Task SeedPlayoffs(NpgsqlConnection conn, SplitInfo split)
    {
        await using var tx = await conn.BeginTransactionAsync();
        var kickoff = Ladder.At(split.StartsAt, Ladder.Semis, Tz);
        foreach (var league in await LeaguesOf(conn, tx, split.Id, ladderOnly: true))
        {
            var t = Ladder.Standings(await RegularGames(conn, tx, league));
            for (var g = 1; g <= Ladder.Games("semi"); g++)
            {
                await InsertFixture(conn, tx, league, "semi", 1, g, kickoff, t[0].Seat, t[3].Seat);
                await InsertFixture(conn, tx, league, "semi", 2, g, kickoff, t[1].Seat, t[2].Seat);
            }
        }
        await using (var cmd = new NpgsqlCommand("update splits set state = 'playoffs' where id = @s", conn, tx))
        {
            cmd.Parameters.AddWithValue("s", split.Id);
            await cmd.ExecuteNonQueryAsync();
        }
        await tx.CommitAsync();
    }

    /// (winner seat, loser seat) once a series is decided, else null.
    static async Task<(int Winner, int Loser)?> SeriesWinner(NpgsqlConnection conn, Guid league, string stage, int round)
    {
        var need = Ladder.Games(stage) / 2 + 1;
        await using var cmd = new NpgsqlCommand(@"select home_seat, away_seat, winner from fixtures
            where league_id = @l and stage = @st and round = @r and status = 'done'", conn);
        cmd.Parameters.AddWithValue("l", league);
        cmd.Parameters.AddWithValue("st", stage);
        cmd.Parameters.AddWithValue("r", (short)round);
        var wins = new Dictionary<int, int>(); int a = -1, b = -1;
        await using var r = await cmd.ExecuteReaderAsync();
        while (await r.ReadAsync())
        {
            int h = r.GetInt16(0), w = r.GetInt16(1), x = r.GetInt16(2);
            a = h; b = w;
            var seat = x == 0 ? h : w;
            wins[seat] = wins.GetValueOrDefault(seat) + 1;
        }
        foreach (var (seat, n) in wins)
            if (n >= need) return (seat, seat == a ? b : a);
        return null;
    }

    async Task<bool> CreateFinals(NpgsqlConnection conn, SplitInfo split)
    {
        var any = false;
        var kickoff = Ladder.At(split.StartsAt, Ladder.Finals, Tz);
        foreach (var league in await LeaguesOf(conn, null, split.Id, ladderOnly: true))
        {
            if (await Count(conn, "select count(*) from fixtures where league_id = @s and stage = 'final'", league) > 0) continue;
            var s1 = await SeriesWinner(conn, league, "semi", 1);
            var s2 = await SeriesWinner(conn, league, "semi", 2);
            if (s1 is null || s2 is null) continue;
            for (var g = 1; g <= Ladder.Games("final"); g++)
                await InsertFixture(conn, null, league, "final", 1, g, kickoff, s1.Value.Winner, s2.Value.Winner);
            await InsertFixture(conn, null, league, "third", 1, 1, kickoff, s1.Value.Loser, s2.Value.Loser);
            any = true;
        }
        return any;
    }

    // =====================================================================================================
    // Rollover: payouts, promotion and relegation, wages, dormancy, Season break, next draw
    // =====================================================================================================

    record Seat(int No, Guid? Club);

    async Task Rollover(NpgsqlConnection conn, SplitInfo split, DateTimeOffset now)
    {
        await using var tx = await conn.BeginTransactionAsync();
        var seasonEnd = split.Week >= Ladder.SplitsPerSeason;
        int bottomTier;
        await using (var cmd = new NpgsqlCommand("select coalesce(max(tier), 0) from leagues where split_id = @s and not starter", conn, tx))
        {
            cmd.Parameters.AddWithValue("s", split.Id);
            bottomTier = Convert.ToInt32(await cmd.ExecuteScalarAsync());
        }

        foreach (var league in await LeaguesOf(conn, tx, split.Id))
        {
            if (await IsStarter(conn, tx, league)) { await StarterRollover(conn, tx, split, league); continue; }
            var tier = await TierOfLeague(conn, tx, league);
            var seats = new Dictionary<int, Seat>();
            await using (var cmd = new NpgsqlCommand("select seat, club_id from league_seats where league_id = @l", conn, tx))
            {
                cmd.Parameters.AddWithValue("l", league);
                await using var r = await cmd.ExecuteReaderAsync();
                while (await r.ReadAsync()) seats[r.GetInt16(0)] = new(r.GetInt16(0), r.IsDBNull(1) ? null : r.GetGuid(1));
            }
            var regular = Ladder.Standings(await RegularGames(conn, tx, league));
            var places = await FinalOrder(conn, league, regular);   // seats, 1st..8th

            var humans = places.Where(s => seats[s].Club is not null).ToList();
            var shield = new HashSet<int>();
            await using (var cmd = new NpgsqlCommand(@"select s.seat from league_seats s join club_ladder l on l.club_id = s.club_id
                where s.league_id = @l and l.shield", conn, tx))
            {
                cmd.Parameters.AddWithValue("l", league);
                await using var r = await cmd.ExecuteReaderAsync();
                while (await r.ReadAsync()) shield.Add(r.GetInt16(0));
            }

            // Up: the playoff champion (the best-placed human if a CPU club won). At the Season break the two tiers under
            // the soft-reset tiers (Premier and Elite) send both finalists up.
            var ups = new HashSet<int>();
            if (tier > 0)
            {
                var n = seasonEnd && tier is 1 or 2 ? 2 : 1;
                foreach (var s in humans.Take(n)) ups.Add(s);
            }
            // Down: humans finishing in the bottom zone of the regular season (7th-8th, or 5th-8th for Apex and Premier
            // at the Season break). A shielded (just promoted) club is skipped and the next human above takes its place.
            var downs = new HashSet<int>();
            if (tier < bottomTier)
            {
                var zone = seasonEnd && tier <= 1 ? 4 : 2;
                var need = regular.Skip(Ladder.Seats - zone).Count(r => seats[r.Seat].Club is not null);
                foreach (var row in regular.Reverse())
                {
                    if (need == 0) break;
                    if (seats[row.Seat].Club is null || shield.Contains(row.Seat) || ups.Contains(row.Seat)) continue;
                    downs.Add(row.Seat); need--;
                }
            }

            for (var i = 0; i < places.Length; i++)
            {
                var seatNo = places[i];
                if (seats[seatNo].Club is not { } club) continue;
                var place = i + 1;
                var row = regular.First(r => r.Seat == seatNo);
                var move = ups.Contains(seatNo) ? "up" : downs.Contains(seatNo) ? "down" : "stay";
                var newTier = move == "up" ? tier - 1 : move == "down" ? Math.Min(Ladder.Bottom, tier + 1) : tier;
                var coins = 0;
                async Task Pay(int amount, string reason) { await Credit(conn, tx, club, split.Id, amount, reason); coins += amount; }
                await Pay(Ladder.Payout(tier, place), $"Split payout, {Ordinal(place)} in {Ladder.TierName(tier)}");
                await Pay(Ladder.TierIncome[tier], $"{Ladder.TierName(tier)} tier income");
                if (move == "up") await Pay(Ladder.ChampionPayout[newTier] / 4, $"Promotion bonus to {Ladder.TierName(newTier)}");
                if (move == "down") await Pay(Ladder.TierIncome[tier] / 2, "Relegation parachute");
                int payroll;
                await using (var cmd = new NpgsqlCommand("select coalesce(sum(wage), 0) from players where club_id = @c", conn, tx))
                {
                    cmd.Parameters.AddWithValue("c", club);
                    payroll = Convert.ToInt32(await cmd.ExecuteScalarAsync());
                }
                await Pay(-(payroll / Ladder.SplitsPerSeason), "Wages");

                await using (var cmd = new NpgsqlCommand(@"
                    insert into club_ladder (club_id, tier, shield, last_place) values (@c, @t, @sh, @p)
                    on conflict (club_id) do update set tier = excluded.tier, shield = excluded.shield, last_place = excluded.last_place, updated_at = now();
                    insert into split_results (split_id, club_id, tier, league_id, place, wins, losses, move, coins)
                    values (@s, @c, @ot, @l, @p, @w, @lo, @m, @coins) on conflict do nothing;", conn, tx))
                {
                    cmd.Parameters.AddWithValue("c", club);
                    cmd.Parameters.AddWithValue("t", (short)newTier);
                    cmd.Parameters.AddWithValue("sh", move == "up");
                    cmd.Parameters.AddWithValue("p", (short)place);
                    cmd.Parameters.AddWithValue("s", split.Id);
                    cmd.Parameters.AddWithValue("ot", (short)tier);
                    cmd.Parameters.AddWithValue("l", league);
                    cmd.Parameters.AddWithValue("w", (short)row.Wins);
                    cmd.Parameters.AddWithValue("lo", (short)row.Losses);
                    cmd.Parameters.AddWithValue("m", move);
                    cmd.Parameters.AddWithValue("coins", coins);
                    await cmd.ExecuteNonQueryAsync();
                }
            }
        }

        // Dormancy: managers who haven't opened the app for two Splits leave the ladder (a CPU club takes the seat).
        await using (var cmd = new NpgsqlCommand(@"update club_ladder l set active = false, updated_at = now()
            from clubs c where c.id = l.club_id and l.active and c.last_seen_at < @cut", conn, tx))
        {
            cmd.Parameters.AddWithValue("cut", now - TimeSpan.FromDays(O.DormantAfterDays));
            await cmd.ExecuteNonQueryAsync();
        }

        if (seasonEnd) await SeasonBreak(conn, tx);

        await using (var cmd = new NpgsqlCommand("update splits set state = 'closed' where id = @s", conn, tx))
        {
            cmd.Parameters.AddWithValue("s", split.Id);
            await cmd.ExecuteNonQueryAsync();
        }
        await tx.CommitAsync();
        log.LogInformation("Closed Season {Season} week {Week}", split.Season, split.Week);
        await NewSplit(conn, split with { State = "closed" }, now);
    }

    /// Places 1-8: playoff champion, runner-up, third-place winner, fourth, then 5th-8th of the regular season.
    static async Task<int[]> FinalOrder(NpgsqlConnection conn, Guid league, Ladder.Row[] regular)
    {
        var order = new List<int>();
        var final = await SeriesWinner(conn, league, "final", 1);
        var third = await SeriesWinner(conn, league, "third", 1);
        if (final is { } f) { order.Add(f.Winner); order.Add(f.Loser); }
        if (third is { } t) { order.Add(t.Winner); order.Add(t.Loser); }
        order.AddRange(regular.Select(r => r.Seat).Where(s => !order.Contains(s)));
        return order.ToArray();
    }

    static string Ordinal(int n) => n switch { 1 => "1st", 2 => "2nd", 3 => "3rd", _ => $"{n}th" };

    /// One game year passes: players age and grow or decline, contracts tick down (expired players become free agents),
    /// some veterans retire, and free agents' asking wages follow their new OVR.
    static async Task SeasonBreak(NpgsqlConnection conn, NpgsqlTransaction tx)
    {
        const string ovr = @"round(case role
            when 'Top'     then .20*mec + .25*lan + .20*tf + .15*mac + .10*con + .10*com
            when 'Jungle'  then .15*mec + .05*lan + .20*tf + .30*mac + .10*con + .20*com
            when 'Mid'     then .25*mec + .25*lan + .20*tf + .15*mac + .10*con + .05*com
            when 'Carry'   then .30*mec + .20*lan + .25*tf + .05*mac + .15*con + .05*com
            else                .10*mec + .15*lan + .20*tf + .20*mac + .10*con + .25*com end)";
        var sql = $@"
            with d as (
              select p.id, round(case
                when p.age <= 24 then least(greatest(0, h.true_pot - p.ovr) * 0.30 * h.dev_rate + (random() - 0.5) * 2, greatest(0, h.true_pot - p.ovr))
                when p.age <= 26 then (random() - 0.5) * 2
                else -(1 + 2 * random()) * (1 + 0.3 * (p.age - 27)) end)::int as delta
              from players p join player_hidden h on h.player_id = p.id where not p.retired)
            update players p set age = least(40, p.age + 1),
              mec = least(99, greatest(1, mec + d.delta)), lan = least(99, greatest(1, lan + d.delta)),
              tf  = least(99, greatest(1, tf  + d.delta)), mac = least(99, greatest(1, mac + d.delta)),
              con = least(99, greatest(1, con + d.delta)), com = least(99, greatest(1, com + d.delta)),
              updated_at = now()
            from d where d.id = p.id;

            update players set ovr = {ovr} where not retired;
            update players set pot_low = least(pot_low, ovr) where not retired and pot_low > ovr;
            update players set pot_low = ovr, pot_high = greatest(pot_high, ovr) where not retired and ovr > pot_low and age >= 27;

            update players set contract_seasons = contract_seasons - 1 where club_id is not null and contract_seasons > 0;

            with r as (select id, club_id, wage from players
                       where not retired and age >= 31 and random() < 0.15 * (age - 30) + case when ovr < 60 then 0.1 else 0 end)
            , m as (insert into player_moves (player_id, club_id, kind, wage, seasons)
                    select id, club_id, 'retire', wage, 0 from r where club_id is not null)
            update players p set retired = true, club_id = null, contract_seasons = 0 from r where r.id = p.id;

            with e as (select id, club_id, wage from players where club_id is not null and contract_seasons <= 0)
            , m as (insert into player_moves (player_id, club_id, kind, wage, seasons) select id, club_id, 'expire', wage, 0 from e)
            update players p set club_id = null, contract_seasons = 0 from e where e.id = p.id;

            update players set wage = (floor(200 * exp((ovr - 50) / 10.0) / 10) * 10)::int where club_id is null and not retired;";
        await using var cmd = new NpgsqlCommand(sql, conn, tx);
        await cmd.ExecuteNonQueryAsync();
    }

    // =====================================================================================================
    // Managers: joining, being seen, locks, game plan
    // =====================================================================================================

    /// A new club joins the ladder. Its first Split is a Starter League against 7 CPU clubs, shortened to fit what is left
    /// of the week; it enters a real league (bottom tier) at the next weekly draw. With no Split running yet, or too late on
    /// Sunday for even one round, it simply waits for the next draw.
    public async Task Join(Guid clubId)
    {
        await using var conn = await db.OpenConnectionAsync();
        await using var tx = await conn.BeginTransactionAsync();
        await using (var cmd = new NpgsqlCommand(@"insert into club_ladder (club_id, tier) values (@c, 6) on conflict do nothing;
            update clubs set last_seen_at = @now where id = @c;", conn, tx))
        {
            cmd.Parameters.AddWithValue("c", clubId);
            cmd.Parameters.AddWithValue("now", Now);
            await cmd.ExecuteNonQueryAsync();
        }
        await StartStarter(conn, tx, clubId);
        await tx.CommitAsync();
    }

    const long StarterLockKey = 0x0_4D4D_5354;   // "OMST": numbers Starter Leagues one at a time
    const int StarterNumberBase = 1_000_000;     // keeps Starter League numbers clear of the bottom tier's own leagues

    /// Opens a Starter League for a brand-new club in the running Split (or in next week's, if it is already drawn):
    /// the club plus 7 CPU clubs from soft to strong, a round robin cut to the rounds that fit before Sunday's rollover.
    async Task StartStarter(NpgsqlConnection conn, NpgsqlTransaction tx, Guid clubId)
    {
        var split = await LatestSplit(conn, tx);
        var now = Now;
        if (split is null || split.State == "closed" || now >= split.EndsAt) return;
        await using (var cmd = new NpgsqlCommand("select count(*) from league_seats where split_id = @s and club_id = @c", conn, tx))
        {
            cmd.Parameters.AddWithValue("s", split.Id);
            cmd.Parameters.AddWithValue("c", clubId);
            if ((long)(await cmd.ExecuteScalarAsync())! > 0) return;
        }
        var kickoffs = Ladder.StarterKickoffs(split.StartsAt, now, Tz);
        if (kickoffs.Length == 0) return;

        await using (var cmd = new NpgsqlCommand("select pg_advisory_xact_lock(@k)", conn, tx))
        {
            cmd.Parameters.AddWithValue("k", StarterLockKey);
            await cmd.ExecuteScalarAsync();
        }
        Guid leagueId;
        await using (var cmd = new NpgsqlCommand(@"insert into leagues (split_id, tier, number, starter)
            values (@s, @t, (select greatest(coalesce(max(number), 0), @base) + 1 from leagues where split_id = @s and number > @base), true) returning id", conn, tx))
        {
            cmd.Parameters.AddWithValue("s", split.Id);
            cmd.Parameters.AddWithValue("t", (short)Ladder.Bottom);
            cmd.Parameters.AddWithValue("base", StarterNumberBase);
            leagueId = (Guid)(await cmd.ExecuteScalarAsync())!;
        }
        var rng = new Random(clubId.GetHashCode());
        var mySeat = rng.Next(Ladder.Seats);
        var targets = Ladder.StarterCpuOvr.OrderBy(_ => rng.Next()).ToArray();
        var names = CpuNames.OrderBy(_ => rng.Next()).ToArray();
        for (int seat = 0, cpu = 0; seat < Ladder.Seats; seat++)
        {
            var human = seat == mySeat;
            await using var cmd = new NpgsqlCommand(@"insert into league_seats (league_id, split_id, seat, pot, club_id, cpu_name, cpu_lineup)
                values (@l, @s, @seat, @pot, @c, @n, @cl)", conn, tx);
            cmd.Parameters.AddWithValue("l", leagueId);
            cmd.Parameters.AddWithValue("s", split.Id);
            cmd.Parameters.AddWithValue("seat", (short)seat);
            cmd.Parameters.AddWithValue("pot", (short)(seat + 1));
            cmd.Parameters.Add(new NpgsqlParameter("c", NpgsqlDbType.Uuid) { Value = human ? clubId : DBNull.Value });
            cmd.Parameters.Add(new NpgsqlParameter("n", NpgsqlDbType.Text) { Value = human ? DBNull.Value : names[cpu] + " CPU" });
            cmd.Parameters.Add(new NpgsqlParameter("cl", NpgsqlDbType.Array | NpgsqlDbType.Uuid)
                { Value = human ? DBNull.Value : await CpuFive(conn, tx, targets[cpu], null) });
            await cmd.ExecuteNonQueryAsync();
            if (!human) cpu++;
        }
        var rounds = Ladder.RoundRobin();
        for (var r = 0; r < kickoffs.Length; r++)
            for (var m = 0; m < rounds[r].Length; m++)
                await InsertFixture(conn, tx, leagueId, "regular", r + 1, m + 1, kickoffs[r], rounds[r][m].Home, rounds[r][m].Away);
        log.LogInformation("Starter League for club {Club}: {Rounds} rounds", clubId, kickoffs.Length);
    }

    static async Task<bool> IsStarter(NpgsqlConnection conn, NpgsqlTransaction? tx, Guid league)
    {
        await using var cmd = new NpgsqlCommand("select starter from leagues where id = @l", conn, tx);
        cmd.Parameters.AddWithValue("l", league);
        return (bool)(await cmd.ExecuteScalarAsync())!;
    }

    /// End of a Starter League: paid like the bottom tier (place payout, tier income, wages), no playoffs, and the club
    /// goes into the next draw ranked with the bottom tier (behind clubs that finished a real league there, then by strength).
    async Task StarterRollover(NpgsqlConnection conn, NpgsqlTransaction tx, SplitInfo split, Guid league)
    {
        Guid? club = null; int seatNo = -1;
        await using (var cmd = new NpgsqlCommand("select seat, club_id from league_seats where league_id = @l and club_id is not null", conn, tx))
        {
            cmd.Parameters.AddWithValue("l", league);
            await using var r = await cmd.ExecuteReaderAsync();
            if (await r.ReadAsync()) { seatNo = r.GetInt16(0); club = r.GetGuid(1); }
        }
        if (club is not { } id) return;
        var table = Ladder.Standings(await RegularGames(conn, tx, league));
        var place = Array.FindIndex(table, r => r.Seat == seatNo) + 1;
        var row = table[place - 1];
        const int tier = Ladder.Bottom;
        var coins = 0;
        async Task Pay(int amount, string reason) { await Credit(conn, tx, id, split.Id, amount, reason); coins += amount; }
        await Pay(Ladder.Payout(tier, place), $"Starter League payout, {Ordinal(place)}");
        await Pay(Ladder.TierIncome[tier], "Starter League income");
        int payroll;
        await using (var cmd = new NpgsqlCommand("select coalesce(sum(wage), 0) from players where club_id = @c", conn, tx))
        {
            cmd.Parameters.AddWithValue("c", id);
            payroll = Convert.ToInt32(await cmd.ExecuteScalarAsync());
        }
        await Pay(-(payroll / Ladder.SplitsPerSeason), "Wages");
        await using (var cmd = new NpgsqlCommand(@"
            insert into club_ladder (club_id, tier, shield, last_place) values (@c, @t, false, null)
            on conflict (club_id) do update set tier = excluded.tier, shield = false, last_place = null, updated_at = now();
            insert into split_results (split_id, club_id, tier, league_id, place, wins, losses, move, coins, starter)
            values (@s, @c, @t, @l, @p, @w, @lo, 'stay', @coins, true) on conflict do nothing;", conn, tx))
        {
            cmd.Parameters.AddWithValue("c", id);
            cmd.Parameters.AddWithValue("t", (short)tier);
            cmd.Parameters.AddWithValue("s", split.Id);
            cmd.Parameters.AddWithValue("l", league);
            cmd.Parameters.AddWithValue("p", (short)place);
            cmd.Parameters.AddWithValue("w", (short)row.Wins);
            cmd.Parameters.AddWithValue("lo", (short)row.Losses);
            cmd.Parameters.AddWithValue("coins", coins);
            await cmd.ExecuteNonQueryAsync();
        }
    }

    async Task TryTakeover(NpgsqlConnection conn, NpgsqlTransaction tx, Guid clubId)
    {
        var split = await LatestSplit(conn, tx);
        var now = Now;
        if (split is null || split.State != "regular" || now < split.StartsAt || now >= Ladder.At(split.StartsAt, (3, 0), Tz)) return;
        await using var cmd = new NpgsqlCommand(@"
            update league_seats s set club_id = @c, cpu_name = null, cpu_lineup = null
            where (s.league_id, s.seat) = (
              select s2.league_id, s2.seat from league_seats s2 join leagues l on l.id = s2.league_id
              where s2.split_id = @s and s2.club_id is null and not l.starter
                and l.tier = (select max(tier) from leagues where split_id = @s and not starter)
                and not exists (select 1 from league_seats x where x.split_id = @s and x.club_id = @c)
              order by (select count(*) from league_seats h where h.league_id = s2.league_id and h.club_id is not null) desc, l.number, s2.seat
              limit 1 for update of s2)
            returning s.league_id", conn, tx);
        cmd.Parameters.AddWithValue("c", clubId);
        cmd.Parameters.AddWithValue("s", split.Id);
        if (await cmd.ExecuteScalarAsync() is Guid league)
        {
            await using var t = new NpgsqlCommand("update club_ladder set tier = (select tier from leagues where id = @l) where club_id = @c", conn, tx);
            t.Parameters.AddWithValue("l", league);
            t.Parameters.AddWithValue("c", clubId);
            await t.ExecuteNonQueryAsync();
        }
    }

    /// The manager opened the club. A dormant club comes back two tiers lower and rejoins at the next draw
    /// (or straight away through a CPU seat early in the week).
    public async Task Seen(Guid clubId)
    {
        await using var conn = await db.OpenConnectionAsync();
        await using var tx = await conn.BeginTransactionAsync();
        await using (var cmd = new NpgsqlCommand("update clubs set last_seen_at = @now where id = @c", conn, tx))
        {
            cmd.Parameters.AddWithValue("c", clubId);
            cmd.Parameters.AddWithValue("now", Now);
            await cmd.ExecuteNonQueryAsync();
        }
        await using (var cmd = new NpgsqlCommand(@"update club_ladder set active = true, tier = least(6, tier + 2), shield = false, last_place = null
            where club_id = @c and not active returning 1", conn, tx))
        {
            cmd.Parameters.AddWithValue("c", clubId);
            if (await cmd.ExecuteScalarAsync() is not null) await TryTakeover(conn, tx, clubId);
        }
        await tx.CommitAsync();
    }

    /// The next kickoff for this club, if its lineup lock has started (10 minutes before).
    public async Task<DateTimeOffset?> LockedUntil(Guid clubId)
    {
        await using var conn = await db.OpenConnectionAsync();
        var next = await NextKickoff(conn, clubId);
        return next is { } k && Now >= k - TimeSpan.FromMinutes(O.LockMinutes) ? k : null;
    }

    async Task<DateTimeOffset?> NextKickoff(NpgsqlConnection conn, Guid clubId)
    {
        await using var cmd = new NpgsqlCommand(@"select min(f.kickoff_at) from fixtures f
            join league_seats s on s.league_id = f.league_id and (s.seat = f.home_seat or s.seat = f.away_seat)
            where s.club_id = @c and f.status = 'scheduled'", conn);
        cmd.Parameters.AddWithValue("c", clubId);
        return await cmd.ExecuteScalarAsync() is DateTime d ? new DateTimeOffset(DateTime.SpecifyKind(d, DateTimeKind.Utc)) : null;
    }

    static async Task<GamePlan> Plan(NpgsqlConnection conn, Guid clubId)
    {
        await using var cmd = new NpgsqlCommand("select game_plan from clubs where id = @c", conn);
        cmd.Parameters.AddWithValue("c", clubId);
        var json = await cmd.ExecuteScalarAsync() as string;
        var plan = json is null ? null : JsonSerializer.Deserialize<GamePlan>(json, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        return plan is { Valid: true } ? plan : GamePlan.Default;
    }

    /// The club's saved draft plan, cleaned against today's champions (one may have left the pool). Null = none saved.
    async Task<DraftPlan?> Draft(NpgsqlConnection conn, Guid clubId)
    {
        await using var cmd = new NpgsqlCommand("select draft_plan from clubs where id = @c", conn);
        cmd.Parameters.AddWithValue("c", clubId);
        return await cmd.ExecuteScalarAsync() is string json ? draftCatalog.Normalize(JsonNode.Parse(json)) : null;
    }

    /// Null if the club doesn't exist; otherwise the plan (an empty plan if none is saved).
    public async Task<DraftPlan?> GetDraftPlan(Guid clubId)
    {
        await using var conn = await db.OpenConnectionAsync();
        await using var cmd = new NpgsqlCommand("select draft_plan from clubs where id = @c", conn);
        cmd.Parameters.AddWithValue("c", clubId);
        await using var r = await cmd.ExecuteReaderAsync();
        if (!await r.ReadAsync()) return null;
        return r.IsDBNull(0) ? DraftCatalog.Empty() : draftCatalog.Normalize(JsonNode.Parse(r.GetString(0)));
    }

    /// Cleans and saves a draft plan. Returns the plan as stored, or null if the club doesn't exist.
    public async Task<DraftPlan?> SetDraftPlan(Guid clubId, JsonNode? body)
    {
        var plan = draftCatalog.Normalize(body);
        await using var cmd = db.CreateCommand("update clubs set draft_plan = @p where id = @c returning id");
        cmd.Parameters.AddWithValue("c", clubId);
        cmd.Parameters.Add(new NpgsqlParameter("p", NpgsqlDbType.Jsonb) { Value = JsonSerializer.Serialize(plan, new JsonSerializerOptions(JsonSerializerDefaults.Web)) });
        return await cmd.ExecuteScalarAsync() is null ? null : plan;
    }

    public async Task<GamePlan?> SetPlan(Guid clubId, GamePlan plan)
    {
        // Saving a game plan also ticks the tutorial's "plan" step.
        await using var cmd = db.CreateCommand(@"update clubs set game_plan = @p,
            tutorial_seen = case when 'plan' = any(tutorial_seen) then tutorial_seen else tutorial_seen || 'plan'::text end
            where id = @c returning id");
        cmd.Parameters.AddWithValue("c", clubId);
        cmd.Parameters.Add(new NpgsqlParameter("p", NpgsqlDbType.Jsonb)
            { Value = JsonSerializer.Serialize(new { aggr = plan.Aggr, focus = plan.Focus }) });
        return await cmd.ExecuteScalarAsync() is null ? null : plan;
    }

    public async Task<bool> MarkRevealed(Guid clubId)
    {
        await using var conn = await db.OpenConnectionAsync();
        var split = await LatestSplit(conn);
        await using var cmd = new NpgsqlCommand("update clubs set draw_seen_split = @s where id = @c returning id", conn);
        cmd.Parameters.AddWithValue("c", clubId);
        cmd.Parameters.Add(new NpgsqlParameter("s", NpgsqlDbType.Integer) { Value = (object?)split?.Id ?? DBNull.Value });
        return await cmd.ExecuteScalarAsync() is not null;
    }

    /// Splits left in the current Season, counting the running one (4 in week 1, 1 in week 4). Used for affordability.
    public async Task<int> SplitsLeft(NpgsqlConnection conn, NpgsqlTransaction? tx)
    {
        var s = await LatestSplit(conn, tx);
        return s is null || s.State == "closed" ? Ladder.SplitsPerSeason : Ladder.SplitsPerSeason + 1 - s.Week;
    }

    // =====================================================================================================
    // Reads
    // =====================================================================================================

    static async Task<SplitInfo?> LatestSplit(NpgsqlConnection conn, NpgsqlTransaction? tx = null)
    {
        await using var cmd = new NpgsqlCommand(@"select s.id, se.number, s.week, s.state, s.starts_at, s.ends_at
            from splits s join seasons se on se.id = s.season_id order by s.starts_at desc, s.id desc limit 1", conn, tx);
        await using var r = await cmd.ExecuteReaderAsync();
        return await r.ReadAsync() ? ReadSplit(r, 0) : null;
    }

    static SplitInfo ReadSplit(NpgsqlDataReader r, int o) => new(r.GetInt32(o), r.GetInt32(o + 1), r.GetInt16(o + 2), r.GetString(o + 3),
        new DateTimeOffset(r.GetDateTime(o + 4)), new DateTimeOffset(r.GetDateTime(o + 5)));

    static async Task<long> Count(NpgsqlConnection conn, string sql, object arg)
    {
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("s", arg);
        return (long)(await cmd.ExecuteScalarAsync())!;
    }

    public async Task<LadderInfo> LadderInfo()
    {
        await using var conn = await db.OpenConnectionAsync();
        var split = await LatestSplit(conn);
        var tiers = new List<LadderTier>();
        if (split is not null)
        {
            await using var cmd = new NpgsqlCommand(@"select l.tier, count(distinct l.id), count(s.club_id), count(*) filter (where s.club_id is null)
                from leagues l join league_seats s on s.league_id = l.id where l.split_id = @s and not l.starter group by l.tier order by l.tier", conn);
            cmd.Parameters.AddWithValue("s", split.Id);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync())
                tiers.Add(new(r.GetInt16(0), Ladder.TierName(r.GetInt16(0)), (int)r.GetInt64(1), (int)r.GetInt64(2), (int)r.GetInt64(3)));
        }
        return new(split, Now, tiers.ToArray());
    }

    public async Task<LeagueView?> League(Guid id)
    {
        await using var conn = await db.OpenConnectionAsync();
        return await League(conn, id);
    }

    async Task<LeagueView?> League(NpgsqlConnection conn, Guid id)
    {
        int tier, number; SplitInfo split; bool starter;
        await using (var cmd = new NpgsqlCommand(@"select l.tier, l.number, s.id, se.number, s.week, s.state, s.starts_at, s.ends_at, l.starter
            from leagues l join splits s on s.id = l.split_id join seasons se on se.id = s.season_id where l.id = @l", conn))
        {
            cmd.Parameters.AddWithValue("l", id);
            await using var r = await cmd.ExecuteReaderAsync();
            if (!await r.ReadAsync()) return null;
            tier = r.GetInt16(0); number = r.GetInt32(1); split = ReadSplit(r, 2); starter = r.GetBoolean(8);
        }
        var seats = new SeatInfo[Ladder.Seats];
        await using (var cmd = new NpgsqlCommand(@"select s.seat, s.pot, s.club_id, coalesce(c.name, s.cpu_name, 'CPU')
            from league_seats s left join clubs c on c.id = s.club_id where s.league_id = @l order by s.seat", conn))
        {
            cmd.Parameters.AddWithValue("l", id);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync())
            {
                Guid? club = r.IsDBNull(2) ? null : r.GetGuid(2);
                seats[r.GetInt16(0)] = new(r.GetInt16(0), r.GetInt16(1), club, r.GetString(3), club is null);
            }
        }
        var fixtures = await Fixtures(conn, "f.league_id = @l", id, seats);
        var games = fixtures.Where(f => f.Stage == "regular" && f.Status == "done")
            .Select(f => new Ladder.Game(f.Home.Seat, f.Away.Seat, f.Winner!.Value, f.HomeKills!.Value, f.AwayKills!.Value, f.DurationS!.Value)).ToList();
        var bottom = await BottomTier(conn, split.Id);
        var rows = Ladder.Standings(games).Select((r, i) =>
        {
            var s = seats[r.Seat];
            var zone = starter ? "" : i < 4 ? "playoffs" : (tier < bottom && i >= Ladder.Seats - 2) ? "down" : "";
            return new TableRow(i + 1, r.Seat, s.ClubId, s.Name, s.Cpu, r.Wins, r.Losses, r.Points, r.KillDiff, zone);
        }).ToArray();
        return starter
            ? new(id, "Starter League", tier, "Starter", split, seats, rows, fixtures, true, null)
            : new(id, $"{Ladder.TierName(tier)} League {number}", tier, Ladder.TierName(tier), split, seats, rows, fixtures, false,
                Bracket(split, seats, rows, fixtures));
    }

    static readonly (string Stage, int Round, string Name)[] SeriesList =
        [("semi", 1, "Semifinal 1"), ("semi", 2, "Semifinal 2"), ("final", 1, "Final"), ("third", 1, "Third place")];

    /// The playoff bracket, worked out from the table and the playoff fixtures. While the regular season runs it is the
    /// bracket the table would make now; seeds are regular-season places, which stop moving once the playoffs are seeded.
    PlayoffBracket Bracket(SplitInfo split, SeatInfo[] seats, TableRow[] table, FixtureInfo[] fixtures)
    {
        var seed = table.Take(4).ToDictionary(r => r.Seat, r => r.Place);
        var seeded = fixtures.Any(f => f.Stage == "semi");
        PlayoffSide SideOf(FixtureSide s, int wins) => new(s.Seat, seed.GetValueOrDefault(s.Seat), s.ClubId, s.Name, s.Cpu, wins);
        PlayoffSide SeatSide(int seat) => new(seat, seed.GetValueOrDefault(seat), seats[seat].ClubId, seats[seat].Name, seats[seat].Cpu, 0);
        var series = new List<PlayoffSeries>();
        foreach (var (stage, round, name) in SeriesList)
        {
            var bestOf = Ladder.Games(stage);
            var kickoff = Ladder.At(split.StartsAt, stage == "semi" ? Ladder.Semis : Ladder.Finals, Tz);
            var games = fixtures.Where(f => f.Stage == stage && f.Round == round).OrderBy(f => f.Game).ToList();
            if (games.Count == 0)
            {
                // Not drawn yet: the semis come from the table; the final and third-place game wait for the semis.
                PlayoffSide? h = null, a = null;
                if (!seeded && stage == "semi" && table.Length >= 4)
                    (h, a) = round == 1 ? (SeatSide(table[0].Seat), SeatSide(table[3].Seat)) : (SeatSide(table[1].Seat), SeatSide(table[2].Seat));
                series.Add(new(stage, round, name, bestOf, kickoff, "tbd", h, a, null, []));
                continue;
            }
            var first = games[0];
            int hw = games.Count(g => g.Status == "done" && g.Winner == 0), aw = games.Count(g => g.Status == "done" && g.Winner == 1);
            var need = bestOf / 2 + 1;
            int? winner = hw >= need ? first.Home.Seat : aw >= need ? first.Away.Seat : null;
            // Names from the last played game (who actually played), else the seat's occupant.
            var last = games.LastOrDefault(g => g.Status == "done") ?? first;
            var status = winner is not null ? "done" : hw + aw > 0 ? "live" : "scheduled";
            series.Add(new(stage, round, name, bestOf, first.KickoffAt, status, SideOf(last.Home, hw), SideOf(last.Away, aw), winner,
                games.Where(g => g.Status != "skipped").Select(g => g.Id).ToArray()));
        }
        var final = series[2];
        PlayoffSide? champion = final.WinnerSeat is { } cs ? (final.Home!.Seat == cs ? final.Home : final.Away) : null;
        var state = !seeded ? "projected" : series.All(s => s.Status == "done") ? "done" : series[0].Status == "done" && series[1].Status == "done" ? "finals" : "semis";
        PlayoffPlace[]? places = null;
        if (state == "done")
        {
            PlayoffSide Loser(PlayoffSeries s) => s.Home!.Seat == s.WinnerSeat ? s.Away! : s.Home!;
            PlayoffSide Winner(PlayoffSeries s) => s.Home!.Seat == s.WinnerSeat ? s.Home! : s.Away!;
            var top = new[] { Winner(final), Loser(final), Winner(series[3]), Loser(series[3]) };
            places = top.Select(s => (s.Seat, s.ClubId, s.Name, s.Cpu))
                .Concat(table.Where(r => top.All(t => t.Seat != r.Seat)).Select(r => (r.Seat, r.ClubId, r.Name, r.Cpu)))
                .Select((p, i) => new PlayoffPlace(i + 1, p.Seat, p.ClubId, p.Name, p.Cpu)).ToArray();
        }
        return new(state, series.ToArray(), champion, places);
    }

    static async Task<int> BottomTier(NpgsqlConnection conn, int split)
    {
        await using var cmd = new NpgsqlCommand("select coalesce(max(tier), 0) from leagues where split_id = @s and not starter", conn);
        cmd.Parameters.AddWithValue("s", split);
        return Convert.ToInt32(await cmd.ExecuteScalarAsync());
    }

    const string FixtureCols = @"f.id, f.league_id, f.stage, f.round, f.game, f.kickoff_at, f.status, f.home_seat, f.away_seat,
        f.winner, f.home_kills, f.away_kills, f.home_towers, f.away_towers, f.duration_s, f.home_club_id, f.away_club_id, f.home_name, f.away_name";

    static async Task<FixtureInfo[]> Fixtures(NpgsqlConnection conn, string where, Guid arg, SeatInfo[] seats)
    {
        await using var cmd = new NpgsqlCommand($@"select {FixtureCols} from fixtures f where {where}
            order by f.kickoff_at, array_position(array['regular','semi','third','final'], f.stage), f.round, f.game, f.home_seat", conn);
        cmd.Parameters.AddWithValue("l", arg);
        var list = new List<FixtureInfo>();
        await using var r = await cmd.ExecuteReaderAsync();
        while (await r.ReadAsync()) list.Add(ReadFixture(r, seats));
        return list.ToArray();
    }

    static FixtureInfo ReadFixture(NpgsqlDataReader r, SeatInfo[] seats)
    {
        short? S(int i) => r.IsDBNull(i) ? null : r.GetInt16(i);
        FixtureSide Side(int seat, int clubCol, int nameCol)
        {
            // A played fixture shows who actually played; a scheduled one shows the seat's current occupant.
            if (!r.IsDBNull(nameCol)) { Guid? c = r.IsDBNull(clubCol) ? null : r.GetGuid(clubCol); return new(seat, c, r.GetString(nameCol), c is null); }
            var s = seats[seat]; return new(seat, s.ClubId, s.Name, s.Cpu);
        }
        return new FixtureInfo(r.GetGuid(0), r.GetGuid(1), r.GetString(2), r.GetInt16(3), r.GetInt16(4), new DateTimeOffset(r.GetDateTime(5)),
            r.GetString(6), Side(r.GetInt16(7), 15, 17), Side(r.GetInt16(8), 16, 18), S(9), S(10), S(11), S(12), S(13),
            r.IsDBNull(14) ? null : r.GetInt32(14));
    }

    public async Task<FixtureDetail?> Fixture(Guid id)
    {
        await using var conn = await db.OpenConnectionAsync();
        Guid league; JsonNode? input;
        await using (var cmd = new NpgsqlCommand("select league_id, input::text from fixtures where id = @l", conn))
        {
            cmd.Parameters.AddWithValue("l", id);
            await using var r = await cmd.ExecuteReaderAsync();
            if (!await r.ReadAsync()) return null;
            league = r.GetGuid(0); input = r.IsDBNull(1) ? null : JsonNode.Parse(r.GetString(1));
        }
        var view = (await League(conn, league))!;
        return new(view.Fixtures.First(f => f.Id == id), input);
    }

    public async Task<ClubLeague?> ForClub(Guid clubId)
    {
        await using var conn = await db.OpenConnectionAsync();
        int balance, seen = -1; GamePlan plan;
        await using (var cmd = new NpgsqlCommand("select balance, coalesce(draw_seen_split, -1) from clubs where id = @c", conn))
        {
            cmd.Parameters.AddWithValue("c", clubId);
            await using var r = await cmd.ExecuteReaderAsync();
            if (!await r.ReadAsync()) return null;
            balance = r.GetInt32(0); seen = r.GetInt32(1);
        }
        plan = await Plan(conn, clubId);
        var draft = await Draft(conn, clubId) ?? DraftCatalog.Empty();
        var split = await LatestSplit(conn);
        int tier = Ladder.Bottom;
        await using (var cmd = new NpgsqlCommand("select tier from club_ladder where club_id = @c", conn))
        {
            cmd.Parameters.AddWithValue("c", clubId);
            if (await cmd.ExecuteScalarAsync() is short t) tier = t;
        }
        Guid? leagueId = null;
        if (split is not null)
        {
            await using var cmd = new NpgsqlCommand("select league_id from league_seats where split_id = @s and club_id = @c", conn);
            cmd.Parameters.AddWithValue("s", split.Id);
            cmd.Parameters.AddWithValue("c", clubId);
            leagueId = await cmd.ExecuteScalarAsync() as Guid?;
        }
        // The next draw is at the running Split's rollover (Sunday 23:00), or this one if it hasn't started yet.
        DateTimeOffset? nextDraw = split is null ? null : Now < split.StartsAt ? null : split.EndsAt;
        if (split is null || leagueId is null)
            return new(split, false, "You'll be placed in a league at the next draw (Sunday 23:00 league time).", tier, Ladder.TierName(tier),
                null, true, null, null, balance, plan, draft, false, nextDraw);
        var view = (await League(conn, leagueId.Value))!;
        var mine = view.Fixtures.Where(f => f.Status == "scheduled" && (f.Home.ClubId == clubId || f.Away.ClubId == clubId))
            .OrderBy(f => f.KickoffAt).FirstOrDefault();
        // A Starter League has no draw to reveal: the tutorial introduces it instead.
        return new(split, true, view.Starter ? "Your Starter League: you and 7 CPU clubs. After it ends you join the next weekly draw." : null,
            view.Tier, view.TierName, view, view.Starter || seen == split.Id, mine,
            mine?.KickoffAt - TimeSpan.FromMinutes(O.LockMinutes), balance, plan, draft, view.Starter, split.EndsAt);
    }

    public async Task<ClubHistory> History(Guid clubId)
    {
        await using var conn = await db.OpenConnectionAsync();
        var splits = new List<SplitResult>();
        await using (var cmd = new NpgsqlCommand(@"select se.number, s.week, r.tier, r.place, r.wins, r.losses, r.move, r.coins, r.starter, r.league_id
            from split_results r join splits s on s.id = r.split_id join seasons se on se.id = s.season_id
            where r.club_id = @c order by s.starts_at desc limit 40", conn))
        {
            cmd.Parameters.AddWithValue("c", clubId);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync())
                splits.Add(new(r.GetInt32(0), r.GetInt16(1), r.GetInt16(2), Ladder.TierName(r.GetInt16(2)), r.GetInt16(3), r.GetInt16(4),
                    r.GetInt16(5), r.GetString(6), r.GetInt32(7), r.GetBoolean(8), r.GetGuid(9), Ladder.PlayoffFinish(r.GetInt16(3), r.GetBoolean(8))));
        }
        int titles;
        await using (var cmd = new NpgsqlCommand("select count(*) from split_results where club_id = @c and place = 1 and not starter", conn))
        {
            cmd.Parameters.AddWithValue("c", clubId);
            titles = Convert.ToInt32(await cmd.ExecuteScalarAsync());
        }
        var ledger = new List<LedgerEntry>();
        await using (var cmd = new NpgsqlCommand("select amount, reason, created_at from club_ledger where club_id = @c order by id desc limit 30", conn))
        {
            cmd.Parameters.AddWithValue("c", clubId);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync()) ledger.Add(new(r.GetInt32(0), r.GetString(1), new DateTimeOffset(r.GetDateTime(2))));
        }
        return new(splits.ToArray(), ledger.ToArray(), titles);
    }

    /// Dev only: wipe the ladder (seasons, leagues, fixtures, ledger) and reset the clock. With `benchExisting`, every club
    /// that exists now is marked dormant, so a test can run a ladder with only the clubs it creates.
    public async Task Reset(bool benchExisting)
    {
        await using var cmd = db.CreateCommand(@"truncate seasons, splits, leagues, league_seats, fixtures, split_results, club_ladder, club_ledger cascade;
            update clubs set draw_seen_split = null;" + (benchExisting ? " insert into club_ladder (club_id, active) select id, false from clubs;" : ""));
        await cmd.ExecuteNonQueryAsync();
        clock.Offset = TimeSpan.Zero;
    }

    public async Task<bool> HasSplit()
    {
        await using var conn = await db.OpenConnectionAsync();
        return await LatestSplit(conn) is not null;
    }
}

/// Runs the league clock in the background.
public class LeagueTicker(LeagueService league, IOptions<LeagueOptions> options, ILogger<LeagueTicker> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        if (!options.Value.AutoTick) return;
        while (!ct.IsCancellationRequested)
        {
            try { await league.Tick(ct); }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { break; }
            catch (Exception e) { log.LogError(e, "League tick failed"); }
            await Task.Delay(TimeSpan.FromSeconds(Math.Max(5, options.Value.TickSeconds)), ct).ContinueWith(_ => { });
        }
    }
}
