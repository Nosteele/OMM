using Npgsql;

namespace Omm.Api;

/// One club's line in a finished (or running) league: final place (playoffs first, then the regular table),
/// the regular-season numbers, and what happened next. `Move` is up / down / stay for managers once the week has
/// rolled over (from `split_results`), null for CPU clubs and while the week is still running.
public record FinalRow(int Place, int Seat, Guid? ClubId, string Name, bool Cpu, int RegularPlace, int Wins, int Losses, int Points,
    int KillDiff, string? Finish, string? Move, string? Outcome);
/// Everything about one league's week: the league as it stands (seats, regular table, every fixture, the playoff
/// bracket), the final standings with promotion and relegation, and the rules that applied.
public record LeagueBreakdown(LeagueView League, bool Finished, bool SeasonBreak, FinalRow[] Standings, string[] Rules);

/// Read-only season breakdowns for the history views. The final order comes from the league's playoff bracket
/// (champion, runner-up, third-place winner, fourth, then 5th-8th of the table), and each manager's move from
/// `split_results`, which the rollover wrote.
public class SeasonBreakdown(NpgsqlDataSource db, LeagueService league)
{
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

        // Final order once the playoffs are decided; until then (and in a Starter League) the table.
        var po = view.Playoffs;
        var order = po?.Places is { } places ? places.Select(p => p.Seat).ToList() : view.Table.Select(r => r.Seat).ToList();
        var decided = po?.Places is not null;

        var starter = view.Starter;
        var tier = view.Tier;
        var rows = order.Select((seat, i) =>
        {
            var t = view.Table.First(r => r.Seat == seat);
            var place = i + 1;
            string? finish = !decided || starter ? null : place switch { 1 => "Champion", 2 => "Runner-up", 3 => "Third", _ => null };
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

        return new(view, finished, seasonBreak && !starter, rows, Rules(starter, tier, bottom, seasonBreak));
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
