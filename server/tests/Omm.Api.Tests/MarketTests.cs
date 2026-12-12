using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Omm.Api.Tests;

// Integration tests against a real Postgres loaded with schema.sql + seed.sql + db/001_market.sql.
// Point OMM_TEST_DB at a throwaway database: these tests sign and release players.
public class ApiFactory : WebApplicationFactory<Program>
{
    public static readonly string Conn = Environment.GetEnvironmentVariable("OMM_TEST_DB")
        ?? "Host=localhost;Port=5432;Database=omm_test;Username=postgres;Password=postgres";

    protected override void ConfigureWebHost(Microsoft.AspNetCore.Hosting.IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:Omm", Conn);
        builder.UseSetting("Market:RosterLimit", "8");
        builder.UseSetting("Market:StartingBalance", "10000");
        builder.UseSetting("League:AutoTick", "false");
        builder.UseSetting("League:DevEndpoints", "true");
        builder.UseSetting("League:DormantAfterDays", "100000");   // the test clock jumps years ahead
        builder.UseSetting("Market:MaxContractSeasons", "3");
    }
}

public class MarketTests(ApiFactory f) : IClassFixture<ApiFactory>
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    readonly HttpClient http = f.CreateClient();

    async Task<ClubInfo> NewClub()
    {
        var res = await http.PostAsJsonAsync("/api/clubs", new { name = "test-" + Guid.NewGuid().ToString("N")[..12] });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<ClubInfo>(Json))!;
    }

    async Task<Page<PlayerSummary>> FreeAgents(string query) =>
        (await http.GetFromJsonAsync<Page<PlayerSummary>>("/api/free-agents?" + query, Json))!;

    Task<HttpResponseMessage> Sign(Guid club, Guid player, int seasons = 1) =>
        http.PostAsJsonAsync($"/api/clubs/{club}/signings", new { playerId = player, seasons });

    static async Task<string?> ErrorCode(HttpResponseMessage res) =>
        (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString();

    [Fact]
    public async Task Hidden_values_are_never_returned()
    {
        var page = await http.GetStringAsync("/api/free-agents?limit=100");
        var id = JsonDocument.Parse(page).RootElement.GetProperty("items")[0].GetProperty("id").GetString();
        var detail = await http.GetStringAsync($"/api/players/{id}");
        foreach (var body in new[] { page, detail })
            foreach (var banned in new[] { "band", "truePot", "true_pot", "devRate", "dev_rate", "temperament", "talentZ", "talent_z" })
                Assert.DoesNotContain($"\"{banned}\"", body, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Filters_and_sort_are_applied()
    {
        var page = await FreeAgents("role=Support&minOvr=60&maxAge=22&sort=ovr&limit=100");
        Assert.NotEmpty(page.Items);
        Assert.All(page.Items, p => { Assert.Equal("Support", p.Role); Assert.True(p.Ovr >= 60); Assert.True(p.Age <= 22); });
        Assert.Equal(page.Items.OrderByDescending(p => p.Ovr).Select(p => p.Ovr), page.Items.Select(p => p.Ovr));

        var cheap = await FreeAgents("maxWage=50&sort=wage&limit=50");
        Assert.All(cheap.Items, p => Assert.True(p.Wage <= 50));
        Assert.Equal(cheap.Items.OrderBy(p => p.Wage).Select(p => p.Wage), cheap.Items.Select(p => p.Wage));

        var champ = (await http.GetFromJsonAsync<string[]>("/api/champions?role=Mid"))!.First();
        var withChamp = await FreeAgents($"champion={champ}&limit=20");
        Assert.NotEmpty(withChamp.Items);
        foreach (var p in withChamp.Items.Take(5))
        {
            var d = (await http.GetFromJsonAsync<PlayerDetail>($"/api/players/{p.Id}", Json))!;
            Assert.Contains(d.Mastery, m => m.ChampionId == champ);
        }
    }

    [Fact]
    public async Task Sign_moves_player_from_market_to_roster_and_release_moves_back()
    {
        var club = await NewClub();
        var target = (await FreeAgents("maxWage=75&limit=1&sort=ovr")).Items[0];

        var res = await Sign(club.Id, target.Id, seasons: 2);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var after = (await res.Content.ReadFromJsonAsync<ClubInfo>(Json))!;
        var onRoster = Assert.Single(after.Roster);
        Assert.Equal(target.Id, onRoster.Id);
        Assert.Equal(2, onRoster.ContractSeasons);
        Assert.Equal(target.Wage, after.WageBill);
        Assert.Equal(after.Balance / 4 - target.Wage, after.WageRoom);

        Assert.DoesNotContain((await FreeAgents($"q={target.Handle}")).Items, p => p.Id == target.Id);
        var detail = (await http.GetFromJsonAsync<PlayerDetail>($"/api/players/{target.Id}", Json))!;
        Assert.Equal(club.Id, detail.ClubId);
        Assert.Equal("sign", detail.History[0].Kind);

        var again = await Sign(club.Id, target.Id);
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
        Assert.Equal("already_yours", await ErrorCode(again));

        var rel = await http.PostAsJsonAsync($"/api/clubs/{club.Id}/releases", new { playerId = target.Id });
        Assert.Equal(HttpStatusCode.OK, rel.StatusCode);
        Assert.Contains((await FreeAgents($"q={target.Handle}")).Items, p => p.Id == target.Id);
    }

    [Fact]
    public async Task Two_clubs_racing_for_one_player_only_one_wins()
    {
        var targets = (await FreeAgents("maxWage=75&limit=10&sort=pot")).Items;
        foreach (var t in targets)
        {
            var clubs = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => NewClub()));
            var results = await Task.WhenAll(clubs.Select(c => Sign(c.Id, t.Id)));
            Assert.Equal(1, results.Count(r => r.StatusCode == HttpStatusCode.OK));
            foreach (var r in results.Where(r => r.StatusCode != HttpStatusCode.OK))
            {
                Assert.Equal(HttpStatusCode.Conflict, r.StatusCode);
                Assert.Equal("taken", await ErrorCode(r));
            }
        }
    }

    [Fact]
    public async Task Roster_limit_is_enforced()
    {
        var club = await NewClub();
        var cheap = (await FreeAgents("maxWage=15&limit=9&sort=wage")).Items;
        Assert.Equal(9, cheap.Length);
        foreach (var p in cheap.Take(8)) Assert.Equal(HttpStatusCode.OK, (await Sign(club.Id, p.Id)).StatusCode);
        var ninth = await Sign(club.Id, cheap[8].Id);
        Assert.Equal(HttpStatusCode.Conflict, ninth.StatusCode);
        Assert.Equal("roster_full", await ErrorCode(ninth));
    }

    [Fact]
    public async Task Signings_must_be_affordable_and_money_buys_stars()
    {
        var club = await NewClub();
        Assert.Equal(10000, club.Balance);
        Assert.Equal(2500, club.WageRoom);   // 10,000 holds 4 weeks of 2,500 a week
        var star = (await FreeAgents("minOvr=85&sort=wage&dir=desc&limit=1")).Items[0];
        Assert.True(star.Wage * 4 > 10000);
        var res = await Sign(club.Id, star.Id);
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        var body = (await res.Content.ReadFromJsonAsync<System.Text.Json.Nodes.JsonNode>())!;
        Assert.Equal("cant_afford", (string?)body["error"]);
        Assert.Contains("4 weeks of wages", (string?)body["message"]);

        // No wage cap: a rich club can sign the same star.
        await using (var db = Npgsql.NpgsqlDataSource.Create(ApiFactory.Conn))
        await using (var cmd = db.CreateCommand($"update clubs set balance = 1000000 where id = '{club.Id}'"))
            await cmd.ExecuteNonQueryAsync();
        Assert.Equal(HttpStatusCode.OK, (await Sign(club.Id, star.Id)).StatusCode);

        // A club in the red can't sign anyone.
        await using (var db = Npgsql.NpgsqlDataSource.Create(ApiFactory.Conn))
        await using (var cmd = db.CreateCommand($"update clubs set balance = -1 where id = '{club.Id}'"))
            await cmd.ExecuteNonQueryAsync();
        var cheap = (await FreeAgents("maxWage=15&limit=1&sort=wage")).Items[0];
        Assert.Equal("in_the_red", await ErrorCode(await Sign(club.Id, cheap.Id)));
    }

    [Fact]
    public async Task Wage_room_is_exact_and_the_bank_sheet_adds_up()
    {
        var club = await NewClub();
        // A player whose wage fills the room exactly can be signed; with one coin less in the bank they can't.
        var fits = (await FreeAgents("maxWage=2500&sort=wage&dir=desc&limit=1")).Items[0];
        async Task SetBalance(int b)
        {
            await using var db = Npgsql.NpgsqlDataSource.Create(ApiFactory.Conn);
            await using var cmd = db.CreateCommand($"update clubs set balance = {b} where id = '{club.Id}'");
            await cmd.ExecuteNonQueryAsync();
        }
        await SetBalance(fits.Wage * 4 - 1);
        Assert.Equal("cant_afford", await ErrorCode(await Sign(club.Id, fits.Id)));
        await SetBalance(fits.Wage * 4);
        var res = await Sign(club.Id, fits.Id);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var after = (await res.Content.ReadFromJsonAsync<ClubInfo>(Json))!;
        Assert.Equal(0, after.WageRoom);

        var f = (await http.GetFromJsonAsync<System.Text.Json.Nodes.JsonNode>($"/api/clubs/{club.Id}/finances"))!;
        Assert.Equal(fits.Wage * 4, (int)f["balance"]!);
        Assert.Equal(fits.Wage, (int)f["wageBill"]!);
        Assert.Equal(0, (int)f["wageRoom"]!);
        Assert.Equal(4, (int)f["wageWeeks"]!);
        Assert.Equal(fits.Wage * 4, (int)f["need"]!);
        Assert.Equal(fits.Id, (Guid)f["wages"]![0]!["playerId"]!);
        Assert.Contains(f["ledger"]!.AsArray(), e => (string?)e!["reason"] == "Starting funds" && (int)e["amount"]! == 10000);
        Assert.Equal(HttpStatusCode.NotFound, (await http.GetAsync($"/api/clubs/{Guid.NewGuid()}/finances")).StatusCode);
    }

    [Fact]
    public async Task Bad_input_is_rejected()
    {
        var club = await NewClub();
        var p = (await FreeAgents("limit=1")).Items[0];
        Assert.Equal("bad_seasons", await ErrorCode(await Sign(club.Id, p.Id, seasons: 9)));
        Assert.Equal(HttpStatusCode.NotFound, (await Sign(club.Id, Guid.NewGuid())).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Sign(Guid.NewGuid(), p.Id)).StatusCode);
        var rel = await http.PostAsJsonAsync($"/api/clubs/{club.Id}/releases", new { playerId = p.Id });
        Assert.Equal("not_on_roster", await ErrorCode(rel));
    }
}
