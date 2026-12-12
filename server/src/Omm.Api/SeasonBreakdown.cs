using Npgsql;

namespace Omm.Api;

/// One club's line in a finished (or running) league: final place (playoffs first, then the regular table),
/// the regular-season numbers, and what happened next. `Move` is up / down / stay for managers once the week has
/// rolled over (from `split_results`), null for CPU clubs and while the week is still running.
public record FinalRow(int Place, int Seat, Guid? ClubId, string Name, bool Cpu, int RegularPlace, int Wins, int Losses, int Points,
    int KillDiff, string? Finish, string? Move, string? Outcome);
/// A playoff series: semifinal (best of 3), final (best of 5) or third place (one game), with every game in it.
public record PlayoffSeries(string Stage, int Round, int BestOf, FixtureSide Home, FixtureSide Away, int HomeWins, int AwayWins,
    int? WinnerSeat, FixtureInfo[] Games);
/// Everything about one league's week: the league as it stands (seats, regular table, every fixture), the final
/// standings with promotion and relegation, the playoff bracket and the rules that applied.
public record LeagueBreakdown(LeagueView League, bool Finished, bool SeasonBreak, FinalRow[] Standings, PlayoffSeries[] Playoffs,
    string[] Rules);

/// Read-only season breakdowns for the history views. Works out the same final order as the rollover
/// (champion, runner-up, third-place winner, fourth, then 5th-8th of the table) from the stored fixtures,
/// and takes each manager's move from `split_results`, which the rollover wrote.
public class SeasonBreakdown(NpgsqlDataSource db, LeagueService league)
{
    static readonly string[] StageOrder = ["final", "third", "semi"];

    public async Task<LeagueBreakdown?> For(Guid leagueId)
    {
        if (await league.League(leagueId) is not { } view) return null;
        await using var conn = await db.OpenConnectionAsync();
        var finished = view.Split.State == "closed";
        var seasonBreak = view.Split.Week >= Ladder.SplitsPerSeason;

        int bottom;
        await using (var cmd = new NpgsqlCommand("select coalesce(max(tier), 0) from leagues where split_id = @s and not starter", conn))
        {
            cmd.Parameters.AddWithValue("s", view.Split.Id);
            bottom = Convert.ToInt32(await cmd.ExecuteScalarAsync());
        }
        var moves = new Dictionary<Guid, (int Place, string Move)>();
        await using (var cmd = new NpgsqlCommand("select club_id, place, move from split_results where league_id = @l", conn))
        {
            cmd.Parameters.AddWithValue("l", leagueId);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync()) moves[r.GetGuid(0)] = (r.GetInt16(1), r.GetString(2));
        }

        // Playoff series from the fixtures: one per (stage, round), first to the majority of its games.
        var series = view.Fixtures.Where(f => f.Stage != "regular" && f.Status != "skipped")
            .GroupBy(f => (f.Stage, f.Round))
            .OrderBy(g => Array.IndexOf(StageOrder, g.Key.Stage)).ThenBy(g => g.Key.Round)
            .Select(g =>
            {
                var games = g.OrderBy(f => f.Game).ToArray();
                var first = games[0];
                int hw = 0, aw = 0;
                foreach (var f in games.Where(f => f.Status == "done"))
                {
                    // Seats can swap home and away between games of a series: count by seat.
                    var winSeat = f.Winner == 0 ? f.Home.Seat : f.Away.Seat;
                    if (winSeat == first.Home.Seat) hw++; else aw++;
                }
                var need = Ladder.Games(g.Key.Stage) / 2 + 1;
                int? winner = hw >= need ? first.Home.Seat : aw >= need ? first.Away.Seat : null;
                return new PlayoffSeries(g.Key.Stage, g.Key.Round, Ladder.Games(g.Key.Stage), first.Home, first.Away, hw, aw, winner, games);
            }).ToArray();

        // Final order, as the rollover works it out.
        var order = new List<int>();
        foreach (var stage in new[] { "final", "third" })
            if (series.FirstOrDefault(s => s.Stage == stage && s.WinnerSeat is not null) is { } s)
            {
                var loser = s.WinnerSeat == s.Home.Seat ? s.Away.Seat : s.Home.Seat;
                order.Add(s.WinnerSeat!.Value); order.Add(loser);
            }
        order.AddRange(view.Table.Select(r => r.Seat).Where(s => !order.Contains(s)));

        var starter = view.Starter;
        var tier = view.Tier;
        var rows = order.Select((seat, i) =>
        {
            var t = view.Table.First(r => r.Seat == seat);
            var place = i + 1;
            string? finish = starter || !finished ? null : place switch
            {
                1 when series.Any(s => s.Stage == "final" && s.WinnerSeat is not null) => "Champion",
                2 when series.Any(s => s.Stage == "final" && s.WinnerSeat is not null) => "Runner-up",
                3 when series.Any(s => s.Stage == "third" && s.WinnerSeat is not null) => "Third",
                _ => null,
            };
            string? move = null, outcome = null;
            if (t.ClubId is { } club && moves.TryGetValue(club, out var m))
            {
                move = starter ? null : m.Move;
                outcome = starter ? "Joined the ladder" : m.Move switch
                {
                    "up" => $"Promoted to {Ladder.TierName(tier - 1)}",
                    "down" => $"Relegated to {Ladder.TierName(tier + 1)}",
                    _ => $"Stayed in {Ladder.TierName(tier)}",
                };
            }
            return new FinalRow(place, seat, t.ClubId, t.Name, t.Cpu, t.Place, t.Wins, t.Losses, t.Points, t.KillDiff, finish, move, outcome);
        }).OrderBy(r => r.Place).ToArray();

        return new(view, finished, seasonBreak && !starter, rows, series, Rules(starter, tier, bottom, seasonBreak));
    }

    // The rollover's rules for this league (LeagueService.Rollover), in words.
    static string[] Rules(bool starter, int tier, int bottom, bool seasonBreak)
    {
        if (starter) return ["Starter League: no playoffs, promotion or relegation. Clubs are paid by final place, then join the weekly draw in the bottom tier."];
        var rules = new List<string> { "Top 4 of the table play the weekend playoffs: semifinals best of 3, final best of 5, and a third-place game." };
        if (tier == 0) rules.Add("Apex is the top tier: the champion stays at the top.");
        else if (seasonBreak && tier is 1 or 2) rules.Add($"Season break: both finalists go up to {Ladder.TierName(tier - 1)} (the best-placed managers if a CPU club made the final).");
        else rules.Add($"The playoff champion goes up to {Ladder.TierName(tier - 1)} (the best-placed manager if a CPU club won).");
        if (tier >= bottom) rules.Add("Bottom tier: nobody goes down.");
        else if (seasonBreak && tier <= 1) rules.Add($"Season break: 5th to 8th of the table go down to {Ladder.TierName(tier + 1)}.");
        else rules.Add($"7th and 8th of the table go down to {Ladder.TierName(tier + 1)}. A club promoted last week is safe, and the next manager above goes instead.");
        rules.Add("CPU clubs fill empty seats and never move.");
        return rules.ToArray();
    }
}
