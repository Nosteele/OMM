namespace Omm.Api.Tests;

/// Pure ladder rules, no database.
public class LadderTests
{
    [Theory]
    [InlineData(5, new[] { 1 })]
    [InlineData(10, new[] { 1, 1 })]
    [InlineData(20, new[] { 1, 2 })]
    [InlineData(1016, new[] { 1, 2, 4, 8, 16, 32, 64 })]
    [InlineData(2000, new[] { 1, 2, 4, 8, 16, 32, 187 })]
    public void Pyramid_is_built_top_down(int clubs, int[] leagues) => Assert.Equal(leagues, Ladder.Pyramid(clubs));

    [Fact]
    public void Round_robin_meets_everyone_once()
    {
        var rounds = Ladder.RoundRobin();
        Assert.Equal(7, rounds.Length);
        var pairs = rounds.SelectMany(r => r).Select(g => (Math.Min(g.Home, g.Away), Math.Max(g.Home, g.Away))).ToList();
        Assert.Equal(28, pairs.Distinct().Count());
        foreach (var r in rounds) Assert.Equal(8, r.SelectMany(g => new[] { g.Home, g.Away }).Distinct().Count());
        // Home and away balanced: every seat hosts 3 or 4 of its 7 games.
        Assert.All(Enumerable.Range(0, 8), s => Assert.InRange(rounds.SelectMany(r => r).Count(g => g.Home == s), 3, 4));
    }

    [Fact]
    public void Pot_draw_puts_one_club_from_each_pot_in_every_league()
    {
        var clubs = Enumerable.Range(0, 30).Select(i => $"c{i}").ToList();   // 4 leagues, 2 CPU seats
        var draw = Ladder.PotDraw(clubs, 4, new Random(1));
        Assert.Equal(4, draw.Length);
        foreach (var league in draw) Assert.Equal(Enumerable.Range(1, 8), league.Select(s => s.Pot).OrderBy(p => p));
        Assert.Equal(30, draw.SelectMany(l => l).Count(s => s.Club is not null));
        // Pot 1 holds the four best clubs, one per league.
        Assert.Equal(new[] { "c0", "c1", "c2", "c3" }, draw.Select(l => l.Single(s => s.Pot == 1).Club).OrderBy(c => c));
    }

    [Fact]
    public void Standings_break_ties_on_head_to_head()
    {
        // Seats 0 and 1 both win once; 1 beat 0, so 1 ranks first despite a worse kill difference.
        var games = new List<Ladder.Game> { new(0, 1, 1, 5, 6, 900), new(0, 2, 0, 30, 0, 900), new(1, 3, 1, 0, 1, 900), new(2, 3, 1, 0, 1, 900) };
        var t = Ladder.Standings(games);
        Assert.Equal(3, t[0].Seat);   // two wins
        Assert.Equal(1, t[1].Seat);
        Assert.Equal(0, t[2].Seat);
    }

    [Fact]
    public void Schedule_uses_league_local_time_across_dst()
    {
        var tz = Ladder.Zone("America/New_York");
        var winter = Ladder.WeekStart(DateTimeOffset.Parse("2030-01-09T15:00:00Z"), tz);
        Assert.Equal(DateTimeOffset.Parse("2030-01-07T05:00:00Z"), winter);                      // Monday 00:00 EST
        Assert.Equal(DateTimeOffset.Parse("2030-01-07T17:00:00Z"), Ladder.RoundKickoff(winter, 1, tz));   // Mon 12:00
        Assert.Equal(DateTimeOffset.Parse("2030-01-11T01:00:00Z"), Ladder.RoundKickoff(winter, 7, tz));   // Thu 20:00
        Assert.Equal(DateTimeOffset.Parse("2030-01-14T04:00:00Z"), Ladder.At(winter, Ladder.Rollover, tz)); // Sun 23:00
        var summer = Ladder.WeekStart(DateTimeOffset.Parse("2030-07-10T15:00:00Z"), tz);
        Assert.Equal(DateTimeOffset.Parse("2030-07-08T04:00:00Z"), summer);                      // Monday 00:00 EDT
    }

    [Fact]
    public void Payouts_run_from_champion_to_last()
    {
        Assert.Equal(6000, Ladder.Payout(0, 1));
        Assert.Equal(1200, Ladder.Payout(0, 8));
        Assert.Equal(2000, Ladder.Payout(6, 1));
        Assert.True(Ladder.Payout(3, 4) > Ladder.Payout(3, 5));
    }
}
