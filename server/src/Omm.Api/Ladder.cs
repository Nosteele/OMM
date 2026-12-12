namespace Omm.Api;

public class LeagueOptions
{
    /// The single league clock. All kickoffs are fixed local times in this zone (DST handled).
    public string TimeZone { get; set; } = "America/New_York";
    /// Run the league clock in the background. Tests turn this off and drive the clock through the dev endpoints.
    public bool AutoTick { get; set; } = true;
    public int TickSeconds { get; set; } = 30;
    /// Dev-only endpoints (move the clock, reset the ladder). On automatically in the Development environment.
    public bool DevEndpoints { get; set; } = false;
    public int LockMinutes { get; set; } = 10;
    /// Days without an app open before a club goes dormant at the next rollover (2 Splits).
    public int DormantAfterDays { get; set; } = 14;
}

/// The league's notion of "now". Dev endpoints can push it forward to play out a week in seconds.
public class LeagueClock
{
    public TimeSpan Offset { get; set; }
    public DateTimeOffset Now => DateTimeOffset.UtcNow + Offset;
}

public record GamePlan(string Aggr, string Focus)
{
    public static readonly string[] Aggrs = ["safe", "balanced", "aggressive"];
    public static readonly string[] Focuses = ["objectives", "teamfight", "split"];
    public static readonly GamePlan Default = new("balanced", "teamfight");
    public bool Valid => Aggrs.Contains(Aggr) && Focuses.Contains(Focus);
}

/// Pure ladder rules: tiers, money, the weekly schedule, pyramid sizing, round robin and the pot draw.
public static class Ladder
{
    public const int Seats = 8;
    public const int Bottom = 6;   // Open
    public static readonly string[] TierNames = ["Apex", "Premier", "Elite", "Pro", "Challenger", "Contender", "Open"];

    // Coins. Tier income is paid at each Split rollover; wages are a quarter of a Season's wage per Split.
    public static readonly int[] TierIncome = [6000, 5000, 4100, 3300, 2600, 2000, 1500];
    public static readonly int[] WinCoins = [300, 260, 220, 190, 160, 130, 100];
    public static readonly int[] ChampionPayout = [6000, 5000, 4200, 3500, 2900, 2400, 2000];
    public static readonly int[] LastPayout = [1200, 1000, 850, 700, 600, 500, 400];
    public const int SplitsPerSeason = 4;

    public static string TierName(int tier) => TierNames[Math.Clamp(tier, 0, Bottom)];

    /// Split payout by final place 1-8: straight line from the champion's payout to 8th's, rounded to 50.
    public static int Payout(int tier, int place)
    {
        var hi = ChampionPayout[tier]; var lo = LastPayout[tier];
        var v = hi - (hi - lo) * (Math.Clamp(place, 1, 8) - 1) / 7.0;
        return (int)Math.Round(v / 50) * 50;
    }

    /// Leagues per active tier for n clubs, built top down: Apex 1, Premier 2, Elite 4 ... and the last active
    /// tier takes the rest (CPU seats fill it). Open (tier 6) has no limit.
    public static int[] Pyramid(int n)
    {
        var tiers = new List<int>();
        var left = Math.Max(n, 1);
        for (var t = 0; t <= Bottom; t++)
        {
            var cap = 1 << t;
            if (t == Bottom || left <= cap * Seats)
            {
                var leagues = (left + Seats - 1) / Seats;
                // Keep at least 4 managers per league where there are enough of them.
                if (left >= 4) leagues = Math.Min(leagues, Math.Max(1, left / 4));
                tiers.Add(Math.Max(1, t == Bottom ? leagues : Math.Min(cap, leagues)));
                break;
            }
            tiers.Add(cap);
            left -= cap * Seats;
        }
        return tiers.ToArray();
    }

    /// Single round robin for 8 seats (circle method): 7 rounds of 4 games. Each game's home side is whichever seat
    /// has hosted less so far, so every seat hosts 3 or 4 times.
    public static (int Home, int Away)[][] RoundRobin()
    {
        var rounds = new (int, int)[Seats - 1][];
        var ring = Enumerable.Range(1, Seats - 1).ToArray();
        var hosted = new int[Seats];
        for (var r = 0; r < Seats - 1; r++)
        {
            var order = new int[Seats];
            order[0] = 0;
            for (var i = 0; i < Seats - 1; i++) order[i + 1] = ring[(i + r) % (Seats - 1)];
            var games = new (int, int)[Seats / 2];
            for (var i = 0; i < Seats / 2; i++)
            {
                int a = order[i], b = order[Seats - 1 - i];
                var aHome = hosted[a] != hosted[b] ? hosted[a] < hosted[b] : (r + i) % 2 == 0;
                games[i] = aHome ? (a, b) : (b, a);
                hosted[aHome ? a : b]++;
            }
            rounds[r] = games;
        }
        return rounds;
    }

    /// The pot draw for one tier. `ranked` is best first. Clubs go into 8 pots of `leagues` each (pot 1 = the strongest),
    /// and each league takes one club from each pot, so every league gets an even spread. Empty slots stay null (CPU).
    /// Returns, per league, 8 seats of (club or null, pot), in a shuffled seat order.
    public static (T? Club, int Pot)[][] PotDraw<T>(IReadOnlyList<T> ranked, int leagues, Random rng) where T : class
    {
        var result = new (T?, int)[leagues][];
        var pots = new List<T?>[Seats];
        for (var p = 0; p < Seats; p++)
        {
            pots[p] = Enumerable.Range(0, leagues).Select(j => p * leagues + j < ranked.Count ? ranked[p * leagues + j] : null).ToList();
            Shuffle(pots[p], rng);
        }
        for (var j = 0; j < leagues; j++)
        {
            var seats = Enumerable.Range(0, Seats).Select(p => (pots[p][j], p + 1)).ToList();
            Shuffle(seats, rng);
            result[j] = seats.ToArray();
        }
        return result;
    }

    static void Shuffle<T>(IList<T> list, Random rng)
    {
        for (var i = list.Count - 1; i > 0; i--) { var k = rng.Next(i + 1); (list[i], list[k]) = (list[k], list[i]); }
    }

    // ---------- Schedule (league local time, offsets from Monday 00:00) ----------

    static readonly (int Day, int Hour)[] RegularKickoffs = [(0, 12), (0, 20), (1, 12), (1, 20), (2, 12), (2, 20), (3, 20)];
    public static readonly (int Day, int Hour) Semis = (5, 20), Finals = (6, 20), Rollover = (6, 23);

    public static TimeZoneInfo Zone(string id) => TimeZoneInfo.FindSystemTimeZoneById(id);

    /// Monday 00:00 (league time) of the week containing `at`, as UTC.
    public static DateTimeOffset WeekStart(DateTimeOffset at, TimeZoneInfo tz)
    {
        var local = TimeZoneInfo.ConvertTime(at, tz).DateTime;
        var monday = local.Date.AddDays(-(((int)local.DayOfWeek + 6) % 7));
        return Utc(monday, tz);
    }

    /// The local wall-clock time (day, hour) of the week that starts at `weekStart`, as UTC.
    public static DateTimeOffset At(DateTimeOffset weekStart, (int Day, int Hour) when, TimeZoneInfo tz)
    {
        var mondayLocal = TimeZoneInfo.ConvertTime(weekStart, tz).DateTime.Date;
        return Utc(mondayLocal.AddDays(when.Day).AddHours(when.Hour), tz);
    }

    public static DateTimeOffset RoundKickoff(DateTimeOffset weekStart, int round, TimeZoneInfo tz) => At(weekStart, RegularKickoffs[round - 1], tz);

    static DateTimeOffset Utc(DateTime local, TimeZoneInfo tz)
    {
        var unspecified = DateTime.SpecifyKind(local, DateTimeKind.Unspecified);
        if (tz.IsInvalidTime(unspecified)) unspecified = unspecified.AddHours(1);   // spring-forward gap
        return new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(unspecified, tz), TimeSpan.Zero);
    }

    // ---------- Starter League (a new manager's first Split: them and 7 CPU clubs) ----------

    /// CPU strength in a Starter League, from a soft opener to about what 10,000 coins buys (5 players near 70 OVR).
    public static readonly int[] StarterCpuOvr = [52, 56, 59, 62, 65, 68, 71];
    public const int StarterMinRounds = 3;
    /// A Starter League round needs this much notice, so the manager can sign players before the first kickoff.
    public static readonly TimeSpan StarterLead = TimeSpan.FromMinutes(15);

    /// Kickoffs for a Starter League joined at `now` in the week that starts at `weekStart`. Rounds play at 12:00 and
    /// 20:00 every day (up to 7, a full round robin), the last one no later than Sunday 22:00 so it is done before the
    /// rollover. Joined too late in the week for 3 of those, it plays 3 rounds an hour apart instead (as many as fit).
    /// Empty = no time left this week: the club simply joins the next draw.
    public static DateTimeOffset[] StarterKickoffs(DateTimeOffset weekStart, DateTimeOffset now, TimeZoneInfo tz)
    {
        var earliest = now + StarterLead;
        var latest = At(weekStart, (6, 22), tz);
        var slots = Enumerable.Range(0, 7).SelectMany(d => new[] { At(weekStart, (d, 12), tz), At(weekStart, (d, 20), tz) })
            .Where(k => k >= earliest && k <= latest).Take(Seats - 1).ToArray();
        if (slots.Length >= StarterMinRounds) return slots;
        var u = earliest.UtcDateTime;
        var first = new DateTimeOffset(u.Year, u.Month, u.Day, u.Hour, 0, 0, TimeSpan.Zero);
        if (first < earliest) first = first.AddHours(1);
        return Enumerable.Range(0, StarterMinRounds).Select(i => first.AddHours(i)).Where(k => k <= latest).ToArray();
    }

    /// How a final place 1-8 reads as a playoff result (places 1-4 come from the playoffs). Null outside the top 4 and in Starter Leagues.
    public static string? PlayoffFinish(int place, bool starter) => starter ? null : place switch
        { 1 => "champion", 2 => "runner-up", 3 => "third", 4 => "fourth", _ => null };

    /// Games needed to take a playoff series.
    public static int Games(string stage) => stage switch { "semi" => 3, "final" => 5, _ => 1 };

    // ---------- Standings ----------

    public record Game(int Home, int Away, int Winner, int HomeKills, int AwayKills, int DurationS);
    public record Row(int Seat, int Wins, int Losses, int Points, int KillDiff, double AvgWinS);

    /// Regular-season table: points (3 a win), then head-to-head points among the tied clubs, then kill difference,
    /// then average length of wins (faster ranks higher), then seat.
    public static Row[] Standings(IReadOnlyList<Game> games)
    {
        Row Make(int s)
        {
            int w = 0, l = 0, kd = 0; var winS = new List<int>();
            foreach (var g in games)
            {
                if (g.Home != s && g.Away != s) continue;
                var home = g.Home == s; var won = (g.Winner == 0) == home;
                if (won) { w++; winS.Add(g.DurationS); } else l++;
                kd += home ? g.HomeKills - g.AwayKills : g.AwayKills - g.HomeKills;
            }
            return new Row(s, w, l, 3 * w, kd, winS.Count > 0 ? winS.Average() : double.MaxValue);
        }
        var rows = Enumerable.Range(0, Seats).Select(Make).ToList();
        var ordered = new List<Row>();
        foreach (var grp in rows.GroupBy(r => r.Points).OrderByDescending(g => g.Key))
        {
            var seats = grp.Select(r => r.Seat).ToHashSet();
            int H2H(int s) => games.Count(g => (g.Home == s || g.Away == s) && seats.Contains(g.Home) && seats.Contains(g.Away)
                && (g.Winner == 0) == (g.Home == s)) * 3;
            ordered.AddRange(grp.OrderByDescending(r => H2H(r.Seat)).ThenByDescending(r => r.KillDiff).ThenBy(r => r.AvgWinS).ThenBy(r => r.Seat));
        }
        return ordered.ToArray();
    }
}
