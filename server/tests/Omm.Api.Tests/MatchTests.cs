using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace Omm.Api.Tests;

public class MatchTests(ApiFactory f) : IClassFixture<ApiFactory>
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    static readonly string[] Roles = ["Top", "Jungle", "Mid", "Carry", "Support"];
    readonly HttpClient http = f.CreateClient();

    async Task<ClubInfo> NewClub()
    {
        var res = await http.PostAsJsonAsync("/api/clubs", new { name = "test-" + Guid.NewGuid().ToString("N")[..12] });
        return (await res.Content.ReadFromJsonAsync<ClubInfo>(Json))!;
    }

    async Task<ClubInfo> Sign(Guid club, Guid player)
    {
        var res = await http.PostAsJsonAsync($"/api/clubs/{club}/signings", new { playerId = player, seasons = 1 });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<ClubInfo>(Json))!;
    }

    // Wages just under 400, so these never collide with MarketTests (which run in parallel and take the very cheapest).
    async Task<PlayerSummary[]> Cheap(string role, int n) =>
        (await http.GetFromJsonAsync<Page<PlayerSummary>>($"/api/free-agents?role={role}&maxWage=400&sort=wage&dir=desc&limit={n}", Json))!.Items;

    static async Task<string?> ErrorCode(HttpResponseMessage res) =>
        (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString();

    async Task<ClubInfo> FullClub()
    {
        var club = await NewClub();
        foreach (var r in Roles) club = await Sign(club.Id, (await Cheap(r, 1))[0].Id);
        return club;
    }

    [Fact]
    public async Task Lineup_defaults_to_best_per_role_and_can_be_changed()
    {
        var club = await NewClub();
        var pool = (await http.GetFromJsonAsync<Page<PlayerSummary>>("/api/free-agents?role=Mid&maxWage=400&sort=handle&dir=desc&limit=50", Json))!.Items;
        var mids = new[] { pool[0], pool.First(p => p.Ovr != pool[0].Ovr) };   // distinct OVR so "best" is unambiguous
        club = await Sign(club.Id, mids[0].Id);
        club = await Sign(club.Id, mids[1].Id);
        var best = mids.OrderByDescending(p => p.Ovr).First();
        var other = mids.First(p => p.Id != best.Id);
        Assert.Equal(best.Id, club.Lineup[2]);
        Assert.Null(club.Lineup[0]);

        var res = await http.PutAsJsonAsync($"/api/clubs/{club.Id}/lineup", new { playerIds = new[] { other.Id } });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal(other.Id, (await res.Content.ReadFromJsonAsync<ClubInfo>(Json))!.Lineup[2]);

        var two = await http.PutAsJsonAsync($"/api/clubs/{club.Id}/lineup", new { playerIds = new[] { other.Id, best.Id } });
        Assert.Equal("bad_lineup", await ErrorCode(two));
        var stranger = await http.PutAsJsonAsync($"/api/clubs/{club.Id}/lineup", new { playerIds = new[] { (await Cheap("Top", 1))[0].Id } });
        Assert.Equal("not_on_roster", await ErrorCode(stranger));

        // Releasing the chosen starter falls back to the best remaining player.
        await http.PostAsJsonAsync($"/api/clubs/{club.Id}/releases", new { playerId = other.Id });
        Assert.Equal(best.Id, (await http.GetFromJsonAsync<ClubInfo>($"/api/clubs/{club.Id}", Json))!.Lineup[2]);
    }

    [Fact]
    public async Task Cpu_match_needs_five_starters()
    {
        var club = await NewClub();
        await Sign(club.Id, (await Cheap("Top", 1))[0].Id);
        var res = await http.PostAsJsonAsync($"/api/clubs/{club.Id}/matches", new { mode = "cpu" });
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal("lineup_incomplete", await ErrorCode(res));
    }

    [Fact]
    public async Task Cpu_match_is_created_reported_once_and_counted()
    {
        var club = await FullClub();
        var res = await http.PostAsJsonAsync($"/api/clubs/{club.Id}/matches", new { mode = "cpu" });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var raw = await res.Content.ReadAsStringAsync();
        foreach (var secret in new[] { "true_pot", "truePot", "dev_rate", "devRate", "temperament", "band", "talent" })
            Assert.DoesNotContain(secret, raw, StringComparison.OrdinalIgnoreCase);
        var m = JsonSerializer.Deserialize<MatchSetup>(raw, Json)!;
        Assert.Equal(club.Lineup.Select(g => g!.Value), m.Home.Players.Select(p => p.Id));
        Assert.Equal(Roles, m.Away.Players.Select(p => p.Role));
        Assert.DoesNotContain(m.Away.Players, p => club.Roster.Any(r => r.Id == p.Id));
        Assert.All(m.Home.Players, p => Assert.NotEmpty(p.Mastery));

        // Roster rows are untouched by building the CPU side.
        var after = (await http.GetFromJsonAsync<ClubInfo>($"/api/clubs/{club.Id}", Json))!;
        Assert.Equal(5, after.Roster.Length);

        var report = new { winner = 0, homeKills = 8, awayKills = 3, homeTowers = 5, awayTowers = 1, durationS = 290 };
        var other = await NewClub();
        Assert.Equal(HttpStatusCode.NotFound, (await http.PostAsJsonAsync($"/api/clubs/{other.Id}/matches/{m.Id}/result", report)).StatusCode);
        var bad = await http.PostAsJsonAsync($"/api/clubs/{club.Id}/matches/{m.Id}/result", report with { winner = 3 });
        Assert.Equal("bad_result", await ErrorCode(bad));

        var ok = await http.PostAsJsonAsync($"/api/clubs/{club.Id}/matches/{m.Id}/result", report);
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        var s = (await ok.Content.ReadFromJsonAsync<MatchSummary>(Json))!;
        Assert.Equal("W", s.Result);
        var again = await http.PostAsJsonAsync($"/api/clubs/{club.Id}/matches/{m.Id}/result", report with { winner = 1 });
        Assert.Equal("already_reported", await ErrorCode(again));

        var c = (await http.GetFromJsonAsync<ClubInfo>($"/api/clubs/{club.Id}", Json))!;
        Assert.Equal((1, 0), (c.Wins, c.Losses));
        var hist = (await http.GetFromJsonAsync<MatchSummary[]>($"/api/clubs/{club.Id}/matches", Json))!;
        Assert.Single(hist);
        Assert.Equal((8, 3), (hist[0].Kills, hist[0].OppKills));
    }

    [Fact]
    public async Task Pvp_is_not_open_yet()
    {
        var club = await FullClub();
        var res = await http.PostAsJsonAsync($"/api/clubs/{club.Id}/matches", new { mode = "pvp" });
        Assert.Equal(HttpStatusCode.NotImplemented, res.StatusCode);
    }
}
