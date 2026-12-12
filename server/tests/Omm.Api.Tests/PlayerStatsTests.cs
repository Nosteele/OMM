using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;

namespace Omm.Api.Tests;

/// Player profiles: stat lines recorded from friendlies (reported by the app) and league games (simmed by the server),
/// career / Season / champion / club totals, and the backfill of older league games from their stored sim input.
public class PlayerStatsTests(ApiFactory f) : IClassFixture<ApiFactory>
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    static readonly string[] Roles = ["Top", "Jungle", "Mid", "Carry", "Support"];
    readonly HttpClient http = f.CreateClient();

    async Task<ClubInfo> NewClub(string tag)
    {
        var res = await http.PostAsJsonAsync("/api/clubs", new { name = $"ps-{tag}-" + Guid.NewGuid().ToString("N")[..10] });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<ClubInfo>(Json))!;
    }

    // Wages 400-500 so these never collide with the other test classes' picks.
    async Task<ClubInfo> FullClub(string tag, int offset)
    {
        var club = await NewClub(tag);
        foreach (var role in Roles)
        {
            var page = (await http.GetFromJsonAsync<Page<PlayerSummary>>(
                $"/api/free-agents?role={role}&maxWage=125&sort=wage&dir=desc&limit=1&offset={offset}", Json))!;
            var res = await http.PostAsJsonAsync($"/api/clubs/{club.Id}/signings", new { playerId = page.Items[0].Id, seasons = 1 });
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            club = (await res.Content.ReadFromJsonAsync<ClubInfo>(Json))!;
        }
        return club;
    }

    Task<PlayerCareer> Career(Guid player, string scope = "all") =>
        http.GetFromJsonAsync<PlayerCareer>($"/api/players/{player}/career?scope={scope}", Json)!;

    static async Task<string?> ErrorCode(HttpResponseMessage res) =>
        (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString();

    [Fact]
    public async Task Unknown_player_is_404_and_a_new_player_has_an_empty_career()
    {
        Assert.Equal(HttpStatusCode.NotFound, (await http.GetAsync($"/api/players/{Guid.NewGuid()}/career")).StatusCode);
        var fa = (await http.GetFromJsonAsync<Page<PlayerSummary>>("/api/free-agents?limit=1&sort=handle&dir=desc", Json))!.Items[0];
        var c = await Career(fa.Id, "nonsense");
        Assert.Equal("all", c.Scope);
        Assert.True(c.Totals.Games >= 0);
        // Nothing hidden: the profile only carries match numbers and public club history.
        var raw = await http.GetStringAsync($"/api/players/{fa.Id}/career");
        Assert.DoesNotContain("truePot", raw);
        Assert.DoesNotContain("band", raw);
    }

    [Fact]
    public async Task A_friendly_records_each_starters_line_on_their_profile()
    {
        var catalog = f.Services.GetRequiredService<DraftCatalog>();
        var club = await FullClub("fr", 0);
        var res = await http.PostAsJsonAsync($"/api/clubs/{club.Id}/matches", new { mode = "cpu" });
        var m = (await res.Content.ReadFromJsonAsync<MatchSetup>(Json))!;
        var champs = catalog.Champions.Keys.Take(5).ToArray();
        var items = catalog.Items.Take(2).ToArray();
        var lines = m.Home.Players.Select((p, i) => new
        {
            playerId = p.Id, team = 0, champion = champs[i], kills = i, deaths = 2, assists = 3 + i, cs = 100 + i * 10,
            gold = 8000, damage = 12000, healed = 0, level = 12, items,
        }).ToArray();
        var url = $"/api/clubs/{club.Id}/matches/{m.Id}/result";
        object Report(object players, int homeKills = 20) =>
            new { winner = 0, homeKills, awayKills = 9, homeTowers = 6, awayTowers = 2, durationS = 900, players };

        // Bad lines are refused and the match stays open.
        var wrongFive = lines.Select((l, i) => i == 0 ? l with { playerId = m.Away.Players[0].Id } : l).ToArray();
        Assert.Equal("bad_lines", await ErrorCode(await http.PostAsJsonAsync(url, Report(wrongFive))));
        var fakeChamp = lines.Select((l, i) => i == 0 ? l with { champion = "nobody" } : l).ToArray();
        Assert.Equal("bad_lines", await ErrorCode(await http.PostAsJsonAsync(url, Report(fakeChamp))));
        var sameChamp = lines.Select(l => l with { champion = champs[0] }).ToArray();
        Assert.Equal("bad_lines", await ErrorCode(await http.PostAsJsonAsync(url, Report(sameChamp))));
        Assert.Equal("bad_lines", await ErrorCode(await http.PostAsJsonAsync(url, Report(lines, homeKills: 3))));
        var badItem = lines.Select((l, i) => i == 0 ? l with { items = new[] { "excalibur" } } : l).ToArray();
        Assert.Equal("bad_lines", await ErrorCode(await http.PostAsJsonAsync(url, Report(badItem))));

        // A player picked off the market may already have league games for CPU sides (other test classes run the ladder),
        // so totals are checked as a difference.
        var mid = m.Home.Players[2];
        var before = await Career(mid.Id);
        var beforeFriendly = await Career(mid.Id, "friendly");
        Assert.Equal(HttpStatusCode.OK, (await http.PostAsJsonAsync(url, Report(lines))).StatusCode);
        Assert.Equal("already_reported", await ErrorCode(await http.PostAsJsonAsync(url, Report(lines))));

        var c = await Career(mid.Id);
        Assert.Equal(before.Totals.Games + 1, c.Totals.Games);
        Assert.Equal(before.Totals.Wins + 1, c.Totals.Wins);
        Assert.Equal((before.Totals.Kills + 2, before.Totals.Deaths + 2, before.Totals.Assists + 5), (c.Totals.Kills, c.Totals.Deaths, c.Totals.Assists));
        if (beforeFriendly.Totals.Games == 0)
        {
            var fr = (await Career(mid.Id, "friendly")).Totals;
            Assert.Equal((1, 1, 100), (fr.Games, fr.Wins, fr.WinRate));
            Assert.Equal(3.5, fr.Kda);
            Assert.Equal(120, fr.AvgCs);
            Assert.Equal(8.0, fr.CsPerMin);   // 120 cs in 15 minutes
        }
        var champ = Assert.Single(c.Champions, x => x.Champion == champs[2]);
        Assert.True(champ.Stats.Games >= 1);
        var game = c.Recent[0];
        Assert.Equal("friendly", game.Kind);
        Assert.Equal(m.Id, game.MatchId);
        Assert.Equal(champs[2], game.Champion);
        Assert.Equal((2, 2, 5, 120), (game.Kills, game.Deaths, game.Assists, game.Cs));
        Assert.Equal(club.Name, game.Team);
        Assert.Equal(m.Away.Name, game.Opponent);
        Assert.Equal(items, game.Items);
        Assert.Equal("Mid", game.Role);
        // Team history: the contract they're on now, with that game in it.
        var stint = Assert.Single(c.Teams, t => t.ClubId == club.Id);
        Assert.Equal(("signed", (string?)null, (DateTime?)null, 1), (stint.Kind, stint.Ended, stint.To, stint.Stats.Games));
        // Friendlies don't count in league scope; the CPU side's pick-up players get nothing.
        Assert.Equal(before.Totals.Games - beforeFriendly.Totals.Games, (await Career(mid.Id, "league")).Totals.Games);
        Assert.DoesNotContain((await Career(m.Away.Players[2].Id)).Recent, g => g.MatchId == m.Id);

        // Released: the contract closes and keeps its games.
        await http.PostAsJsonAsync($"/api/clubs/{club.Id}/releases", new { playerId = mid.Id });
        stint = Assert.Single((await Career(mid.Id)).Teams, t => t.ClubId == club.Id);
        Assert.Equal("release", stint.Ended);
        Assert.NotNull(stint.To);
        Assert.Equal(1, stint.Stats.Games);
    }

    [Fact]
    public async Task A_friendly_without_lines_still_counts_as_a_result()
    {
        var club = await FullClub("nl", 1);
        var m = (await (await http.PostAsJsonAsync($"/api/clubs/{club.Id}/matches", new { mode = "cpu" })).Content.ReadFromJsonAsync<MatchSetup>(Json))!;
        var res = await http.PostAsJsonAsync($"/api/clubs/{club.Id}/matches/{m.Id}/result",
            new { winner = 1, homeKills = 3, awayKills = 9, homeTowers = 0, awayTowers = 6, durationS = 700 });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.DoesNotContain((await Career(m.Home.Players[0].Id)).Recent, g => g.MatchId == m.Id);
    }

    [Fact]
    public async Task League_games_record_both_sides_and_old_games_are_backfilled()
    {
        // A Monday far from the other test classes' weeks (2031-01-06 00:00 New York = 05:00 UTC). Kickoffs from 12:00.
        var week = DateTimeOffset.Parse("2031-01-06T05:00:00Z");
        Assert.Equal(HttpStatusCode.NoContent, (await http.PostAsync("/api/dev/league/reset?benchExisting=true", null)).StatusCode);
        var club = await FullClub("lg", 2);
        Assert.Equal(HttpStatusCode.OK, (await http.PostAsJsonAsync("/api/dev/clock", new { to = week.AddHours(1) })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await http.PostAsJsonAsync("/api/dev/clock", new { to = week.AddHours(20) })).StatusCode);

        var view = (await http.GetFromJsonAsync<JsonElement>($"/api/clubs/{club.Id}/league", Json));
        var played = view.GetProperty("league").GetProperty("fixtures").EnumerateArray()
            .Where(x => x.GetProperty("status").GetString() == "done").ToList();
        Assert.NotEmpty(played);
        var mine = played.First(x => x.GetProperty("home").GetProperty("clubId").ToString() == club.Id.ToString()
            || x.GetProperty("away").GetProperty("clubId").ToString() == club.Id.ToString());
        var fixtureId = Guid.Parse(mine.GetProperty("id").GetString()!);
        var detail = await http.GetFromJsonAsync<JsonElement>($"/api/fixtures/{fixtureId}", Json);

        // Every player on both sides has a line for it, with the champion the server's draft gave them.
        var teams = detail.GetProperty("input").GetProperty("teams");
        var all = new List<(Guid Player, string Champ)>();
        foreach (var t in teams.EnumerateArray())
            foreach (var p in t.GetProperty("roster").EnumerateArray())
                all.Add((Guid.Parse(p.GetProperty("id").GetString()!), ""));
        Assert.Equal(10, all.Count);
        var before = new Dictionary<Guid, GameLine>();
        foreach (var (pid, _) in all)
        {
            var g = Assert.Single((await Career(pid, "league")).Recent, g => g.FixtureId == fixtureId);
            Assert.Equal("league", g.Kind);
            Assert.NotNull(g.Season);
            before[pid] = g;
        }
        var homeKills = mine.GetProperty("homeKills").GetInt32();
        var homeIds = teams[0].GetProperty("roster").EnumerateArray().Select(p => Guid.Parse(p.GetProperty("id").GetString()!)).ToArray();
        Assert.True(homeIds.Sum(id => before[id].Kills) <= homeKills);
        Assert.Equal(5, homeIds.Select(id => before[id].Champion).Distinct().Count());
        var homeWon = mine.GetProperty("winner").GetInt32() == 0;
        Assert.All(homeIds, id => Assert.Equal(homeWon, before[id].Win));

        // The club's starter shows the game under its contract; a CPU seat's player shows a CPU spell.
        var starter = club.Lineup[0]!.Value;
        var sc = await Career(starter, "league");
        Assert.Contains(sc.Teams, t => t.ClubId == club.Id && t.Stats.Games >= 1);
        Assert.Contains(sc.Seasons, s => s.Season is not null && s.Teams.Contains(club.Name));
        var cpuSide = teams[0].GetProperty("name").GetString() == club.Name ? 1 : 0;
        var cpuPlayer = Guid.Parse(teams[cpuSide].GetProperty("roster")[0].GetProperty("id").GetString()!);
        Assert.Contains((await Career(cpuPlayer)).Teams, t => t.Kind == "cpu" && t.ClubId == null);

        // Backfill: forget this fixture's lines as if it was played before they were recorded; the backfill re-runs the
        // stored input and gets the very same lines back.
        await using (var db = Npgsql.NpgsqlDataSource.Create(ApiFactory.Conn))
        {
            await using var cmd = db.CreateCommand("delete from player_match_stats where fixture_id = @f; update fixtures set stats_done = false where id = @f");
            cmd.Parameters.AddWithValue("f", fixtureId);
            await cmd.ExecuteNonQueryAsync();
        }
        Assert.DoesNotContain((await Career(starter)).Recent, g => g.FixtureId == fixtureId);
        var stats = f.Services.GetRequiredService<PlayerStats>();
        Assert.True(await stats.Backfill() >= 1);
        foreach (var (pid, _) in all)
        {
            var g = Assert.Single((await Career(pid, "league")).Recent, g => g.FixtureId == fixtureId);
            var b = before[pid];
            Assert.Equal((b.Champion, b.Kills, b.Deaths, b.Assists, b.Cs, b.Gold, b.Win, b.Team, b.Opponent),
                (g.Champion, g.Kills, g.Deaths, g.Assists, g.Cs, g.Gold, g.Win, g.Team, g.Opponent));
            Assert.Equal(b.Items, g.Items);
        }

        // A fixture whose stored input no longer reproduces its result is marked done without lines.
        await using (var db = Npgsql.NpgsqlDataSource.Create(ApiFactory.Conn))
        {
            await using var cmd = db.CreateCommand(@"delete from player_match_stats where fixture_id = @f;
                update fixtures set stats_done = false, home_kills = home_kills + 50 where id = @f");
            cmd.Parameters.AddWithValue("f", fixtureId);
            await cmd.ExecuteNonQueryAsync();
        }
        await stats.Backfill();
        Assert.DoesNotContain((await Career(starter)).Recent, g => g.FixtureId == fixtureId);
        await using (var db = Npgsql.NpgsqlDataSource.Create(ApiFactory.Conn))
        {
            await using var cmd = db.CreateCommand("select stats_done from fixtures where id = @f");
            cmd.Parameters.AddWithValue("f", fixtureId);
            Assert.True((bool)(await cmd.ExecuteScalarAsync())!);
        }
        Assert.Equal(0, await stats.Backfill());
    }
}
